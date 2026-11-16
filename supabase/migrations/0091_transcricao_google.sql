-- =============================================================================
-- 0091_transcricao_google.sql · R6d (reunião de 10/11/2026; PRD v4.8, D-30,
-- 6.3, 13, 14 e 21.3)
--
-- A transcrição do Gemini no Google Meet chega sozinha à sessão de
-- orientação. O Meet salva a transcrição como Google Doc no Drive do
-- organizador e anexa ao evento do Google Agenda; o fluxo 4 do n8n (entrada
-- D) lê o evento pelo id que o banco guardou, exporta o Doc como texto e
-- entrega aqui. Nada disso roda com parametro.transcricao_google_ativa falso.
--
--   1. sessao_venda_gravacao ganha transcricao_origem (colada, arquivo ou
--      google) e transcricao_google_buscada_em (última procura no Google, que
--      espaça as procuras pelo intervalo do parâmetro).
--   2. Parâmetros transcricao_google_ativa (falso) e transcricao_google
--      (intervalo, espera depois do fim, janela, lote e os termos do título
--      do anexo).
--   3. agente.reunioes_sem_transcricao(): só ids (sessão e evento) das
--      reuniões passadas, com consentimento, sem transcrição. Marca a procura.
--   4. agente.gravar_transcricao_google(tipo, reuniao_id, evento_id, texto):
--      só escreve. Confere de novo, sob trava, parâmetro, evento, estado,
--      consentimento, transcrição vazia e tamanho. Nunca sobrescreve texto já
--      guardado e nunca devolve conteúdo.
--   5. api.registrar_gravacao_sessao_venda ganha `origem` (colada ou
--      arquivo); api.sessao_venda_gravacao devolve a origem e se a
--      transcrição desta sessão chega sozinha.
--
-- Consulta pré-natal: consulta_prenatal não guarda evento nem link de
-- reunião (api.agendar_consulta_prenatal, 0021, recebe só data e condutor),
-- então não há o que ler no Google. O ponto de ligar é o ramo `tipo` de
-- agente.gravar_transcricao_google, que hoje recusa 'consulta_prenatal'
-- (docs/sessoes/r6d-transcricao-google.md).
--
-- A extração por IA não é chamada aqui: segue manual e desligada por
-- parametro.transcricao_extracao_ativa (L-06).
-- =============================================================================

-- 1. Colunas ---------------------------------------------------------------------
alter table public.sessao_venda_gravacao
  add column if not exists transcricao_origem text,
  add column if not exists transcricao_google_buscada_em timestamptz;

do $$
begin
  if not exists (select 1 from pg_catalog.pg_constraint
                 where conname = 'sessao_venda_gravacao_transcricao_origem_valida') then
    alter table public.sessao_venda_gravacao
      add constraint sessao_venda_gravacao_transcricao_origem_valida
        check (transcricao_origem is null or transcricao_origem in ('colada', 'arquivo', 'google'));
  end if;
end;
$$;
comment on column public.sessao_venda_gravacao.transcricao_origem is '[R6d] De onde veio a transcrição: colada, arquivo (.txt ou .vtt) ou google (Doc do Meet, pelo fluxo 4). Nulo com texto guardado antes da 0091 vale como colada.';
comment on column public.sessao_venda_gravacao.transcricao_google_buscada_em is '[R6d] Última vez que o fluxo 4 procurou a transcrição desta sessão no Google. Espaça as procuras por parametro.transcricao_google.intervalo_minutos.';

-- 2. Parâmetros ------------------------------------------------------------------
insert into public.parametro (chave, valor, descricao) values
  ('transcricao_google_ativa', 'false',
   '[R6d] Busca automática da transcrição do Gemini (Google Meet) para a sessão de orientação. Desligada até a Kraamzorg ligar a transcrição no Workspace e dar à credencial Google do n8n a leitura dos arquivos do Meet no Drive. Desligada, nada é procurado e a transcrição entra colada ou por arquivo.'),
  ('transcricao_google',
   '{"intervalo_minutos": 30, "espera_minutos": 15, "janela_dias": 3, "lote": 20, "termos_titulo": ["Transcrição", "Transcript", "Transcripción"]}',
   '[R6d] Busca da transcrição do Google: intervalo_minutos entre duas procuras da mesma reunião; espera_minutos depois do fim da reunião antes da primeira; janela_dias depois da reunião em que ainda procura; lote, reuniões por rodada; termos_titulo, palavras que identificam o anexo de transcrição no evento (o Meet dá o título no idioma da conta).')
on conflict (chave) do nothing;

-- 3. Interno ---------------------------------------------------------------------
create or replace function privado.transcricao_google_ativa() returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select coalesce((select p.valor = 'true'::jsonb from public.parametro p where p.chave = 'transcricao_google_ativa'), false)
$$;
comment on function privado.transcricao_google_ativa() is '[R6d] parametro.transcricao_google_ativa; falso se ausente. Sem grant.';

-- 4. Lista para o fluxo 4 --------------------------------------------------------
create or replace function agente.reunioes_sem_transcricao() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg       jsonb := coalesce(privado.agente_parametro('transcricao_google'), '{}'::jsonb);
  v_intervalo integer := greatest(coalesce((v_cfg ->> 'intervalo_minutos')::integer, 30), 1);
  v_espera    integer := greatest(coalesce((v_cfg ->> 'espera_minutos')::integer, 15), 0);
  v_janela    integer := greatest(coalesce((v_cfg ->> 'janela_dias')::integer, 3), 0);
  v_lote      integer := least(greatest(coalesce((v_cfg ->> 'lote')::integer, 20), 1), 100);
  v_bloco     integer := coalesce(privado.agenda_bloco(), 0);
  v_termos    jsonb := coalesce(v_cfg -> 'termos_titulo', '[]'::jsonb);
  v_itens     jsonb;
begin
  perform privado.agente_contexto();
  if not privado.transcricao_google_ativa() then
    return pg_catalog.jsonb_build_object('ok', true, 'ativa', false, 'termos_titulo', '[]'::jsonb, 'itens', '[]'::jsonb);
  end if;
  if pg_catalog.jsonb_typeof(v_termos) <> 'array' then
    v_termos := '[]'::jsonb;
  end if;

  with escolhidas as (
    select g.id as gravacao_id, s.id as sessao_id, s.evento_calendar_id, s.agendada_para
    from public.sessao_venda_gravacao g
    join public.sessao_venda s on s.id = g.sessao_id
    where g.consentimento_gravacao
      and g.transcricao is null
      and s.status in ('agendada', 'realizada')
      and s.evento_calendar_id is not null
      and s.agendada_para + pg_catalog.make_interval(mins => v_bloco + v_espera) <= pg_catalog.now()
      and s.agendada_para >= pg_catalog.now() - pg_catalog.make_interval(days => v_janela)
      and (g.transcricao_google_buscada_em is null
           or g.transcricao_google_buscada_em <= pg_catalog.now() - pg_catalog.make_interval(mins => v_intervalo))
    order by s.agendada_para, s.id
    limit v_lote
    for update of g skip locked
  ), marcadas as (
    update public.sessao_venda_gravacao g
       set transcricao_google_buscada_em = pg_catalog.now()
      from escolhidas e
     where g.id = e.gravacao_id
    returning e.sessao_id, e.evento_calendar_id, e.agendada_para
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'tipo', 'sessao_venda', 'reuniao_id', m.sessao_id, 'evento_id', m.evento_calendar_id)
           order by m.agendada_para, m.sessao_id), '[]'::jsonb)
    into v_itens
  from marcadas m;

  return pg_catalog.jsonb_build_object('ok', true, 'ativa', true, 'termos_titulo', v_termos, 'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.reunioes_sem_transcricao() is '[R6d] Fluxo 4, entrada D: as sessões de orientação já passadas (fim mais espera_minutos), dentro de janela_dias, com evento no Google, consentimento de gravação e sem transcrição, no máximo lote, cada uma no máximo a cada intervalo_minutos (parametro.transcricao_google). Devolve só tipo, id da reunião e id do evento, mais os termos do título do anexo; nunca nome, transcrição ou dado da família. Com transcricao_google_ativa falso, lista vazia.';

-- 5. Gravação --------------------------------------------------------------------
create or replace function agente.gravar_transcricao_google(
  tipo        text,
  reuniao_id  uuid,
  evento_id   text,
  transcricao text
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_s     public.sessao_venda;
  v_g     public.sessao_venda_gravacao;
  v_texto text := nullif(pg_catalog.btrim(gravar_transcricao_google.transcricao), '');
  v_max   numeric;
begin
  perform privado.agente_contexto();
  if not privado.transcricao_google_ativa() then
    return pg_catalog.jsonb_build_object('ok', true, 'gravada', false, 'motivo', 'desligada');
  end if;
  -- ponytail: só a sessão de orientação guarda o evento do Google. A consulta
  -- pré-natal entra aqui quando guardar o id do evento, por um ramo que só
  -- escreve (docs/sessoes/r6d-transcricao-google.md).
  if gravar_transcricao_google.tipo is distinct from 'sessao_venda' then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'tipo_nao_coberto');
  end if;

  select s.* into v_s from public.sessao_venda s where s.id = gravar_transcricao_google.reuniao_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'reuniao_nao_encontrada');
  end if;
  if v_s.evento_calendar_id is null or v_s.evento_calendar_id is distinct from gravar_transcricao_google.evento_id then
    return pg_catalog.jsonb_build_object('ok', true, 'gravada', false, 'motivo', 'outro_evento');
  end if;
  if v_s.status not in ('agendada', 'realizada') then
    return pg_catalog.jsonb_build_object('ok', true, 'gravada', false, 'motivo', 'fora_de_estado');
  end if;

  select g.* into v_g from public.sessao_venda_gravacao g where g.sessao_id = v_s.id for update;
  if not found or not v_g.consentimento_gravacao then
    return pg_catalog.jsonb_build_object('ok', true, 'gravada', false, 'motivo', 'sem_consentimento');
  end if;
  if v_g.transcricao is not null then
    -- a colada à mão (ou a que já chegou) fica; repetir é inofensivo
    return pg_catalog.jsonb_build_object('ok', true, 'gravada', false, 'motivo', 'ja_tem_transcricao');
  end if;
  if v_texto is null then
    return pg_catalog.jsonb_build_object('ok', true, 'gravada', false, 'motivo', 'vazia');
  end if;
  v_max := privado.venda_numero('sessao_gravacao', 'transcricao_max_caracteres');
  if v_max is not null and pg_catalog.length(v_texto) > v_max then
    perform privado.venda_log('transcricao_google', 'sessao_venda', v_s.id::text, null,
      pg_catalog.jsonb_build_object('gravada', false, 'motivo', 'longa'));
    return pg_catalog.jsonb_build_object('ok', true, 'gravada', false, 'motivo', 'longa');
  end if;

  update public.sessao_venda_gravacao g
     set transcricao = v_texto, transcricao_origem = 'google', resumo = null
   where g.id = v_g.id;

  perform privado.venda_log('transcricao_google', 'sessao_venda', v_s.id::text, null,
    pg_catalog.jsonb_build_object('gravada', true, 'origem', 'google'));
  return pg_catalog.jsonb_build_object('ok', true, 'gravada', true);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.gravar_transcricao_google(text, uuid, text, text) is '[R6d] Fluxo 4, entrada D: grava a transcrição exportada do Doc do Meet na sessão de orientação, pelo id que veio de agente.reunioes_sem_transcricao e só se o evento ainda for o da sessão. Só escreve: devolve {ok, gravada, motivo}, nunca texto. Não grava com o parâmetro desligado, sem consentimento, fora de agendada ou realizada, nem por cima de transcrição já guardada. Log sem o texto; o gatilho de auditoria oculta a transcrição. tipo consulta_prenatal ainda recusado (sem evento guardado).';

-- 6. App: origem da transcrição --------------------------------------------------
drop function if exists api.registrar_gravacao_sessao_venda(uuid, boolean, text);
create or replace function api.registrar_gravacao_sessao_venda(
  sessao_id      uuid,
  consentimento  boolean,
  transcricao    text default null,
  origem         text default 'colada'
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_s       public.sessao_venda;
  v_g       public.sessao_venda_gravacao;
  v_versao  text;
  v_max     numeric;
  v_texto   text := nullif(pg_catalog.btrim(registrar_gravacao_sessao_venda.transcricao), '');
  v_origem  text := case when registrar_gravacao_sessao_venda.origem = 'arquivo' then 'arquivo' else 'colada' end;
  v_existia boolean;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  v_s := privado.venda_pode_gravacao(registrar_gravacao_sessao_venda.sessao_id);
  if v_s.status not in ('agendada', 'realizada') then
    perform privado.venda_recusar('sessao_sem_gravacao', v_s.status::text);
  end if;
  if registrar_gravacao_sessao_venda.consentimento is null then
    perform privado.venda_recusar('consentimento_obrigatorio');
  end if;

  v_versao := privado.venda_parametro('sessao_gravacao') ->> 'termo_versao';
  v_max := privado.venda_numero('sessao_gravacao', 'transcricao_max_caracteres');
  if registrar_gravacao_sessao_venda.consentimento and v_versao is null then
    perform privado.venda_recusar('termo_sem_versao');
  end if;
  if v_texto is not null and not registrar_gravacao_sessao_venda.consentimento then
    perform privado.venda_recusar('sem_consentimento');
  end if;
  if v_texto is not null and v_max is not null and pg_catalog.length(v_texto) > v_max then
    perform privado.venda_recusar('transcricao_longa');
  end if;

  select g.* into v_g from public.sessao_venda_gravacao g where g.sessao_id = v_s.id for update;
  v_existia := found;

  if not registrar_gravacao_sessao_venda.consentimento then
    -- sem consentimento (ou retirado): nada fica guardado.
    if v_existia then
      update public.sessao_venda_gravacao g
         set consentimento_gravacao = false, consentimento_versao = null, consentimento_em = null,
             transcricao = null, transcricao_origem = null, resumo = null, gravacao_path = null
       where g.id = v_g.id;
    else
      insert into public.sessao_venda_gravacao (sessao_id, consentimento_gravacao)
      values (v_s.id, false);
    end if;
  elsif v_existia then
    -- O texto que já está guardado volta igual no formulário: a origem só
    -- muda quando o texto muda (o que veio do Google continua do Google).
    update public.sessao_venda_gravacao g
       set consentimento_gravacao = true,
           consentimento_versao = case when g.consentimento_gravacao then g.consentimento_versao else v_versao end,
           consentimento_em = case when g.consentimento_gravacao then g.consentimento_em else pg_catalog.now() end,
           transcricao = coalesce(v_texto, g.transcricao),
           transcricao_origem = case when v_texto is not null and v_texto is distinct from g.transcricao
                                     then v_origem else g.transcricao_origem end,
           resumo = case when v_texto is not null and v_texto is distinct from g.transcricao then null else g.resumo end
     where g.id = v_g.id;
  else
    insert into public.sessao_venda_gravacao (sessao_id, consentimento_gravacao, consentimento_versao, consentimento_em,
                                              transcricao, transcricao_origem)
    values (v_s.id, true, v_versao, pg_catalog.now(), v_texto, case when v_texto is not null then v_origem end);
  end if;

  perform privado.venda_log('sessao_venda_gravacao', 'sessao_venda', v_s.id::text, null,
    pg_catalog.jsonb_build_object('consentimento', registrar_gravacao_sessao_venda.consentimento,
                                  'termo_versao', case when registrar_gravacao_sessao_venda.consentimento then v_versao end,
                                  'transcricao', v_texto is not null,
                                  'origem', case when v_texto is not null then v_origem end));

  return pg_catalog.jsonb_build_object('ok', true, 'sessao_id', v_s.id,
    'consentimento', registrar_gravacao_sessao_venda.consentimento,
    'termo_versao', case when registrar_gravacao_sessao_venda.consentimento then v_versao end);
end;
$$;
comment on function api.registrar_gravacao_sessao_venda(uuid, boolean, text, text) is '[P29 item 3; R6d acrescenta origem] Consentimento de gravação com a versão do termo (parametro.sessao_gravacao.termo_versao) e transcrição colada ou de arquivo (origem), em sessao_venda_gravacao. Só quem conduziu e a diretoria, AAL2. Transcrição exige consentimento; consentimento negado ou retirado apaga transcrição, resumo e gravação. Transcrição nova apaga o resumo antigo; a origem só muda quando o texto muda. Log sem o texto.';

create or replace function api.sessao_venda_gravacao(sessao_id uuid)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_conduzida_por uuid;
  v_evento        text;
  v_gravacao      public.sessao_venda_gravacao;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);

  select s.conduzida_por, s.evento_calendar_id into v_conduzida_por, v_evento
  from public.sessao_venda s where s.id = sessao_venda_gravacao.sessao_id;
  if not found then
    raise exception 'api.sessao_venda_gravacao: sessão % não existe', sessao_venda_gravacao.sessao_id
      using errcode = 'P0002';
  end if;

  if not privado.tem_papel('diretoria') and v_conduzida_por is distinct from auth.uid() then
    raise exception 'api.sessao_venda_gravacao: só quem conduziu a sessão e a diretoria (PRD 13)'
      using errcode = '42501';
  end if;

  select g.* into v_gravacao from public.sessao_venda_gravacao g where g.sessao_id = sessao_venda_gravacao.sessao_id;
  if not found then
    return null;
  end if;

  perform privado.registrar_leitura(
    'sessao_venda_gravacao',
    v_gravacao.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.sessao_venda_gravacao', 'sessao_id', sessao_venda_gravacao.sessao_id));

  return pg_catalog.jsonb_build_object(
    'id', v_gravacao.id,
    'sessao_id', v_gravacao.sessao_id,
    'consentimento_gravacao', v_gravacao.consentimento_gravacao,
    'consentimento_versao', v_gravacao.consentimento_versao,
    'consentimento_em', v_gravacao.consentimento_em,
    'gravacao_path', v_gravacao.gravacao_path,
    'transcricao', v_gravacao.transcricao,
    'transcricao_origem', case when v_gravacao.transcricao is not null
                               then coalesce(v_gravacao.transcricao_origem, 'colada') end,
    -- o id do evento nunca vai ao app; só se a transcrição desta sessão chega sozinha
    'transcricao_google_ativa', privado.transcricao_google_ativa() and v_evento is not null,
    'resumo', v_gravacao.resumo);
end;
$$;
comment on function api.sessao_venda_gravacao(uuid) is 'Única leitura de sessao_venda_gravacao (PRD 6.10 regra 6, 13): quem conduziu e a diretoria, AAL2, grava leitura no log. ADR 0002 seção 5. [R6d] Devolve também transcricao_origem (colada, arquivo ou google) e transcricao_google_ativa (o recurso está ligado e a sessão tem evento no Google), nunca o id do evento.';

-- 7. Grants ----------------------------------------------------------------------
revoke execute on function privado.transcricao_google_ativa()                               from public, anon, authenticated, service_role;
revoke execute on function agente.reunioes_sem_transcricao()                                from public, anon, authenticated, service_role;
revoke execute on function agente.gravar_transcricao_google(text, uuid, text, text)         from public, anon, authenticated, service_role;
revoke execute on function api.registrar_gravacao_sessao_venda(uuid, boolean, text, text)   from public, anon, service_role;
revoke execute on function api.sessao_venda_gravacao(uuid)                                  from public, anon, service_role;
grant  execute on function agente.reunioes_sem_transcricao()                                to n8n_agente;
grant  execute on function agente.gravar_transcricao_google(text, uuid, text, text)         to n8n_agente;
grant  execute on function api.registrar_gravacao_sessao_venda(uuid, boolean, text, text)   to authenticated;
grant  execute on function api.sessao_venda_gravacao(uuid)                                  to authenticated;
