-- =============================================================================
-- 0163_inicio_whatsapp_comercial.sql · pedido da Camila 19/12 (B5)
--
-- O Início comercial e o da diretoria não liam conversa nem mensagem: o que
-- chega no WhatsApp (gravado sempre por agente.registrar_mensagem, mesmo com a
-- Isadora desligada) não aparecia ali. Esta migration dá ao Início um bloco
-- "WhatsApp do comercial", só com contagens e o primeiro nome mais o final do
-- telefone dos contatos sem lead (LGPD: nenhum conteúdo de mensagem).
--
--   1. privado.whatsapp_comercial(inicio, fim, inicio_anterior, fim_anterior):
--      escopo = conversas comerciais (classificação lead, cliente ou
--      nao_classificado, as mesmas da Isadora; equipe, parceiro e fornecedor
--      ficam fora).
--        * recebidas: mensagens de entrada no período, e no período anterior;
--        * aguardando: última mensagem da conversa é da família e chegou no
--          período (ultima_entrada_em > ultima_saida_em, ou sem saída);
--        * sem_lead: conversa sem família ligada (lead ou nao_classificado,
--          com telefone e com mensagem da família) começada no período, com
--          até 5 para o atalho "Criar lead" (o comercial cria na conversa,
--          nunca automático);
--        * em_cadencia: agora, conversas com retorno da cadência agendado ou
--          enviado neste silêncio, a mesma fonte do motor
--          (automacao_execucao followup_d1 e followup_d3_d14 cujo
--          payload.ultima_entrada_em é a última entrada da conversa; 0134),
--          fora de humano_comercial.
--   2. api.whatsapp_comercial(...): comercial ou diretoria (diretoria com
--      AAL2 pela regra do perfil), período válido de até 400 dias.
--
-- Nenhuma tabela, coluna, política ou função existente muda.
-- =============================================================================

create or replace function privado.whatsapp_comercial(
  inicio timestamptz, fim timestamptz, inicio_anterior timestamptz, fim_anterior timestamptz)
  returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  with c as (
    select c.*
    from public.conversa c
    where c.classificacao in ('lead', 'cliente', 'nao_classificado')
  ),
  sem_lead as (
    select c.id, c.ultima_entrada_em,
           nullif(pg_catalog.split_part(pg_catalog.btrim(coalesce(c.nome_contato_salvo, c.nome_whatsapp, '')), ' ', 1), '') as primeiro_nome,
           pg_catalog.right(pg_catalog.regexp_replace(c.telefone_e164, '[^0-9]', '', 'g'), 4) as final_telefone
    from c
    where c.familia_id is null
      and c.classificacao in ('lead', 'nao_classificado')
      and c.telefone_e164 is not null
      and c.ultima_entrada_em is not null
      and coalesce(c.primeira_msg_em, c.criado_em) >= whatsapp_comercial.inicio
      and coalesce(c.primeira_msg_em, c.criado_em) < whatsapp_comercial.fim
  )
  select pg_catalog.jsonb_build_object(
    'recebidas', (
      select count(*)::integer from public.mensagem m join c on c.id = m.conversa_id
      where m.direcao = 'entrada'
        and m.enviada_em >= whatsapp_comercial.inicio and m.enviada_em < whatsapp_comercial.fim),
    'recebidas_anterior', (
      select count(*)::integer from public.mensagem m join c on c.id = m.conversa_id
      where m.direcao = 'entrada'
        and m.enviada_em >= whatsapp_comercial.inicio_anterior and m.enviada_em < whatsapp_comercial.fim_anterior),
    'aguardando', (
      select count(*)::integer from c
      where c.ultima_entrada_em >= whatsapp_comercial.inicio and c.ultima_entrada_em < whatsapp_comercial.fim
        and (c.ultima_saida_em is null or c.ultima_saida_em < c.ultima_entrada_em)),
    'sem_lead', (select count(*)::integer from sem_lead),
    'sem_lead_lista', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'conversa_id', s.id,
               'primeiro_nome', s.primeiro_nome,
               'final_telefone', s.final_telefone,
               'ultima_entrada_em', s.ultima_entrada_em) order by s.ultima_entrada_em desc)
      from (select * from sem_lead order by ultima_entrada_em desc limit 5) s), '[]'::jsonb),
    'em_cadencia', (
      select count(*)::integer from c
      where c.agente_encerrado_em is null
        and c.ultima_entrada_em is not null
        and exists (
          select 1 from public.automacao_execucao e
          where e.automacao_id in ('followup_d1', 'followup_d3_d14')
            -- [0165] em modo teste a etapa fora da lista espera o comercial (cancelada, aguardando_comercial)
            and (e.status in ('agendada', 'executada')
                 or (e.status = 'cancelada' and e.motivo_aborto = 'aguardando_comercial'))
            and e.payload ->> 'conversa_id' = c.id::text
            and (e.payload ->> 'ultima_entrada_em')::timestamptz = c.ultima_entrada_em)))
$$;
comment on function privado.whatsapp_comercial(timestamptz, timestamptz, timestamptz, timestamptz) is '[0163, Camila 19/12] Bloco "WhatsApp do comercial" do Início, nas conversas lead, cliente ou nao_classificado: mensagens de entrada no período e no anterior, conversas cuja última mensagem é da família e chegou no período, conversas sem família começadas no período (até 5 com primeiro nome e 4 últimos dígitos do telefone, para o atalho "Criar lead") e conversas em cadência agora (automacao_execucao followup agendada ou executada neste silêncio, fora de humano_comercial). Nenhum conteúdo de mensagem. Sem grant.';
revoke execute on function privado.whatsapp_comercial(timestamptz, timestamptz, timestamptz, timestamptz) from public, anon, authenticated, service_role;

create or replace function api.whatsapp_comercial(
  desde timestamptz, ate timestamptz, desde_anterior timestamptz, ate_anterior timestamptz)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], false);
  -- ponytail: teto de 400 dias cobre o personalizado de até 1 ano da tela, sem varrer a base inteira
  if whatsapp_comercial.desde is null or whatsapp_comercial.ate is null
     or whatsapp_comercial.desde_anterior is null or whatsapp_comercial.ate_anterior is null
     or whatsapp_comercial.ate <= whatsapp_comercial.desde
     or whatsapp_comercial.ate_anterior <= whatsapp_comercial.desde_anterior
     or whatsapp_comercial.ate - whatsapp_comercial.desde > interval '400 days'
     or whatsapp_comercial.ate_anterior - whatsapp_comercial.desde_anterior > interval '400 days' then
    raise exception 'whatsapp_comercial: periodo_invalido' using errcode = '22023';
  end if;
  return privado.whatsapp_comercial(whatsapp_comercial.desde, whatsapp_comercial.ate,
                                    whatsapp_comercial.desde_anterior, whatsapp_comercial.ate_anterior);
end;
$$;
comment on function api.whatsapp_comercial(timestamptz, timestamptz, timestamptz, timestamptz) is '[0163, Camila 19/12] Início: bloco "WhatsApp do comercial" do período [desde, ate) com o anterior [desde_anterior, ate_anterior). Comercial ou diretoria (diretoria em AAL2, regra do perfil). Período de até 400 dias. Só contagens, primeiro nome e final do telefone; nenhum conteúdo de mensagem.';
revoke execute on function api.whatsapp_comercial(timestamptz, timestamptz, timestamptz, timestamptz) from public, anon, service_role;
grant execute on function api.whatsapp_comercial(timestamptz, timestamptz, timestamptz, timestamptz) to authenticated;
