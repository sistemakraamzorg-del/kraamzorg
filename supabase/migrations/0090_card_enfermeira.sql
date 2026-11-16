-- =============================================================================
-- 0090_card_enfermeira.sql · R6d, card da enfermeira (reunião de 10/11/2026)
-- PRD v4.8: 6.5 (designação depois do nascimento, D-25) e C-46.
--
-- Quando a titular é designada, a Kraamzorg manda à família, pelo WhatsApp, um
-- card de apresentação da enfermeira (foto, nome, formação e um texto curto).
-- A imagem do card é montada no navegador, como a arte de boas-vindas (0054):
-- o card não é gravado no storage. Só a foto da profissional fica lá.
--   0. parametro.card_enfermeira: tamanho máximo da apresentação (caracteres)
--      e da foto (bytes). Nenhum limite de negócio fica no código.
--   1. profissional.apresentacao: texto curto e opcional, escrito pela
--      coordenação no cadastro da equipe. Não é campo clínico.
--   2. api.salvar_apresentacao_profissional: grava o texto (coordenação e
--      diretoria, AAL2), com log sem o texto.
--   3. api.apresentacao_profissional: o que o cadastro da equipe mostra (texto,
--      limites, a foto e a autorização dela).
--   3b. api.trocar_foto_profissional: liga a foto já gravada pelo servidor no
--      bucket privado `documentos` (0063), ou tira a foto. Caminho só de ids:
--      profissionais/<id da profissional>/foto-<uuid>.<jpg|png>. O tipo é
--      conferido pelo conteúdo no servidor do app; devolve o caminho anterior
--      para o servidor apagar o arquivo (mesmo padrão dos documentos, 0063).
--   4. api.card_enfermeira(familia_id): a titular aceita da família, com nome,
--      função, apresentação e o caminho da foto. Sem titular aceita, ou com o
--      freio puxado (bloqueio_total, encerrado_sensivel), devolve titular nulo.
--      A foto só vem quando a enfermeira autorizou (privado.profissional_portal,
--      a mesma autorização do portal da família, P49).
--   5. mensagem_modelo: título do card e texto padrão da apresentação, em
--      rascunho. A marca e o slogan são os da arte de boas-vindas.
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.
-- =============================================================================

-- 0. Parâmetro ---------------------------------------------------------------------

insert into public.parametro (chave, valor, descricao) values
  ('card_enfermeira',
   '{"apresentacao_max": 500, "foto_max_bytes": 3145728}',
   'R6d, card da enfermeira: tamanho máximo, em caracteres, da apresentação escrita no cadastro da equipe (o desenho do card foi conferido com até 500) e, em bytes, da foto da profissional (3 MB; JPG ou PNG). O corpo de uma requisição passa de 4 MB e o bucket documentos limita cada arquivo em 4 MB.')
on conflict (chave) do nothing;

-- 1. Coluna ----------------------------------------------------------------------

alter table public.profissional add column if not exists apresentacao text;
-- Teto técnico largo: o limite de negócio é parametro.card_enfermeira.apresentacao_max.
alter table public.profissional drop constraint if exists profissional_apresentacao_tamanho;
alter table public.profissional add constraint profissional_apresentacao_tamanho
  check (apresentacao is null or (pg_catalog.char_length(apresentacao) between 1 and 4000));
comment on column public.profissional.apresentacao is '[0090, R6d] Texto curto de apresentação da enfermeira que vai no card enviado à família quando ela é designada. Opcional; vazio, o card usa mensagem_modelo card_enfermeira_apresentacao_padrao. Tamanho máximo em parametro.card_enfermeira.apresentacao_max. Não é campo clínico. Grava só por api.salvar_apresentacao_profissional.';

-- Mesmo padrão das colunas da tabela (0007): coordenação e diretoria gravam
-- pela política alterar; o app grava pela função.
grant insert (apresentacao), update (apresentacao) on public.profissional to authenticated;

-- O gatilho auditar da tabela (0005) já cobre a coluna. Texto livre sobre uma
-- pessoa da equipe: o log prova a mudança sem copiar o texto.
insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('profissional', 'apresentacao', 'sessao_p05')
on conflict do nothing;

-- 2. Gravar a apresentação --------------------------------------------------------

create or replace function api.salvar_apresentacao_profissional(
  profissional_id uuid,
  apresentacao    text
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_texto text := nullif(pg_catalog.btrim(salvar_apresentacao_profissional.apresentacao), '');
  -- Sem o parâmetro, vale o limite com que o desenho do card foi conferido.
  v_max   integer := coalesce(privado.venda_numero('card_enfermeira', 'apresentacao_max'), 500)::integer;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if not exists (select 1 from public.profissional p where p.id = salvar_apresentacao_profissional.profissional_id) then
    perform privado.equipe_recusar('profissional_inexistente');
  end if;
  if v_texto is not null and pg_catalog.char_length(v_texto) > v_max then
    perform privado.equipe_recusar('apresentacao_longa');
  end if;

  update public.profissional p
     set apresentacao = v_texto
   where p.id = salvar_apresentacao_profissional.profissional_id;

  perform privado.equipe_log('apresentacao_alterada', 'profissional',
    salvar_apresentacao_profissional.profissional_id::text, null,
    pg_catalog.jsonb_build_object('preenchida', v_texto is not null));

  return pg_catalog.jsonb_build_object('ok', true, 'preenchida', v_texto is not null);
end;
$$;
comment on function api.salvar_apresentacao_profissional(uuid, text) is '[0090, R6d] Grava o texto de apresentação da profissional para o card enviado à família (até parametro.card_enfermeira.apresentacao_max caracteres; vazio limpa e o card usa o texto padrão). O log diz só se ficou preenchido, nunca o texto. Coordenação e diretoria, AAL2.';

-- 3. Ler a apresentação (tela do cadastro) -------------------------------------------

-- O retorno mudou de text para jsonb: drop antes, para a migration poder ser
-- colada de novo.
drop function if exists api.apresentacao_profissional(uuid);
create function api.apresentacao_profissional(profissional_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  -- A coordenação não lê parametro pela RLS: os limites vêm por aqui.
  return (
    select pg_catalog.jsonb_build_object(
             'apresentacao', p.apresentacao,
             'apresentacao_max', coalesce(privado.venda_numero('card_enfermeira', 'apresentacao_max'), 500),
             'foto_max_bytes', coalesce(privado.venda_numero('card_enfermeira', 'foto_max_bytes'), 3145728),
             'foto_path', pp.foto_path,
             'autoriza_foto', coalesce(pp.autoriza_foto, false))
      from public.profissional p
      left join privado.profissional_portal pp on pp.profissional_id = p.id
     where p.id = apresentacao_profissional.profissional_id);
end;
$$;
comment on function api.apresentacao_profissional(uuid) is '[0090, R6d] O que o cadastro da equipe mostra do card: a apresentação, os limites (parametro.card_enfermeira, com padrão seguro se faltar), o caminho da foto e se a enfermeira autorizou a família a ver a foto (privado.profissional_portal). Nulo se a profissional não existe. Coordenação e diretoria, AAL2.';

-- 3b. A foto da profissional --------------------------------------------------------

-- A 0027 aceitava só profissionais/<id>/foto.<ext>, sempre o mesmo nome. A foto
-- nova leva um uuid no nome: trocar a foto nunca reaproveita o caminho da
-- anterior. O formato antigo continua aceito.
alter table privado.profissional_portal drop constraint if exists profissional_portal_foto_path_check;
alter table privado.profissional_portal drop constraint if exists profissional_portal_foto_path_ck;
alter table privado.profissional_portal add constraint profissional_portal_foto_path_ck
  check (foto_path is null
         or foto_path ~ ('^profissionais/' || profissional_id::text || '/foto(-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?\.(jpg|jpeg|png|webp)$'))
  not valid;

create or replace function api.trocar_foto_profissional(profissional_id uuid, caminho text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_anterior text;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if not exists (select 1 from public.profissional p where p.id = trocar_foto_profissional.profissional_id) then
    perform privado.equipe_recusar('profissional_inexistente');
  end if;
  if trocar_foto_profissional.caminho is not null
     and trocar_foto_profissional.caminho !~ ('^profissionais/' || trocar_foto_profissional.profissional_id::text
                                               || '/foto-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$') then
    perform privado.equipe_recusar('caminho_invalido');
  end if;

  select pp.foto_path into v_anterior
    from privado.profissional_portal pp
   where pp.profissional_id = trocar_foto_profissional.profissional_id
   for update;

  -- A autorização (autoriza_nome, autoriza_foto) não muda aqui: sem linha, nasce
  -- falsa, e só a tela do Portal da família liga.
  insert into privado.profissional_portal (profissional_id, foto_path, registrado_por)
  values (trocar_foto_profissional.profissional_id, trocar_foto_profissional.caminho, auth.uid())
  on conflict (profissional_id) do update set foto_path = excluded.foto_path;

  perform privado.equipe_log(
    case when trocar_foto_profissional.caminho is null then 'foto_profissional_removida' else 'foto_profissional_enviada' end,
    'profissional', trocar_foto_profissional.profissional_id::text, null,
    pg_catalog.jsonb_build_object('substituiu', v_anterior is not null));

  return pg_catalog.jsonb_build_object('ok', true, 'caminho_anterior', v_anterior);
end;
$$;
comment on function api.trocar_foto_profissional(uuid, text) is '[0090, R6d] Liga a foto da profissional (já gravada no storage pelo servidor) ou tira a foto (caminho nulo). Confere o formato do caminho com o id (profissionais/<id>/foto-<uuid>.<jpg|png>, nunca nome). Não muda a autorização da foto. Devolve o caminho anterior para o servidor apagar o arquivo. O log diz só se substituiu, sem caminho. Coordenação e diretoria, AAL2.';

-- 4. O card da família -----------------------------------------------------------------

create or replace function api.card_enfermeira(familia_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_f  public.familia;
  v_a  public.acompanhamento;
  v_t  jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);

  select f.* into v_f from public.familia f where f.id = card_enfermeira.familia_id and f.mesclada_em_id is null;
  if not found then
    perform privado.operacao_recusar('familia_inexistente');
  end if;
  v_a := privado.op_acompanhamento(v_f.id);

  if v_a.id is not null and v_f.estado_sensivel in ('normal', 'atencao') then
    select pg_catalog.jsonb_build_object(
             'profissional_id', pr.id, 'nome', pr.nome, 'funcao', pr.funcao,
             'apresentacao', pr.apresentacao,
             'foto_path', case when pp.autoriza_foto then pp.foto_path end)
      into v_t
      from public.designacao d
      join public.profissional pr on pr.id = d.profissional_id
      left join privado.profissional_portal pp on pp.profissional_id = pr.id
     where d.acompanhamento_id = v_a.id and d.papel = 'titular' and d.status = 'aceita'
     order by d.criado_em desc, d.id
     limit 1;
  end if;

  return pg_catalog.jsonb_build_object('estado_sensivel', v_f.estado_sensivel, 'titular', v_t);
end;
$$;
comment on function api.card_enfermeira(uuid) is '[0090, R6d] Dados do card de apresentação da enfermeira titular (designação aceita) da família: nome, função, apresentação e o caminho da foto só quando ela autorizou (privado.profissional_portal). Sem titular aceita, ou com o freio puxado, titular nulo. Nunca devolve dado da família além do estado. Coordenação e diretoria, AAL2.';

revoke execute on function api.salvar_apresentacao_profissional(uuid, text) from public, anon, service_role;
revoke execute on function api.apresentacao_profissional(uuid)            from public, anon, service_role;
revoke execute on function api.card_enfermeira(uuid)                      from public, anon, service_role;
revoke execute on function api.trocar_foto_profissional(uuid, text)       from public, anon, service_role;
grant  execute on function api.salvar_apresentacao_profissional(uuid, text) to authenticated;
grant  execute on function api.apresentacao_profissional(uuid)            to authenticated;
grant  execute on function api.card_enfermeira(uuid)                      to authenticated;
grant  execute on function api.trocar_foto_profissional(uuid, text)       to authenticated;

-- 5. Textos do card ------------------------------------------------------------------
-- Novos: entram em rascunho e a tela avisa até a Camila e o Leonardo validarem.

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status, aprovado_em) values
  ('card_enfermeira_titulo', 'whatsapp', 'familia', 'Quem vai cuidar de vocês', array[]::text[], 'rascunho', null),
  ('card_enfermeira_apresentacao_padrao', 'whatsapp', 'familia',
   'Ela faz parte da equipe da Kraamzorg e vai acompanhar vocês nos primeiros dias em casa, com cuidado, presença e acolhimento.',
   array[]::text[], 'rascunho', null)
on conflict (chave) do nothing;
