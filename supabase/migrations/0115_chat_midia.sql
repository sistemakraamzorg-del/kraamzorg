-- 0115: mídia no chat da equipe (PRD D-41, R11).
--
-- Pedido da Kraamzorg em 14/12/2026: o chat da equipe espelha o WhatsApp, com
-- emoji, foto, arquivo e nota de voz. O envio sai pelo adaptador de mensageria
-- (`/send/media` da UAZAPI), com o freio conferido lá. Aqui fica só o registro
-- e o limite de tamanho:
--
--   1. parametro.conversa_midia: o tamanho máximo do arquivo que a equipe
--      envia. O teto técnico (4 MB, corpo de requisição da Vercel) mora no app;
--      o parâmetro só reduz.
--   2. api.conversa_midia_limites(): o comercial e a coordenação não leem
--      parametro pela RLS; a tela lê o limite por aqui.
--   3. api.registrar_midia_conversa: grava a mídia que a equipe enviou, com o
--      tipo, a legenda mascarada e o autor. O arquivo não é guardado em lugar
--      nenhum (midia_path fica nulo). Função nova, e não mais um parâmetro em
--      api.registrar_resposta_conversa, para o PostgREST não ter duas
--      assinaturas para escolher.
--
-- Sem esta migration o app continua enviando: a mensagem fica registrada como
-- texto, pelo caminho antigo, com a frase "Foto enviada" e o autor.
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.

insert into public.parametro (chave, valor, descricao) values
  ('conversa_midia', '{"max_bytes": 4000000}',
   '[R11, D-41] Mídia que a equipe envia pela conversa do app (foto, documento, nota de voz). max_bytes: tamanho máximo do arquivo, em bytes. O app nunca passa de 4000000 (corpo de requisição da Vercel); valor menor aqui reduz o limite. O arquivo não é guardado.')
on conflict (chave) do nothing;

create or replace function api.conversa_midia_limites() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_cfg jsonb := coalesce(privado.agente_parametro('conversa_midia'), '{}'::jsonb);
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return pg_catalog.jsonb_build_object(
    'max_bytes', case when pg_catalog.jsonb_typeof(v_cfg -> 'max_bytes') = 'number'
                      then (v_cfg ->> 'max_bytes')::numeric::bigint end);
end;
$$;
comment on function api.conversa_midia_limites() is '[0115, D-41] Limite de tamanho da mídia que a equipe envia pela conversa (parametro.conversa_midia.max_bytes; nulo sem o parâmetro, e o app usa o teto técnico). Comercial, coordenação ou diretoria. Existe porque o comercial não lê parametro pela RLS.';

create or replace function api.registrar_midia_conversa(
    conversa_id uuid, tipo text, legenda text default null, wa_message_id text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_uid      uuid := auth.uid();
  v_tipo     text := registrar_midia_conversa.tipo;
  v_legenda  text := nullif(pg_catalog.btrim(registrar_midia_conversa.legenda), '');
  v_wamid    text := nullif(pg_catalog.btrim(registrar_midia_conversa.wa_message_id), '');
  v_mensagem uuid;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if v_tipo is null or v_tipo not in ('imagem', 'audio', 'documento') then
    raise exception 'api.registrar_midia_conversa: tipo de mídia inválido'
      using errcode = '22023';
  end if;
  perform 1 from public.conversa c where c.id = registrar_midia_conversa.conversa_id for update;
  if not found then
    raise exception 'api.registrar_midia_conversa: conversa % não existe', registrar_midia_conversa.conversa_id
      using errcode = 'P0002';
  end if;

  -- Mesmo desenho de api.registrar_resposta_conversa (0076): o envio já passou
  -- pelo adaptador e pelo freio, e só em conversa assumida (conferido no app
  -- antes de enviar). O arquivo não vem para cá: fica só o tipo, a legenda
  -- mascarada, o id da mensagem no provedor e quem enviou.
  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, wa_message_id,
                               enviada_por_perfil_id, criado_por)
  values (registrar_midia_conversa.conversa_id, 'saida', 'humano', v_tipo,
          privado.mascarar_documentos(v_legenda), v_wamid, v_uid, v_uid)
  on conflict (wa_message_id) do nothing
  returning id into v_mensagem;

  update public.conversa c
     set ultima_saida_em = pg_catalog.now()
   where c.id = registrar_midia_conversa.conversa_id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'conversa_id', registrar_midia_conversa.conversa_id,
    'mensagem_id', v_mensagem,
    'duplicada', v_mensagem is null);
end;
$$;
comment on function api.registrar_midia_conversa(uuid, text, text, text) is '[0115, D-41] Registra a mídia (imagem, audio ou documento) que alguém da equipe enviou pela conversa do app, depois de o adaptador de mensageria ter enviado (freio conferido lá): mensagem humana com o tipo, a legenda mascarada e o autor. O arquivo não é guardado (midia_path nulo). Comercial, coordenação ou diretoria, AAL pela regra do perfil. wa_message_id repetido não duplica.';

revoke execute on function api.conversa_midia_limites() from public, anon, service_role;
revoke execute on function api.registrar_midia_conversa(uuid, text, text, text) from public, anon, service_role;
grant execute on function api.conversa_midia_limites() to authenticated;
grant execute on function api.registrar_midia_conversa(uuid, text, text, text) to authenticated;
