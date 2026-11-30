-- =============================================================================
-- 0099_paradas_isadora.sql · [R9] Toda parada da Isadora fica registrada e avisada
--
-- Fase de testes: a equipe precisa saber, na hora e com números, por que a
-- Isadora deixou de responder numa conversa. Cada ponto em que o motor para
-- (pausa, transferência aberta, freio, número fora da lista de teste, palavra
-- de alerta, classificador de saúde, alguém respondendo pelo celular da
-- Kraamzorg, envio negado) chama agente.registrar_parada:
--
-- 1. grava uma linha em agente.parada (motivo, ponto e detalhe curto, sem
--    texto da família e sem nome), base das métricas;
-- 2. devolve o aviso para o grupo da equipe (parametro.agente_aviso_paradas
--    .destino em grupo_whatsapp_por_destino), com o motivo legível e o link
--    da conversa. O mesmo motivo na mesma conversa só avisa de novo depois de
--    janela_minutos; a linha é gravada sempre.
--
-- Pontos que já avisam o grupo por conta própria (transferência, IA fora do
-- ar) só gravam a linha, sem segundo aviso.
--
-- Textos: motivos legíveis em parametro.agente_aviso_paradas.motivos e o
-- modelo da mensagem em mensagem_modelo.grupo_parada (texto interno da
-- equipe, nunca vai à família). Desligar: agente_aviso_paradas.ativo = false
-- (a linha continua sendo gravada).
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('agente_aviso_paradas',
   '{"ativo": true, "destino": "comercial", "janela_minutos": 60,
     "motivos": {
       "humano_digitou": "alguém respondeu pelo celular da Kraamzorg e a Isadora pausou",
       "fora_da_lista": "número fora da lista de teste",
       "freio": "freio acionado na família",
       "humano_comercial": "conversa entregue à equipe (só volta por Devolver à Isadora)",
       "transferencia": "transferência aberta para a equipe",
       "pausa": "Isadora pausada nesta conversa",
       "nao_lead": "conversa marcada como não lead",
       "desligado": "Isadora desligada no sistema",
       "equipe": "número da equipe ou do plantão",
       "alerta_termo": "palavra de alerta de saúde na mensagem",
       "alerta_classificador": "o classificador viu assunto de saúde na mensagem",
       "saude_modelo": "a Isadora acionou a equipe de saúde",
       "envio_negado": "o envio da resposta foi bloqueado no meio",
       "ia_fora_do_ar": "falha técnica da Isadora (a equipe já recebeu a transferência)",
       "outro": "motivo não identificado"
     }}',
   '[0099] Aviso ao grupo da equipe a cada parada da Isadora (fase de testes). ativo liga o aviso (a gravação em agente.parada é sempre); destino é a chave de grupo_whatsapp_por_destino; janela_minutos evita repetir o mesmo motivo na mesma conversa; motivos são os textos legíveis.')
on conflict (chave) do nothing;

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status, aprovado_em) values
  ('grupo_parada', 'whatsapp', 'equipe',
   E'⏸️ Isadora parou de responder ({telefone}) / Motivo: {motivo_legivel}{detalhe} / {link_conversa}',
   array['telefone', 'motivo_legivel', 'detalhe', 'link_conversa'], 'rascunho', null)
on conflict (chave) do nothing;

create table agente.parada (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default pg_catalog.now(),
  conversa_id uuid not null references public.conversa (id) on delete cascade,
  ponto text not null,                       -- onde o motor parou
  motivo text not null,                      -- chave de agente_aviso_paradas.motivos
  detalhe jsonb not null default '{}',       -- termo, motivo da transferência ou da pausa; nunca texto da família
  avisado boolean not null default false     -- devolveu aviso para o grupo
);
comment on table agente.parada is '[0099] Cada vez que a Isadora deixou de responder, com o ponto do motor, o motivo e um detalhe curto (sem texto da família, sem nome). Base das métricas da fase de testes (api.metricas_paradas_isadora). Exceção às colunas padrão (PRD 5.2): tabela de controle do agente.';
create index on agente.parada (conversa_id, motivo, criado_em desc);
create index on agente.parada (criado_em);
alter table agente.parada enable row level security;
revoke all on agente.parada from public, anon, authenticated, service_role, n8n_agente;

create or replace function agente.registrar_parada(conversa_id uuid, ponto text, detalhe jsonb) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg      jsonb := coalesce(privado.agente_parametro('agente_aviso_paradas'), '{}'::jsonb);
  v_c        public.conversa;
  v_e        jsonb;
  v_ponto    text := coalesce(nullif(pg_catalog.btrim(registrar_parada.ponto), ''), 'outro');
  v_entrada  jsonb := coalesce(registrar_parada.detalhe, '{}'::jsonb);
  v_motivo   text;
  v_det      jsonb := '{}'::jsonb;
  v_texto    text;
  v_handoff  text;
  v_avisar   boolean;
  v_jid      text;
  v_modelo   text;
  v_mensagem text;
  v_link     text;
  v_janela   integer;
begin
  perform privado.agente_contexto();
  select c.* into v_c from public.conversa c where c.id = registrar_parada.conversa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  v_e := privado.agente_estado_conversa(v_c.id);
  select h.motivo::text into v_handoff from public.handoff h
   where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido')
   order by h.criado_em desc limit 1;

  -- Motivo: o ponto do motor diz onde parou; o estado da conversa diz por quê.
  v_motivo := case
    when v_ponto = 'humano_digitou' then 'humano_digitou'
    when v_ponto = 'envio_negado' then 'envio_negado'
    when v_ponto = 'ia_fora_do_ar' then 'ia_fora_do_ar'
    when v_ponto = 'transferencia' then 'transferencia'
    when v_ponto = 'alerta' and v_entrada ->> 'origem' = 'filtro_termos' then 'alerta_termo'
    when v_ponto = 'alerta' then 'alerta_classificador'
    when v_ponto = 'silencio' and v_entrada ->> 'motivo' = 'saude' then 'saude_modelo'
    when v_ponto = 'antes_do_filtro' and v_entrada ->> 'razao' = 'equipe_ou_plantao' then 'equipe'
    when v_ponto = 'antes_do_filtro' then 'desligado'
    when v_e ->> 'modo' = 'teste' then 'fora_da_lista'
    when v_e ->> 'modo' = 'humano_nominal' then 'freio'
    when v_e ->> 'modo' = 'humano_comercial' then 'humano_comercial'
    when v_e ->> 'modo' = 'nao_lead' then 'nao_lead'
    when v_e ->> 'modo' = 'desligado' then 'desligado'
    when v_e ->> 'modo' = 'silencio' then 'equipe'
    when v_handoff is not null then 'transferencia'
    when v_e ->> 'modo' = 'pausado' then 'pausa'
    else 'outro'
  end;

  -- Detalhe curto: só chaves, termo aprovado e horários. Nada da fala da família.
  v_det := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'termo', v_entrada ->> 'termo',
    'alerta', v_entrada ->> 'alerta',
    'transferencia', v_handoff,
    'pausa_motivo', v_c.agente_pausa_motivo,
    'pausado_ate', case when v_c.agente_pausado_ate > pg_catalog.now()
                        then pg_catalog.to_char(v_c.agente_pausado_ate at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') end,
    'encerrado_motivo', v_c.agente_encerrado_motivo,
    'freio', case when v_motivo = 'freio' then v_e ->> 'estado_sensivel' end,
    'falha', v_entrada ->> 'falha',
    'modo', v_e ->> 'modo'));

  v_texto := case v_motivo
    when 'alerta_termo' then pg_catalog.format(' ("%s")', v_det ->> 'termo')
    when 'alerta_classificador' then pg_catalog.format(' (%s)', coalesce(v_det ->> 'alerta', 'saúde'))
    when 'transferencia' then pg_catalog.format(' (%s)', v_handoff)
    when 'pausa' then pg_catalog.format(' (%s, até %s)', coalesce(v_c.agente_pausa_motivo, 'sem motivo'), coalesce(v_det ->> 'pausado_ate', '?'))
    when 'humano_digitou' then coalesce(pg_catalog.format(' (até %s)', v_det ->> 'pausado_ate'), '')
    when 'humano_comercial' then coalesce(pg_catalog.format(' (%s)', v_c.agente_encerrado_motivo), '')
    when 'freio' then coalesce(pg_catalog.format(' (%s)', v_det ->> 'freio'), '')
    else ''
  end;

  -- Avisar: ligado, ponto que ainda não avisa o grupo, e sem aviso igual na janela.
  v_janela := coalesce((v_cfg ->> 'janela_minutos')::integer, 60);
  v_avisar := coalesce((v_cfg ->> 'ativo')::boolean, false)
              and v_ponto not in ('ia_fora_do_ar', 'transferencia')
              and not exists (select 1 from agente.parada p
                              where p.conversa_id = v_c.id and p.motivo = v_motivo and p.avisado
                                and p.criado_em > pg_catalog.now() - pg_catalog.make_interval(mins => v_janela));
  v_jid := privado.agente_parametro('grupo_whatsapp_por_destino') ->> coalesce(v_cfg ->> 'destino', 'comercial');
  v_modelo := coalesce(privado.agente_texto('grupo_parada', true), privado.agente_texto('grupo_parada', false));
  if v_jid is null or pg_catalog.btrim(v_jid) = '' or v_modelo is null then
    v_avisar := false;
  end if;

  if v_avisar then
    v_link := pg_catalog.regexp_replace(coalesce(privado.agente_parametro('link_ficha_modelo') #>> '{}', ''),
                                        '/familias/\{familia_id\}.*$', '/conversas/' || v_c.id::text);
    v_mensagem := pg_catalog.replace(privado.aplicar_texto(v_modelo, null, pg_catalog.jsonb_build_object(
      'telefone', coalesce(v_c.telefone_e164, 'sem telefone'),
      'motivo_legivel', coalesce(v_cfg -> 'motivos' ->> v_motivo, v_motivo),
      'detalhe', v_texto,
      'link_conversa', v_link)), ' / ', E'\n');
  end if;

  insert into agente.parada (conversa_id, ponto, motivo, detalhe, avisado)
  values (v_c.id, v_ponto, v_motivo, v_det, v_avisar);

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'motivo', v_motivo,
    'avisar', v_avisar,
    'grupo_jid', case when v_avisar then v_jid end,
    'mensagem', v_mensagem);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.registrar_parada(uuid, text, jsonb) is '[0099] Grava a parada da Isadora em agente.parada (motivo tirado do ponto do motor e do estado da conversa) e devolve o aviso ao grupo da equipe quando agente_aviso_paradas.ativo, sem repetir o mesmo motivo na janela. Pontos ia_fora_do_ar e transferencia só gravam.';
revoke execute on function agente.registrar_parada(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function agente.registrar_parada(uuid, text, jsonb) to n8n_agente;

-- Métricas: paradas por motivo no período (conversas distintas e total de mensagens paradas).
create or replace function api.metricas_paradas_isadora(desde timestamptz, ate timestamptz) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return pg_catalog.jsonb_build_object('ok', true, 'motivos', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'motivo', x.motivo, 'paradas', x.n, 'conversas', x.conversas, 'avisos', x.avisos) order by x.n desc)
    from (select p.motivo, count(*) as n, count(distinct p.conversa_id) as conversas,
                 count(*) filter (where p.avisado) as avisos
          from agente.parada p
          where p.criado_em >= metricas_paradas_isadora.desde and p.criado_em < metricas_paradas_isadora.ate
          group by p.motivo) x), '[]'::jsonb));
end;
$$;
comment on function api.metricas_paradas_isadora(timestamptz, timestamptz) is '[0099] Paradas da Isadora por motivo no período: total, conversas distintas e quantas viraram aviso ao grupo. Comercial, coordenação ou diretoria.';
revoke execute on function api.metricas_paradas_isadora(timestamptz, timestamptz) from public, anon, service_role;
grant execute on function api.metricas_paradas_isadora(timestamptz, timestamptz) to authenticated;
