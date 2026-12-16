-- 0124: lista de serviços de push aceitos (REV-03 da revisão final,
-- docs/seguranca/revisao-final.md e docs/sessoes/P53.md; PRD T-17).
--
-- Antes: api.registrar_inscricao_push (0025) guardava qualquer endpoint
-- https. Uma pessoa logada podia gravar um host qualquer e o servidor de push
-- faria um POST para ele a cada aviso dela.
--
-- O que faz:
--   1. parametro.push_hosts_aceitos: lista (array JSON de texto) dos hosts
--      dos serviços de push. Cada item aceita o próprio host e os subdomínios
--      dele (os serviços usam um subdomínio por região). Valor de partida, a
--      confirmar em aparelho real antes de produção [confirmar]:
--        fcm.googleapis.com                 Chrome, Edge e Android
--        updates.push.services.mozilla.com  Firefox
--        push.apple.com                     Safari e iPhone (web.push.apple.com)
--        notify.windows.com                 Edge no Windows (wns2-*.notify.windows.com)
--      Se a linha já existir, a migration não troca o valor.
--   2. api.registrar_inscricao_push confere o host do endpoint contra a
--      lista antes de gravar. Mesma assinatura, mesmo retorno, mesmos papéis.
--        - endpoint fora da lista, sem https, com usuário, senha ou porta no
--          endereço: recusado com 23514, o mesmo código das restrições da
--          tabela para endpoint inválido;
--        - parâmetro ausente, vazio ou que não é lista: recusado com 55000
--          (fail closed: sem lista ninguém inscreve aparelho);
--        - item da lista que não tem forma de host, ou que não tem ponto
--          (um domínio de topo inteiro, como "com"), é ignorado.
--
-- O que não faz: não revê as inscrições já gravadas (consulta para conferir
-- no fim deste arquivo, em comentário) e não muda public.inscricoes_push, que
-- entrega ao servidor de push o que estiver na tabela.
--
-- Efeito de uma lista estreita demais: o aparelho de quem usa um navegador
-- fora dela deixa de receber aviso, sem erro visível além da frase da tela.
-- Por isso o [confirmar] acima.
--
-- Como desfazer: recriar a função com o corpo da 0025 (sem a conferência) e
-- apagar o parâmetro:
--   create or replace function api.registrar_inscricao_push(p_endpoint text, p_chaves jsonb) returns void
--     language plpgsql volatile security definer set search_path = '' as $f$
--   begin
--     perform privado.autorizar(
--       array['comercial', 'enfermeira', 'financeiro', 'marketing', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
--     insert into privado.inscricao_push (usuario_id, endpoint, chaves)
--     values (auth.uid(), p_endpoint, p_chaves)
--     on conflict (endpoint) do update set usuario_id = excluded.usuario_id, chaves = excluded.chaves;
--   end;
--   $f$;
--   delete from public.parametro where chave = 'push_hosts_aceitos';
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.

insert into public.parametro (chave, valor, descricao) values
  ('push_hosts_aceitos',
   '["fcm.googleapis.com", "updates.push.services.mozilla.com", "push.apple.com", "notify.windows.com"]',
   '[0124, REV-03, T-17] Serviços de push aceitos para o aviso no aparelho: lista de hosts. Cada item aceita o próprio host e os subdomínios dele. O banco recusa inscrição de aparelho cujo endereço não esteja aqui; sem a lista, ninguém inscreve aparelho. [confirmar] a lista em aparelho real (Chrome, Safari, Firefox e Edge) antes de produção.')
on conflict (chave) do nothing;

create or replace function api.registrar_inscricao_push(p_endpoint text, p_chaves jsonb) returns void
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_lista jsonb := privado.agente_parametro('push_hosts_aceitos');
  -- Host do endpoint: o que vem entre "https://" e a primeira barra, "?" ou
  -- "#", em minúsculas. Só letras, números, ponto e hífen: endereço com
  -- usuário ("@"), porta (":") ou barra invertida não passa.
  v_host  text := pg_catalog.lower(pg_catalog.substring(p_endpoint, '^https://([^/?#]+)'));
  v_forma constant text := '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$';
begin
  perform privado.autorizar(
    array['comercial', 'enfermeira', 'financeiro', 'marketing', 'coordenacao', 'diretoria']::public.papel_usuario[], false);

  if v_lista is null or pg_catalog.jsonb_typeof(v_lista) <> 'array' or pg_catalog.jsonb_array_length(v_lista) = 0 then
    raise exception 'api.registrar_inscricao_push: parametro.push_hosts_aceitos ausente ou inválido'
      using errcode = '55000';
  end if;
  if v_host is null or v_host !~ v_forma or not exists (
       select 1
         from pg_catalog.jsonb_array_elements_text(v_lista) as l(item)
        where pg_catalog.lower(l.item) ~ v_forma
          -- item sem ponto ("com", "7") aceitaria um domínio de topo inteiro
          and pg_catalog.strpos(l.item, '.') > 0
          -- o próprio host ou um subdomínio dele; o ponto na frente impede
          -- que "xfcm.googleapis.com" passe por "fcm.googleapis.com"
          and (v_host = pg_catalog.lower(l.item)
               or pg_catalog.right(v_host, pg_catalog.length(l.item) + 1) = '.' || pg_catalog.lower(l.item))
     ) then
    raise exception 'api.registrar_inscricao_push: o endereço de push não é de um serviço aceito'
      using errcode = '23514';
  end if;

  -- o mesmo aparelho reaparece com outra pessoa (troca de conta): passa a ser dela
  insert into privado.inscricao_push (usuario_id, endpoint, chaves)
  values (auth.uid(), p_endpoint, p_chaves)
  on conflict (endpoint) do update set usuario_id = excluded.usuario_id, chaves = excluded.chaves;
end;
$$;
comment on function api.registrar_inscricao_push(text, jsonb) is '[P11 item 4, 0124 REV-03] Guarda a inscrição de push do aparelho da pessoa logada (endpoint https e chaves p256dh e auth). O host do endpoint tem de estar em parametro.push_hosts_aceitos (o próprio host ou subdomínio); fora da lista recusa com 23514, sem a lista recusa com 55000. Reinscrever o mesmo endpoint atualiza. Qualquer papel; AAL2 quando o perfil exige MFA.';

revoke execute on function api.registrar_inscricao_push(text, jsonb) from public, anon, service_role;
grant execute on function api.registrar_inscricao_push(text, jsonb) to authenticated;

-- Para conferir, depois de aplicar, se há inscrição antiga fora da lista
-- (só leitura; rodar à mão, como postgres):
--   select i.id, i.usuario_id, pg_catalog.substring(i.endpoint, '^https://([^/?#]+)') as host
--     from privado.inscricao_push i
--    where not exists (
--            select 1 from public.parametro p, pg_catalog.jsonb_array_elements_text(p.valor) as l(item)
--             where p.chave = 'push_hosts_aceitos'
--               and (pg_catalog.lower(pg_catalog.substring(i.endpoint, '^https://([^/?#]+)')) = l.item
--                    or pg_catalog.lower(pg_catalog.substring(i.endpoint, '^https://([^/?#]+)')) like '%.' || l.item));
