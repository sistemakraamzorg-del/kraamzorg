-- =============================================================================
-- 0081_central_notificacoes.sql · R6b (16/11), ações 36 e 46 da Revisão 2
-- PRD v4.8: 6.7 (notificacao, notificacao_preferencia), 13 e O-22.
--
-- A central de notificações na tela (o sino das cascas da equipe e da
-- enfermeira) e o despacho que respeita a preferência por área.
--
--   1. notificacao.lido_por: quem já leu o aviso, por pessoa. A coluna
--      lida_em é da linha: um aviso para o papel coordenacao ficaria lido para
--      todas as coordenadoras quando uma abrisse, e a diretoria (que a RLS da
--      0007 deixa ler e marcar tudo) apagaria o aviso pessoal da enfermeira. A
--      tela deixa de usar lida_em; o grant de update dela continua como estava.
--   2. privado.notificacoes_da_pessoa(uuid): os avisos que são de uma pessoa
--      (dela, ou do papel dela, sem dono), dentro da janela, com as áreas que
--      ela desligou já fora. "A diretoria lê tudo" é regra de RLS para
--      auditar, não para o sino: o sino mostra só o que é endereçado a quem
--      chama.
--   3. api.minhas_notificacoes(): a lista (sem o corpo, que pode trazer
--      detalhe de saúde) e o contador de não lidas, com o mesmo filtro.
--   4. api.marcar_notificacoes_lidas(uuid[]): marca como lidos os avisos
--      pedidos (ou todos, sem lista), só os que a pessoa pode ver.
--   5. public.notificacao_ligada_por_link: para o despacho de push, WhatsApp
--      interno e e-mail (servidor do app, sem sessão): a pessoa deixou
--      ligada a área desse link? A área sai do link no banco, do mesmo jeito
--      do gatilho da 0078, então nenhuma chave de área mora no código.
--   6. parametro central_notificacoes_limite e central_notificacoes_dias.
--   7. Título que ainda é código interno (visita_reagendada, de 45 origens das
--      migrations 0012 a 0063): a central troca pelo texto de mensagem_modelo
--      com a mesma chave e destinatário equipe, quando existe (texto para a
--      família ou para o médico nunca entra aqui). Entra o texto de visita_reagendada,
--      o aviso que a enfermeira mais recebe, em rascunho como os demais
--      (C-43; aviso interno sai com o texto cadastrado). Sem texto, a tela
--      mostra "Aviso do sistema".
--
-- Não troca nenhuma função de migration anterior. A 0078 derruba
-- api.minhas_notificacoes(integer) e esta cria api.minhas_notificacoes() sem
-- argumento: são assinaturas diferentes, recolar uma não apaga a outra.
-- Pode ser colada inteira no SQL Editor, mais de uma vez. NÃO aplicada.
-- =============================================================================


-- =============================================================================
-- 1. Parâmetros
-- =============================================================================

-- Texto interno (nunca chega à família), em rascunho como a invariante do 008
-- exige. Sem variável e sem nome de paciente.
insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('visita_reagendada', 'outro', 'equipe',
   'Uma das suas visitas mudou de dia ou de horário. Confira no Hoje.', array[]::text[], 'rascunho')
on conflict (chave) do nothing;

insert into public.parametro (chave, valor, descricao) values
  ('central_notificacoes_limite', '50',
   '[0081] Quantos avisos a central (sino e tela Notificações) mostra, dos mais novos para os mais antigos. O contador de não lidas conta toda a janela, não só estes.'),
  ('central_notificacoes_dias', '60',
   '[0081] Janela da central, em dias: aviso mais velho que isso não aparece nem conta como não lido.')
on conflict (chave) do nothing;


-- =============================================================================
-- 2. Lido por pessoa
-- =============================================================================

alter table public.notificacao add column if not exists lido_por uuid[] not null default '{}';
comment on column public.notificacao.lido_por is '[0081] Quem já leu o aviso (perfil.id), uma entrada por pessoa. Gravada só por api.marcar_notificacoes_lidas. lida_em continua existindo e não decide mais o que a tela mostra como lido.';

-- o que já estava lido pela própria pessoa continua lido
update public.notificacao n
   set lido_por = pg_catalog.array_append(n.lido_por, n.usuario_id)
 where n.lida_em is not null
   and n.usuario_id is not null
   and not (n.usuario_id = any (n.lido_por));


-- =============================================================================
-- 3. Os avisos de uma pessoa
-- =============================================================================

create or replace function privado.notificacoes_da_pessoa(p_usuario_id uuid) returns setof public.notificacao
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select n.*
    from public.notificacao n
   where p_usuario_id is not null
     and n.criado_em >= pg_catalog.now() - pg_catalog.make_interval(days => coalesce(
           (select case when pg_catalog.jsonb_typeof(p.valor) = 'number' then (p.valor #>> '{}')::numeric::integer end
              from public.parametro p where p.chave = 'central_notificacoes_dias'), 60))
     and (n.usuario_id = p_usuario_id
          or (n.usuario_id is null and n.papel is not null
              and exists (select 1 from public.usuario_papel up
                           where up.usuario_id = p_usuario_id and up.papel = n.papel)))
     and privado.notificacao_ligada(p_usuario_id, n.area)
$$;
comment on function privado.notificacoes_da_pessoa(uuid) is '[0081] Avisos endereçados à pessoa (dela, ou do papel dela sem dono), dentro da janela central_notificacoes_dias e sem as áreas que ela desligou. Aviso sem área sempre entra. Sem grant.';

create or replace function api.minhas_notificacoes() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_uid    uuid := auth.uid();
  v_limite integer;
begin
  perform privado.autorizar(array['comercial', 'enfermeira', 'financeiro', 'marketing', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  v_limite := greatest(coalesce(
    (select case when pg_catalog.jsonb_typeof(p.valor) = 'number' then (p.valor #>> '{}')::numeric::integer end
       from public.parametro p where p.chave = 'central_notificacoes_limite'), 50), 1);
  return pg_catalog.jsonb_build_object(
    'nao_lidas', (select pg_catalog.count(*) from privado.notificacoes_da_pessoa(v_uid) n
                   where not coalesce(v_uid = any (n.lido_por), false)),
    'avisos', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', r.id, 'prioridade', r.prioridade,
               'titulo', case when r.titulo ~ '^[a-z0-9_]+$'
                              then coalesce((select m.texto from public.mensagem_modelo m
                                              where m.chave = r.titulo and m.destinatario = 'equipe'), r.titulo)
                              else r.titulo end,
               'link', r.link,
               'area', r.area, 'lida', coalesce(v_uid = any (r.lido_por), false), 'criado_em', r.criado_em)
             order by r.criado_em desc, r.id)
        from (select n.* from privado.notificacoes_da_pessoa(v_uid) n
               order by n.criado_em desc, n.id limit v_limite) r), '[]'::jsonb));
end;
$$;
comment on function api.minhas_notificacoes() is '[0081] A central de quem chama: os avisos mais novos (sem o corpo) e quantos ainda não foram lidos por ela. Só o que é endereçado a ela, sem as áreas que desligou. A contadora e a conta sem papel recebem 42501.';

create or replace function api.marcar_notificacoes_lidas(p_ids uuid[] default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_n   integer;
begin
  perform privado.autorizar(array['comercial', 'enfermeira', 'financeiro', 'marketing', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if coalesce(pg_catalog.cardinality(p_ids), 0) > 500 then
    raise exception 'notificacao:pedido_grande Muitos avisos de uma vez.' using errcode = 'P0001';
  end if;
  update public.notificacao n
     set lido_por = pg_catalog.array_append(n.lido_por, v_uid),
         lida_em = case when n.usuario_id = v_uid then coalesce(n.lida_em, pg_catalog.now()) else n.lida_em end
   where n.id in (select d.id from privado.notificacoes_da_pessoa(v_uid) d
                   where p_ids is null or d.id = any (p_ids))
     and not (v_uid = any (n.lido_por));
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('marcadas', v_n);
end;
$$;
comment on function api.marcar_notificacoes_lidas(uuid[]) is '[0081] Marca como lidos, só para quem chama, os avisos pedidos (sem lista, todos os da central). Aviso que não é dela é ignorado em silêncio. A contadora e a conta sem papel recebem 42501.';


-- =============================================================================
-- 4. Despacho (ação 46): a área sai do link
-- =============================================================================

create or replace function public.notificacao_ligada_por_link(p_usuario_id uuid, p_link text, p_prioridade text default 'normal') returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select privado.notificacao_ligada(
           p_usuario_id,
           privado.notificacao_area(p_link,
             case when p_prioridade in ('normal', 'alta') then p_prioridade::public.prioridade
                  else 'maxima'::public.prioridade end))
$$;
comment on function public.notificacao_ligada_por_link(uuid, text, text) is '[0081] O aviso com este link e esta prioridade sai para a pessoa? Falso só quando ela desligou a área do link e a área pode ser desligada. Prioridade desconhecida conta como máxima (sai sempre). Só service_role (despacho de push, WhatsApp interno e e-mail pelo servidor do app).';


-- =============================================================================
-- 5. Grants (execute padrão para public é revogado em todo schema)
-- =============================================================================

revoke execute on function privado.notificacoes_da_pessoa(uuid)                      from public, anon, authenticated, service_role;

revoke execute on function api.minhas_notificacoes()                                 from public, anon, service_role;
revoke execute on function api.marcar_notificacoes_lidas(uuid[])                     from public, anon, service_role;
grant execute on function api.minhas_notificacoes()                                  to authenticated;
grant execute on function api.marcar_notificacoes_lidas(uuid[])                      to authenticated;

revoke execute on function public.notificacao_ligada_por_link(uuid, text, text)      from public, anon, authenticated;
grant execute on function public.notificacao_ligada_por_link(uuid, text, text)       to service_role;
