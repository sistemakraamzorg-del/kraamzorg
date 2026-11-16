-- =============================================================================
-- 0074_evolucao_avisos_audio.sql
-- Revisão 2 da interface (10/11/2026), frente assistencial. PRD v4.8: 9.5
-- ("Avisos, PDF e áudio"), 6.5 (anexo_audio), 23.3 (avisos internos novos) e
-- L-04. SQL escrito, NÃO aplicado: depende de revisão humana (CLAUDE.md).
--
-- 1. Ação 36: a entrega da evolução avisa a coordenação no app, no aparelho e
--    no WhatsApp interno; a aprovação avisa a enfermeira no app e no aparelho.
--    O texto mora em mensagem_modelo (rascunho, C-43) e nunca leva nome de
--    paciente. As duas funções devolvem o aviso para o servidor do app
--    despachar os canais que só ele alcança.
-- 2. Ação 37: api.pdf_evolucao só devolve o PDF de documento que já passou
--    pela aprovação (aprovado, enviado ou erro_envio).
-- 3. Ações 34 e 35: api.audios_do_acompanhamento lista os áudios gravados nas
--    visitas, para a coordenação e a diretoria ouvirem pela evolução. A
--    transcrição só aparece e só é gravada com parametro.transcricao_audio_ativa
--    ligado (L-04: falso até a aprovação da controladora).
-- 4. Ação 34: cria o bucket privado audios-visita, onde o áudio da visita é
--    guardado. Nenhuma migration criava (pendência do P39). Mesmo padrão do
--    bucket documentos (0063): SEM política de storage.objects para
--    authenticated ou anon; o servidor do app grava e lê com a chave de
--    serviço, depois de api.* conferir papel, AAL2 e família.
--
-- Idempotente: pode ser colada de novo no SQL Editor.
-- =============================================================================

-- --- 1. Textos dos avisos (PRD 23.3) -----------------------------------------
-- Nascem em rascunho (invariante do 008). São avisos internos: nunca chegam à
-- família, por isso saem com privado.agente_texto(chave, false), como os
-- avisos ao grupo (0013).
insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('coordenacao_evolucao_entregue', 'whatsapp', 'equipe',
   'Há uma evolução de enfermagem para revisar.', array[]::text[], 'rascunho'),
  ('enfermeira_evolucao_aprovada', 'outro', 'equipe',
   'A evolução foi aprovada e já pode ser enviada ao médico.', array[]::text[], 'rascunho')
on conflict (chave) do nothing;

-- --- 2. Entrega: avisa a coordenação (ação 36) --------------------------------
-- Corpo da 0024, com o aviso novo no lugar de privado.venda_avisar.
create or replace function api.enviar_evolucao_para_revisao(p_relatorio_id uuid, p_versao_base integer default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_r      public.relatorio_medico;
  v_titulo text;
  v_canais text[] := array['app', 'push', 'whatsapp_interno'];
  c_link   constant text := '/evolucoes';
begin
  perform privado.autorizar(array['enfermeira', 'coordenacao']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select r.* into v_r from public.relatorio_medico r where r.id = p_relatorio_id for update;
  if not found then
    perform privado.recusar('evolucao', 'inexistente');
  end if;
  perform privado.evolucao_acesso(v_r.acompanhamento_id, true);
  if v_r.status <> 'rascunho' then
    perform privado.recusar('evolucao', 'fora_do_rascunho');
  end if;
  if p_versao_base is not null and v_r.edicao <> p_versao_base then
    raise exception 'evolucao:versao_desatualizada o documento mudou' using errcode = '40001';
  end if;
  if v_r.erros_validacao <> '[]'::jsonb then
    perform privado.recusar('evolucao', 'com_erros');
  end if;

  update public.relatorio_medico r set status = 'em_revisao', nota_revisao = null where r.id = v_r.id;

  -- Texto ausente não segura a entrega: sai o aviso de sempre, só no app.
  v_titulo := nullif(pg_catalog.btrim(coalesce(privado.agente_texto('coordenacao_evolucao_entregue', false), '')), '');
  if v_titulo is null then
    perform privado.venda_avisar('coordenacao', 'normal', 'Evolução de enfermagem aguardando aprovação', c_link);
    return pg_catalog.jsonb_build_object('id', v_r.id, 'status', 'em_revisao');
  end if;
  insert into public.notificacao (papel, prioridade, titulo, link, canais, criado_por)
  values ('coordenacao', 'normal', pg_catalog.left(v_titulo, 200), c_link, v_canais, auth.uid());
  return pg_catalog.jsonb_build_object('id', v_r.id, 'status', 'em_revisao',
    'aviso', pg_catalog.jsonb_build_object('titulo', pg_catalog.left(v_titulo, 200), 'link', c_link,
                                           'canais', pg_catalog.to_jsonb(v_canais)));
end;
$$;
comment on function api.enviar_evolucao_para_revisao(uuid, integer) is '[P41, 0074] A enfermeira entrega o rascunho para a coordenação aprovar. Só sem erro de validação. Avisa a coordenação no app, no aparelho e no WhatsApp interno, com o texto de mensagem_modelo (coordenacao_evolucao_entregue), sem nome de paciente; devolve o aviso para o servidor do app despachar. Enfermeira do acompanhamento ou coordenação, AAL2.';

-- --- 3. Aprovação: avisa a enfermeira (ação 36) -------------------------------
-- Corpo da 0052, com o aviso à enfermeira depois de aprovar.
create or replace function api.aprovar_evolucao(p_relatorio_id uuid, p_versao_base integer default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_r      public.relatorio_medico;
  v_a      public.acompanhamento;
  v_espec  public.especialidade_medico;
  v_dest   jsonb;
  v_uid    uuid;
  v_titulo text;
  v_canais text[] := array['app', 'push'];
  c_link   constant text := '/minhas-evolucoes';
begin
  perform privado.autorizar(array['coordenacao']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select r.* into v_r from public.relatorio_medico r where r.id = p_relatorio_id for update;
  if not found then
    perform privado.recusar('evolucao', 'inexistente');
  end if;
  select a.* into v_a from public.acompanhamento a where a.id = v_r.acompanhamento_id;
  if v_r.status <> 'em_revisao' then
    perform privado.recusar('evolucao', 'fora_da_revisao');
  end if;
  if p_versao_base is not null and v_r.edicao <> p_versao_base then
    raise exception 'evolucao:versao_desatualizada o documento mudou' using errcode = '40001';
  end if;
  if v_r.erros_validacao <> '[]'::jsonb then
    perform privado.recusar('evolucao', 'com_erros');
  end if;

  v_espec := case v_r.tipo when 'puerperal' then 'obstetra' else 'pediatra' end::public.especialidade_medico;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('especialidade', m.especialidade, 'medico_id', m.id)
                              order by m.criado_em)
    into v_dest
  from public.medico m
  where m.familia_id = v_a.familia_id and m.especialidade = v_espec
    and coalesce(m.telefone_e164, nullif(pg_catalog.btrim(coalesce(m.email, '')), '')) is not null;
  if v_dest is null then
    perform privado.recusar('evolucao', 'sem_contato_do_medico');
  end if;

  update public.relatorio_medico r
     set status = 'aprovado', aprovado_por = auth.uid(), aprovado_em = pg_catalog.now(), destinatarios = v_dest
   where r.id = v_r.id;
  perform privado.venda_log('evolucao_aprovada', 'relatorio_medico', v_r.id::text, null,
    pg_catalog.jsonb_build_object('tipo', v_r.tipo));

  -- Aviso de retorno à enfermeira. Sem login vinculado ou sem texto, a
  -- aprovação vale do mesmo jeito e a tela dela mostra o documento aprovado.
  select pr.usuario_id into v_uid from public.profissional pr where pr.id = v_r.profissional_id;
  v_titulo := nullif(pg_catalog.btrim(coalesce(privado.agente_texto('enfermeira_evolucao_aprovada', false), '')), '');
  if v_uid is null or v_titulo is null then
    return pg_catalog.jsonb_build_object('id', v_r.id, 'status', 'aprovado');
  end if;
  insert into public.notificacao (usuario_id, prioridade, titulo, link, canais, criado_por)
  values (v_uid, 'normal', pg_catalog.left(v_titulo, 200), c_link, v_canais, auth.uid());
  return pg_catalog.jsonb_build_object('id', v_r.id, 'status', 'aprovado',
    'aviso', pg_catalog.jsonb_build_object('titulo', pg_catalog.left(v_titulo, 200), 'link', c_link,
                                           'canais', pg_catalog.to_jsonb(v_canais), 'usuario_id', v_uid));
end;
$$;
comment on function api.aprovar_evolucao(uuid, integer) is '[P41, 15/10, 0074] A coordenação aprova o documento em revisão (PRD 9.5). Exige validação sem erro e um contato (telefone ou e-mail) do obstetra (puerperal) ou do pediatra (neonatal); guarda os destinatários. Avisa a enfermeira no app e no aparelho de que a evolução foi aprovada (mensagem_modelo enfermeira_evolucao_aprovada, sem nome de paciente) e devolve o aviso para o servidor do app despachar. Coordenação, AAL2.';

-- --- 4. PDF só da versão aprovada (ação 37) -----------------------------------
create or replace function api.pdf_evolucao(p_relatorio_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_r public.relatorio_medico;
begin
  perform privado.autorizar(array['enfermeira', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  select r.* into v_r from public.relatorio_medico r where r.id = p_relatorio_id;
  if not found then
    perform privado.recusar('evolucao', 'inexistente');
  end if;
  perform privado.evolucao_acesso(v_r.acompanhamento_id, false);
  if v_r.status not in ('aprovado', 'enviado', 'erro_envio') then
    perform privado.recusar('evolucao', 'nao_aprovada');
  end if;
  if v_r.pdf_path is null then
    perform privado.recusar('evolucao', 'sem_pdf');
  end if;
  perform privado.registrar_leitura('relatorio_medico', v_r.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.pdf_evolucao'));
  return pg_catalog.jsonb_build_object('pdf_path', v_r.pdf_path);
end;
$$;
comment on function api.pdf_evolucao(uuid) is '[P41, 0074] Caminho do PDF arquivado no storage privado (evolucoes/<id>.pdf); o servidor assina a URL curta. Só de documento que já passou pela aprovação (aprovado, enviado ou erro_envio): rascunho e em revisão não têm PDF. Grava a leitura no log. Enfermeira nas famílias atribuídas, coordenação e diretoria, AAL2.';

-- --- 5. Áudios do atendimento (ações 34 e 35) ---------------------------------
create or replace function privado.transcricao_audio_ativa() returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select coalesce((select p.valor = 'true'::jsonb from public.parametro p where p.chave = 'transcricao_audio_ativa'), false)
$$;
comment on function privado.transcricao_audio_ativa() is '[0074] Verdadeiro só com parametro.transcricao_audio_ativa = true (L-04: falso até a aprovação da controladora). Sem grant.';

create or replace function assistencial.ler_audios_acompanhamento(p_acompanhamento_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_a      public.acompanhamento;
  v_ativa  boolean := privado.transcricao_audio_ativa();
  v_audios jsonb;
  v_seg    integer;
begin
  v_a := privado.evolucao_acesso(p_acompanhamento_id, false);
  perform privado.registrar_leitura('anexo_audio', v_a.id::text,
    pg_catalog.jsonb_build_object('funcao', 'assistencial.ler_audios_acompanhamento'));

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', x.id, 'visita_id', vi.id, 'dia_numero', vi.dia_numero, 'data', vi.data,
           'duracao_seg', x.duracao_seg, 'status', x.status, 'criado_em', x.criado_em,
           'transcricao', case when v_ativa then x.transcricao end)
           order by vi.dia_numero, x.criado_em, x.id), '[]'::jsonb)
    into v_audios
  from public.anexo_audio x
  join public.visita vi on vi.id = x.visita_id
  where vi.acompanhamento_id = v_a.id;

  select case when pg_catalog.jsonb_typeof(p.valor) = 'number' then (p.valor #>> '{}')::integer end
    into v_seg from public.parametro p where p.chave = 'audio_url_assinada_segundos';

  return pg_catalog.jsonb_build_object('transcricao_ativa', v_ativa, 'url_assinada_segundos', v_seg,
                                       'audios', v_audios);
end;
$$;
comment on function assistencial.ler_audios_acompanhamento(uuid) is '[0074] Leitura auditada dos áudios gravados nas visitas de um acompanhamento (PRD 6.5): dia, data, duração, situação e, só com parametro.transcricao_audio_ativa ligado, a transcrição. Nunca devolve o caminho do arquivo: ouvir continua por api.audio_da_visita_para_ouvir. Grava ''leitura'' antes de devolver. Coordenação e diretoria em todos, enfermeira nas famílias atribuídas. Sem grant.';

create or replace function api.audios_do_acompanhamento(p_acompanhamento_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['enfermeira', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  return assistencial.ler_audios_acompanhamento(p_acompanhamento_id);
end;
$$;
comment on function api.audios_do_acompanhamento(uuid) is '[0074] Áudios do atendimento para ouvir pela evolução (PRD 6.5 e 9.5): enfermeira nas famílias atribuídas, coordenação e diretoria, AAL2. A transcrição só vem com parametro.transcricao_audio_ativa ligado. Grava a leitura no log.';

-- Transcrição: caminho pronto e desligado. As duas funções recusam com o
-- parâmetro em falso, então nenhum áudio sai para o provedor antes da
-- aprovação (PRD 21.3, L-04).
create or replace function api.iniciar_transcricao_audio(p_audio_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_au public.anexo_audio;
begin
  perform privado.autorizar(array['coordenacao']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if not privado.transcricao_audio_ativa() then
    perform privado.recusar('audio', 'transcricao_desligada');
  end if;
  select x.* into v_au from public.anexo_audio x where x.id = p_audio_id for update;
  if not found then
    perform privado.recusar('audio', 'inexistente');
  end if;
  if v_au.status = 'transcrito' then
    perform privado.recusar('audio', 'ja_transcrito');
  end if;
  update public.anexo_audio x set status = 'transcrevendo' where x.id = v_au.id;
  perform privado.registrar_leitura('anexo_audio', v_au.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.iniciar_transcricao_audio', 'visita_id', v_au.visita_id));
  return pg_catalog.jsonb_build_object('id', v_au.id, 'arquivo_path', v_au.arquivo_path);
end;
$$;
comment on function api.iniciar_transcricao_audio(uuid) is '[0074] Abre a transcrição de um áudio da visita: recusa com parametro.transcricao_audio_ativa em falso (L-04), marca o áudio como transcrevendo, grava a leitura e devolve o caminho no storage para o servidor do app mandar ao provedor. Coordenação, AAL2.';

create or replace function api.gravar_transcricao_audio(p_audio_id uuid, p_texto text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_au    public.anexo_audio;
  v_texto text := nullif(pg_catalog.btrim(coalesce(p_texto, '')), '');
begin
  perform privado.autorizar(array['coordenacao']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if not privado.transcricao_audio_ativa() then
    perform privado.recusar('audio', 'transcricao_desligada');
  end if;
  select x.* into v_au from public.anexo_audio x where x.id = p_audio_id for update;
  if not found then
    perform privado.recusar('audio', 'inexistente');
  end if;
  if v_au.status <> 'transcrevendo' then
    perform privado.recusar('audio', 'fora_da_transcricao');
  end if;
  -- Texto vazio é a falha do provedor: o áudio fica marcado para tentar de novo.
  update public.anexo_audio x
     set transcricao = coalesce(pg_catalog.left(v_texto, 20000), x.transcricao),
         status = (case when v_texto is null then 'erro' else 'transcrito' end)::public.status_audio
   where x.id = v_au.id;
  return pg_catalog.jsonb_build_object('id', v_au.id,
    'status', case when v_texto is null then 'erro' else 'transcrito' end);
end;
$$;
comment on function api.gravar_transcricao_audio(uuid, text) is '[0074] Guarda a transcrição de um áudio que está em transcrição (ou marca erro, com texto vazio). Recusa com parametro.transcricao_audio_ativa em falso (L-04). A coluna transcricao segue oculta no log de auditoria (0005). Coordenação, AAL2.';

-- --- 6. Bucket privado do áudio da visita (ação 34) ---------------------------
-- Só onde existe o schema storage (ambiente sem Docker não tem). Tamanho e
-- tipos aceitos ficam fora do bucket de propósito: moram em
-- parametro.audio_visita e o servidor confere antes de gravar.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public)
    values ('audios-visita', 'audios-visita', false)
    on conflict (id) do nothing;
    -- se alguém criou à mão em homologação: garante que é privado
    update storage.buckets set public = false where id = 'audios-visita';
  end if;
end $$;

-- --- Permissões ---------------------------------------------------------------
revoke execute on function privado.transcricao_audio_ativa()                from public, anon, authenticated, service_role;
revoke execute on function assistencial.ler_audios_acompanhamento(uuid)     from public, anon, authenticated, service_role;
revoke execute on function api.audios_do_acompanhamento(uuid)               from public, anon, service_role;
revoke execute on function api.iniciar_transcricao_audio(uuid)              from public, anon, service_role;
revoke execute on function api.gravar_transcricao_audio(uuid, text)         from public, anon, service_role;
revoke execute on function api.enviar_evolucao_para_revisao(uuid, integer)  from public, anon, service_role;
revoke execute on function api.aprovar_evolucao(uuid, integer)              from public, anon, service_role;
revoke execute on function api.pdf_evolucao(uuid)                           from public, anon, service_role;
grant execute on function api.audios_do_acompanhamento(uuid)                to authenticated;
grant execute on function api.iniciar_transcricao_audio(uuid)               to authenticated;
grant execute on function api.gravar_transcricao_audio(uuid, text)          to authenticated;
grant execute on function api.enviar_evolucao_para_revisao(uuid, integer)   to authenticated;
grant execute on function api.aprovar_evolucao(uuid, integer)               to authenticated;
grant execute on function api.pdf_evolucao(uuid)                            to authenticated;
