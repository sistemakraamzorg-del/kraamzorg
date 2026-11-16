-- =============================================================================
-- 0090_card_enfermeira.sql · R6d, card da enfermeira (reunião de 10/11/2026)
-- PRD v4.8: 6.5 (designação depois do nascimento, D-25) e C-46.
--
-- Quando a titular é designada, a Kraamzorg manda à família, pelo WhatsApp, um
-- card de apresentação da enfermeira (foto, nome, formação e um texto curto).
-- A imagem é montada no navegador, como a arte de boas-vindas (0054): nada é
-- gravado no storage. Esta migration traz só o que o card lê:
--   1. profissional.apresentacao: texto curto e opcional, escrito pela
--      coordenação no cadastro da equipe. Não é campo clínico.
--   2. api.salvar_apresentacao_profissional: grava o texto (coordenação e
--      diretoria, AAL2), com log sem o texto.
--   3. api.apresentacao_profissional: lê o texto para a tela do cadastro.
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

-- 1. Coluna ----------------------------------------------------------------------

alter table public.profissional add column if not exists apresentacao text;
alter table public.profissional drop constraint if exists profissional_apresentacao_tamanho;
alter table public.profissional add constraint profissional_apresentacao_tamanho
  check (apresentacao is null or (pg_catalog.char_length(apresentacao) between 1 and 500));
comment on column public.profissional.apresentacao is '[0090, R6d] Texto curto de apresentação da enfermeira que vai no card enviado à família quando ela é designada. Opcional; vazio, o card usa mensagem_modelo card_enfermeira_apresentacao_padrao. Não é campo clínico. Grava só por api.salvar_apresentacao_profissional.';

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
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if not exists (select 1 from public.profissional p where p.id = salvar_apresentacao_profissional.profissional_id) then
    perform privado.equipe_recusar('profissional_inexistente');
  end if;
  if v_texto is not null and pg_catalog.char_length(v_texto) > 500 then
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
comment on function api.salvar_apresentacao_profissional(uuid, text) is '[0090, R6d] Grava o texto de apresentação da profissional para o card enviado à família (até 500 caracteres; vazio limpa e o card usa o texto padrão). O log diz só se ficou preenchido, nunca o texto. Coordenação e diretoria, AAL2.';

-- 3. Ler a apresentação (tela do cadastro) -------------------------------------------

create or replace function api.apresentacao_profissional(profissional_id uuid) returns text
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  return (select p.apresentacao from public.profissional p where p.id = apresentacao_profissional.profissional_id);
end;
$$;
comment on function api.apresentacao_profissional(uuid) is '[0090, R6d] Texto de apresentação da profissional, para o campo do cadastro da equipe. Coordenação e diretoria, AAL2.';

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
grant  execute on function api.salvar_apresentacao_profissional(uuid, text) to authenticated;
grant  execute on function api.apresentacao_profissional(uuid)            to authenticated;
grant  execute on function api.card_enfermeira(uuid)                      to authenticated;

-- 5. Textos do card ------------------------------------------------------------------
-- Novos: entram em rascunho e a tela avisa até a Camila e o Leonardo validarem.

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status, aprovado_em) values
  ('card_enfermeira_titulo', 'whatsapp', 'familia', 'Quem vai cuidar de vocês', array[]::text[], 'rascunho', null),
  ('card_enfermeira_apresentacao_padrao', 'whatsapp', 'familia',
   'Ela faz parte da equipe da Kraamzorg e vai acompanhar vocês nos primeiros dias em casa, com cuidado, presença e acolhimento.',
   array[]::text[], 'rascunho', null)
on conflict (chave) do nothing;
