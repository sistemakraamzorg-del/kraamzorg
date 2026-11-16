-- =============================================================================
-- 0080_audios_da_familia.sql
-- Revisão 2 (R6b, ação 34 da ata). PRD v4.8, 6.5: o áudio de fechamento do
-- atendimento fica no prontuário e a diretoria e a coordenação escutam pela
-- ficha do cliente e pelas evoluções. A ficha só conhece o id da família, e a
-- lista de Evoluções só traz atendimento concluído; esta função lista os
-- áudios de todos os acompanhamentos da família, inclusive o que está em curso.
--
-- Só leitura: sem tabela, sem coluna, sem enum. Leitura assistencial por
-- assistencial.ler_*, que grava a linha de leitura no log antes de devolver.
-- Coordenação e diretoria, AAL2. A enfermeira continua vendo o que é dela pela
-- evolução (api.audios_do_acompanhamento, 0074). Nunca devolve o caminho do
-- arquivo: ouvir continua por api.audio_da_visita_para_ouvir (URL assinada
-- curta). A transcrição só sai com parametro.transcricao_audio_ativa ligado
-- (L-04). SQL escrito, NÃO aplicado: depende de revisão humana.
--
-- Idempotente: pode ser colada de novo no SQL Editor.
-- =============================================================================

create or replace function assistencial.ler_audios_familia(p_familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_ativa  boolean := privado.transcricao_audio_ativa();
  v_audios jsonb;
  v_seg    integer;
begin
  if not (privado.tem_papel('coordenacao') or privado.tem_papel('diretoria')) then
    raise exception 'audio: leitura dos áudios da família fora do seu acesso (PRD 13)' using errcode = '42501';
  end if;
  if not exists (select 1 from public.familia f where f.id = p_familia_id) then
    perform privado.recusar('audio', 'familia_inexistente');
  end if;

  perform privado.registrar_leitura('anexo_audio', p_familia_id::text,
    pg_catalog.jsonb_build_object('funcao', 'assistencial.ler_audios_familia', 'familia_id', p_familia_id));

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', x.id, 'visita_id', vi.id, 'acompanhamento_id', a.id,
           'em_curso', a.estado not in ('encerrado', 'interrompido_familia', 'interrompido_clinico'),
           'dia_numero', vi.dia_numero, 'data', vi.data,
           'duracao_seg', x.duracao_seg, 'status', x.status, 'criado_em', x.criado_em,
           'transcricao', case when v_ativa then x.transcricao end)
           order by vi.data, vi.dia_numero, x.criado_em, x.id), '[]'::jsonb)
    into v_audios
  from public.anexo_audio x
  join public.visita vi on vi.id = x.visita_id
  join public.acompanhamento a on a.id = vi.acompanhamento_id
  where a.familia_id = p_familia_id;

  select case when pg_catalog.jsonb_typeof(p.valor) = 'number' then (p.valor #>> '{}')::integer end
    into v_seg from public.parametro p where p.chave = 'audio_url_assinada_segundos';

  return pg_catalog.jsonb_build_object('transcricao_ativa', v_ativa, 'url_assinada_segundos', v_seg,
                                       'audios', v_audios);
end;
$$;
comment on function assistencial.ler_audios_familia(uuid) is '[0080] Leitura auditada dos áudios gravados nas visitas de todos os acompanhamentos da família, inclusive o que está em curso (PRD 6.5, ficha do cliente): dia, data, duração, situação e, só com parametro.transcricao_audio_ativa ligado, a transcrição. Nunca devolve o caminho do arquivo. Grava ''leitura'' antes de devolver. Só coordenação e diretoria. Sem grant.';

create or replace function api.audios_da_familia(p_familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  return assistencial.ler_audios_familia(p_familia_id);
end;
$$;
comment on function api.audios_da_familia(uuid) is '[0080] Áudios do atendimento para ouvir pela ficha do cliente (PRD 6.5): coordenação e diretoria, AAL2, atendimento concluído ou em curso. A transcrição só vem com parametro.transcricao_audio_ativa ligado. Grava a leitura no log.';

-- --- Permissões ---------------------------------------------------------------
revoke execute on function assistencial.ler_audios_familia(uuid) from public, anon, authenticated, service_role;
revoke execute on function api.audios_da_familia(uuid)           from public, anon, service_role;
grant execute on function api.audios_da_familia(uuid)            to authenticated;
