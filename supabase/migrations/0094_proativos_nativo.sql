-- =============================================================================
-- 0094_proativos_nativo.sql · R7, frente de proativos (pedido do dono do
-- repositório em 21/11/2026; PRD v4.9, D-31 a D-34, 11.15 e 19; treinamento v4
-- da Isadora, capítulo 9)
--
-- O motor nativo da Isadora (rota /api/agente/proativos no servidor do app)
-- cuida dos retornos que a família não pediu: follow-up da cadência, lembrete
-- da véspera, falta, devolutiva de consulta, sincronização da agenda e
-- transcrição do Meet. Esta migration prepara o banco para isso:
--
--   1. Parâmetros novos: agente_motor (n8n ou nativo, dono do webhook e dos
--      agendamentos), as rotas dos proativos e da varredura, depoimentos
--      aprovados (lista vazia: a prova social só sai com depoimento aprovado),
--      o teto de toques da cadência, as semanas do retorno de longo prazo, o
--      lote máximo por rodada (agente_proativos_lote_max) e a expiração da
--      reserva (agente_reserva_expira_minutos).
--   2. Cadência A em quatro etapas (D+1, D+3, D+7 e D+14, D-34):
--      privado.agente_cadencia() aceita até quatro dias (e respeita o teto). A
--      etapa é a posição na cadência: a última é sempre o encerramento (D+14),
--      a penúltima de uma cadência de quatro é a disponibilidade (D+7) e a
--      segunda é a prova social (com depoimento aprovado) ou a reunião de 30
--      minutos. Cadência de três dias continua como era.
--      agente_cadencia_dias CONTINUA [1,3,14] nesta migration, de propósito:
--      o D+7 não tem texto de reserva, e uma etapa sem texto aprovado cancela a
--      execução e a cadência daquele silêncio para aí (ninguém chega ao D+14 nem
--      à nutrição de longo prazo). Ligar o D+7 é uma edição de dado, depois de o
--      Leonardo aprovar cadencia_a_d7 e cadencia_a_d7_sem_dpp:
--        update parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';
--      Quem já recebeu os três retornos neste silêncio recebe então o quarto.
--   3. agente.followups_devidos(): corpo da 0028 (9.2) com a escolha do texto
--      por etapa, o texto do v4 quando aprovado (senão o de antes), a cadência
--      E (respondeu, mas nunca recebeu o preço), as mensagens únicas I (DPP que
--      já passou) e J (fora da área) e os campos novos de cada item
--      (etapas_total, chave_texto, prova_social, depoimento, retorno_semanas).
--      A DPP só escolhe o texto de I; o retorno continua nascendo do silêncio
--      da família, como já era (CLAUDE.md, regra das quatro datas).
--      Reserva no máximo agente_proativos_lote_max itens por chamada e devolve
--      como devida a reserva presa há mais de agente_reserva_expira_minutos
--      (privado.liberar_reservas_proativos). O D+14 só promete o retorno na
--      semana de agente_retorno_longo_prazo_semanas quando há DPP e a gestante
--      ainda não chegou a ela (texto com {semanas}); senão vale o texto sem data.
--      I e J sem o texto aprovado esperam (não são canceladas).
--   4. Textos-base do treinamento v4 em mensagem_modelo, em rascunho, sem nome
--      de cliente. Quem aprova é o Leonardo. Nenhum depoimento real mora aqui.
--   5. validador_listas ganha "aguardo seu contato" e "aguardo seu retorno"
--      (palavras_evitadas): o treinamento v4 proíbe fechar sem próximo passo.
--   6. Agendamento: privado.chamar_rota_agente() chama as rotas do app por
--      pg_net, com a URL em parametro e o segredo no Vault, e só quando
--      agente_motor = 'nativo'. Quatro jobs do pg_cron (follow-up e agenda a
--      cada 30 minutos, transcrição a cada 10, varredura a cada 3).
--
--   7. [revisão de segurança] Envio em dobro: agente.marcar_envio_proativo
--      grava o marco de envio (enviando_em) imediatamente antes de cada
--      mensagem proativa. Reserva expirada com esse marco não volta a ser
--      devida: a mensagem pode ter saído sem registro (a função do app morreu
--      entre o envio e o registro), então a execução vira falha e abre tarefa
--      para o comercial conferir a conversa. Nunca reenvia sozinha.
--      O parâmetro dos depoimentos se chama agente_depoimentos_aprovados: o
--      prefixo agente_ é restrito (só a diretoria edita, 0013).
--
-- Sem tabela, coluna nem enum novo. Uma função nova para n8n_agente
-- (agente.marcar_envio_proativo); as outras do schema agente continuam as
-- mesmas (create or replace mantém os grants).
-- SQL escrito, não aplicado: depende de revisão humana.
-- =============================================================================


-- =============================================================================
-- 1. Parâmetros
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('agente_motor', '"n8n"',
   '[v4.9] PRD D-31, 11.15: quem roda a Isadora. n8n (padrão, motor legado) ou nativo (rotas do app: webhook da UAZAPI, Claude pela API da Anthropic, proativos pelo pg_cron). Só um motor é dono do webhook e dos agendamentos: com nativo, privado.chamar_rota_agente chama as rotas do app; com n8n, não chama nada. Trocar é edição de dado, não deploy.'),
  ('agente_rota_proativos', '""',
   '[v4.9] PRD 11.15, 19: endereço completo da rota POST /api/agente/proativos do app, chamada pelo pg_cron. Vazio: nada é chamado. O segredo fica no Vault (agente_rotas_segredo, o mesmo valor de CRON_SECRET no servidor do app), nunca aqui.'),
  ('agente_rota_varredura', '""',
   '[v4.9] PRD 11.15, 19: endereço completo da rota POST /api/agente/varredura do app (conversa cuja última mensagem de entrada ficou sem processamento), chamada pelo pg_cron. Vazio: nada é chamado. Mesmo segredo do Vault.'),
  ('agente_depoimentos_aprovados', '[]',
   '[v4.9] Treinamento v4, 9.3: depoimentos reais e autorizados que o D+3 da cadência A pode citar, só com o primeiro nome se a cliente preferir, uma lista de textos. Lista vazia (o padrão do repositório): sem depoimento aprovado a prova social não sai e o D+3 usa o outro motivo (a reunião de 30 minutos). Entra por configuração, nunca no repositório [confirmar: Kraamzorg, autorização de cada depoimento, C-15].'),
  ('agente_cadencia_max_toques', '4',
   '[v4.9] Treinamento v4, 9.8: no máximo quatro retornos da Isadora na sequência, nunca dois no mesmo dia (o limite de um conteúdo por dia é do privado.pode_enviar_mensagem). A cadência nunca tem mais etapas que isto, mesmo que agente_cadencia_dias tenha mais valores.'),
  ('agente_proativos_lote_max', '20',
   '[v4.9] PRD 11.15, 19: quantos retornos da cadência o banco reserva por rodada (a rota roda dentro de uma função de 300 segundos e chama o Claude uma família de cada vez). O que passar do lote fica para a rodada seguinte, 30 minutos depois. Zero ou vazio: sem limite.'),
  ('agente_reserva_expira_minutos', '20',
   '[v4.9] PRD 11.15, 19: depois de quantos minutos uma execução reservada e nunca fechada (função do app encerrada no meio da rodada, queda) volta a ser devida. Maior que o tempo máximo de uma rodada (5 minutos). Não gasta tentativa. Zero ou vazio: a reserva nunca expira.'),
  ('agente_retorno_longo_prazo_semanas', '26',
   '[v4.9] Treinamento v4, 9.3 e 9.6: depois do D+14 a conversa vai para a nutrição de longo prazo, com retorno marcado para a semana gestacional deste parâmetro (a janela ideal de reserva começa em 26 semanas). Sem DPP, não há data de retorno [confirmar: Leonardo].')
on conflict (chave) do nothing;

-- Treinamento v4, 9.1 regra 1: nunca fechar sem um próximo passo ("aguardo seu contato"). Entra na
-- lista de palavras evitadas que o validador já lê; sem a lista no parametro, não há o que atualizar.
update public.parametro p
   set valor = pg_catalog.jsonb_set(
         p.valor, '{palavras_evitadas}',
         (select pg_catalog.jsonb_agg(distinct t.termo)
            from (select pg_catalog.jsonb_array_elements_text(p.valor -> 'palavras_evitadas') as termo
                  union
                  select 'aguardo seu contato'
                  union
                  select 'aguardo seu retorno') t))
 where p.chave = 'validador_listas'
   and pg_catalog.jsonb_typeof(p.valor -> 'palavras_evitadas') = 'array';


-- Treinamento v4, 9.3 (D+7): a disponibilidade nunca cita número de vagas. A conferência está no
-- código (proativos/conferencias.ts), a lista de termos mora aqui: número por extenso ou palavra de
-- escassez colada em "vaga". Só vale para o texto de disponibilidade (cadencia_a_d7 e cadencia_a_d7_sem_dpp).
update public.parametro p
   set valor = pg_catalog.jsonb_set(p.valor, '{termos_quantidade_vagas}',
         '["um","uma","dois","duas","tres","três","quatro","cinco","seis","sete","oito","nove","dez","poucas","pouca","ultimas","últimas","ultima","última"]'::jsonb)
 where p.chave = 'validador_listas'
   and pg_catalog.jsonb_typeof(p.valor) = 'object';


-- =============================================================================
-- 2. Cadência de até quatro dias (corpo da 0028, 9)
-- =============================================================================

create or replace function privado.agente_cadencia() returns numeric[]
  language plpgsql
  stable
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cad  jsonb := privado.agente_parametro('agente_cadencia_dias');
  v_dias numeric[];
  v_horas numeric;
  v_max  integer := coalesce(privado.agente_parametro_numero('agente_cadencia_max_toques'), 4)::integer;
begin
  if pg_catalog.jsonb_typeof(v_cad) = 'array'
     and pg_catalog.jsonb_array_length(v_cad) >= 1
     and not exists (select 1 from pg_catalog.jsonb_array_elements(v_cad) e where pg_catalog.jsonb_typeof(e) <> 'number') then
    select pg_catalog.array_agg((e #>> '{}')::numeric order by i) into v_dias
    from pg_catalog.jsonb_array_elements(v_cad) with ordinality as x(e, i);
  else
    v_horas := privado.agente_parametro_numero('agente_followup_horas');
    if v_horas > 0 then
      v_dias := array[v_horas / 24.0];
    end if;
  end if;
  if v_dias is null then
    return '{}'::numeric[];
  end if;
  -- no máximo quatro retornos na sequência (treinamento v4, 9.8)
  if v_max >= 1 and pg_catalog.cardinality(v_dias) > v_max then
    v_dias := v_dias[1:v_max];
  end if;
  if v_dias[1] < 1 then
    v_dias[1] := 1;
  end if;
  return v_dias;
end;
$$;
comment on function privado.agente_cadencia() is '[0094, D-34] Dias sem resposta da família até cada retorno da Isadora antes da reunião (parametro.agente_cadencia_dias, até quatro valores, e nunca mais que parametro.agente_cadencia_max_toques; reserva: agente_followup_horas como único retorno). O primeiro nunca é menor que 1 dia. Vazio se nenhum dos dois existe. Sem grant.';
comment on column public.oportunidade.cadencia_etapa is '[0094, D-34] 0 nada; 1 a 4 a posição do último retorno da Isadora na cadência antes da reunião (agente_cadencia_dias). Com a cadência de três dias, 3 é o D+14; com quatro, 3 é o D+7 e 4 é o D+14.';


-- Reserva que ficou presa (função do app encerrada no meio da rodada, queda): volta a ser devida
-- depois de agente_reserva_expira_minutos, sem gastar tentativa. Cobre as execuções que o app
-- reserva (cadência, falta e lembrete); consulta_equipe já tem a própria expiração (0028).
create or replace function privado.liberar_reservas_proativos() returns integer
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_min integer := coalesce(privado.agente_parametro_numero('agente_reserva_expira_minutos'), 0)::integer;
  v_n   integer := 0;
  v_e   public.automacao_execucao;
  v_q   public.consulta_equipe;
begin
  if v_min <= 0 then
    return 0;
  end if;

  -- [revisão de segurança] Reserva expirada cujo envio já tinha começado (enviando_em desta
  -- reserva, gravado por agente.marcar_envio_proativo): a mensagem pode ter saído sem registro.
  -- Não volta a ser devida (reenviaria): vira falha e tarefa do comercial, que confere a conversa.
  for v_e in
    select e.* from public.automacao_execucao e
    where e.status = 'agendada'
      and e.automacao_id in ('followup_d1', 'followup_d3_d14', 'reuniao_falta_remarcar', 'lembrete_sessao')
      and (e.payload ? 'reservada_em') and (e.payload ? 'enviando_em')
      and (e.payload ->> 'reservada_em')::timestamptz < pg_catalog.now() - pg_catalog.make_interval(mins => v_min)
      and (e.payload ->> 'enviando_em')::timestamptz >= (e.payload ->> 'reservada_em')::timestamptz
    for update of e skip locked
  loop
    update public.automacao_execucao e set status = 'falhou', erro = 'envio_sem_registro' where e.id = v_e.id;
    insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload, origem_automacao_id)
    values (case when v_e.automacao_id = 'lembrete_sessao' then 'agendar_sessao' else 'followup_comercial' end::public.tipo_tarefa,
            v_e.familia_id, 'comercial', 'alta', v_e.automacao_id || '_envio_sem_registro',
            pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
              'execucao_id', v_e.id, 'conversa_id', v_e.payload ->> 'conversa_id',
              'sessao_venda_id', v_e.payload ->> 'sessao_venda_id')),
            v_e.automacao_id);
  end loop;

  -- O mesmo para a devolutiva de consulta e a retomada de horário (consulta_equipe): o marco
  -- de envio é reservada_em = infinity (a 0028 nunca serve de novo) e o instante é o
  -- atualizado_em da linha. Uma tarefa por consulta.
  for v_q in
    select q.* from public.consulta_equipe q
    where q.reservada_em = 'infinity'::timestamptz
      and q.devolvida_em is null and q.status in ('aberta', 'respondida')
      and q.atualizado_em < pg_catalog.now() - pg_catalog.make_interval(mins => v_min)
      and not exists (select 1 from public.tarefa t
                      where t.titulo = 'devolutiva_envio_sem_registro' and t.payload ->> 'consulta_id' = q.id::text)
    for update of q skip locked
  loop
    insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
    values ('followup_comercial', v_q.familia_id, 'comercial', 'alta', 'devolutiva_envio_sem_registro',
            pg_catalog.jsonb_build_object('consulta_id', v_q.id, 'conversa_id', v_q.conversa_id));
  end loop;

  update public.automacao_execucao e
     set payload = e.payload - 'reservada_em'
   where e.status = 'agendada'
     and e.automacao_id in ('followup_d1', 'followup_d3_d14', 'reuniao_falta_remarcar', 'lembrete_sessao')
     and (e.payload ? 'reservada_em')
     and (e.payload ->> 'reservada_em')::timestamptz < pg_catalog.now() - pg_catalog.make_interval(mins => v_min);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
comment on function privado.liberar_reservas_proativos() is '[0094] Devolve a devida a execução da cadência, da falta e do lembrete reservada há mais de parametro.agente_reserva_expira_minutos e nunca fechada (a rodada do app foi encerrada no meio). Não gasta tentativa. Exceção: reserva com marco de envio (enviando_em desta reserva; na consulta à equipe, reservada_em = infinity) não volta, porque a mensagem pode ter saído sem registro: a execução vira falhou (envio_sem_registro) e nasce uma tarefa de prioridade alta para o comercial conferir a conversa. Chamada no início de agente.followups_devidos. Sem grant.';
revoke execute on function privado.liberar_reservas_proativos() from public, anon, authenticated, service_role;

-- [revisão de segurança] Marco de envio: o app chama imediatamente antes de mandar a mensagem
-- proativa. Sem o marco gravado (ok falso ou erro), o app não envia.
--   execucao_id: cadência, falta e lembrete (automacao_execucao reservada): payload.enviando_em.
--   consulta_id: devolutiva e retomada de horário (consulta_equipe): reservada_em = infinity;
--                com enviando falso (o envio não saiu) a reserva volta ao normal e a 0028 serve
--                de novo depois da espera dela.
create function agente.marcar_envio_proativo(execucao_id uuid, consulta_id uuid, enviando boolean default true) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_n integer := 0;
begin
  perform privado.agente_contexto();
  if marcar_envio_proativo.execucao_id is not null then
    update public.automacao_execucao e
       set payload = case when coalesce(marcar_envio_proativo.enviando, true)
                          then e.payload || pg_catalog.jsonb_build_object('enviando_em', pg_catalog.clock_timestamp())
                          else e.payload - 'enviando_em' end
     where e.id = marcar_envio_proativo.execucao_id
       and e.status = 'agendada' and (e.payload ? 'reservada_em')
       and e.automacao_id in ('followup_d1', 'followup_d3_d14', 'reuniao_falta_remarcar', 'lembrete_sessao');
    get diagnostics v_n = row_count;
  elsif marcar_envio_proativo.consulta_id is not null then
    update public.consulta_equipe q
       set reservada_em = case when coalesce(marcar_envio_proativo.enviando, true)
                               then 'infinity'::timestamptz else pg_catalog.clock_timestamp() end
     where q.id = marcar_envio_proativo.consulta_id
       and q.devolvida_em is null and q.status in ('aberta', 'respondida') and q.reservada_em is not null;
    get diagnostics v_n = row_count;
  end if;
  return pg_catalog.jsonb_build_object('ok', v_n > 0);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.marcar_envio_proativo(uuid, uuid, boolean) is '[0094, revisão de segurança] Marco de envio de uma mensagem proativa já reservada, gravado imediatamente antes do envio: payload.enviando_em na execução (cadência, falta, lembrete) ou reservada_em = infinity na consulta à equipe (devolutiva, retomada de horário). Com o marco, a reserva que expirar sem registro não é reenviada (privado.liberar_reservas_proativos abre tarefa para o comercial). enviando falso desfaz o marco quando o envio não saiu. Devolve {ok}: falso se o item não está reservado (o app então não envia).';
revoke execute on function agente.marcar_envio_proativo(uuid, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function agente.marcar_envio_proativo(uuid, uuid, boolean) to n8n_agente;


-- =============================================================================
-- 3. agente.followups_devidos (corpo da 0028, 9.2, com as etapas do v4)
-- =============================================================================

create or replace function agente.followups_devidos() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cad       numeric[] := privado.agente_cadencia();
  v_n_ctx     integer := coalesce(privado.agente_parametro_numero('agente_followup_contexto_mensagens'), 0)::integer;
  v_lim       numeric := privado.agente_parametro_numero('agente_followup_similaridade');
  v_rec       public.automacao_execucao;
  v_conv      public.conversa;
  v_estado    jsonb;
  v_pode      jsonb;
  v_cancelar  text;
  v_o         public.oportunidade;
  v_chave     text;
  v_texto     text;
  v_nome      text;
  v_horas_sem integer;
  v_etapa     integer;
  v_dias      numeric;
  v_motivo    text;
  v_nunca     boolean;
  v_reoferecer boolean := false;
  v_itens     jsonb := '[]'::jsonb;
  v_ctx       jsonb;
  v_reservadas integer := 0;
  v_canceladas integer := 0;
  v_abortadas  integer := 0;
  v_aguardando integer := 0;
  v_enviados   jsonb;
  v_hoje       date := privado.agente_hoje();
  v_total      integer;
  v_max        integer := coalesce(privado.agente_parametro_numero('agente_cadencia_max_toques'), 4)::integer;
  v_retorno    integer := privado.agente_parametro_numero('agente_retorno_longo_prazo_semanas')::integer;
  v_lote       integer := coalesce(privado.agente_parametro_numero('agente_proativos_lote_max'), 0)::integer;
  v_sem_ig     integer;
  v_promete    boolean;
  v_dpp        date;
  v_cidade     text;
  v_depos      text[];
  v_depo       text;
  v_unica      text;
  v_legado     text;
  v_vars       jsonb;
  v_meses      text[] := array['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
                               'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
begin
  perform privado.agente_contexto();
  perform privado.liberar_reservas_proativos();
  if pg_catalog.cardinality(v_cad) = 0 then
    return pg_catalog.jsonb_build_object('ok', true, 'itens', '[]'::jsonb, 'aviso', 'parametro_agente_cadencia_dias_ausente',
                                         'validador', pg_catalog.jsonb_build_object('listas', privado.agente_parametro('validador_listas')),
                                         'enviados_hoje', '[]'::jsonb, 'limite_similaridade', v_lim);
  end if;

  for v_rec in
    select e.*
    from public.automacao_execucao e
    where e.automacao_id in ('followup_d1', 'followup_d3_d14')
      and e.status = 'agendada'
      and e.agendada_para <= pg_catalog.clock_timestamp()
      and not (coalesce(e.payload, '{}'::jsonb) ? 'reservada_em')
    order by e.agendada_para
    for update of e skip locked
  loop
    -- lote: o resto fica para a próxima rodada (nada reservado, nada preso)
    exit when v_lote > 0 and v_reservadas >= v_lote;
    v_cancelar := null;
    v_conv := null;
    v_etapa := coalesce((v_rec.payload ->> 'etapa')::integer, 1);
    v_dias := v_cad[least(v_etapa, pg_catalog.cardinality(v_cad))];
    select c.* into v_conv from public.conversa c where c.id = (v_rec.payload ->> 'conversa_id')::uuid;

    if v_conv.id is null then
      v_cancelar := 'conversa_inexistente';
    else
      -- freio primeiro: pode_executar grava abortada_freio com o estado
      if v_rec.familia_id is not null and not privado.pode_executar(v_rec.familia_id, v_rec.automacao_id, v_rec.id) then
        v_abortadas := v_abortadas + 1;
        continue;
      end if;

      v_estado := privado.agente_estado_conversa(v_conv.id);
      v_cancelar := case
        when v_estado ->> 'modo' = 'silencio' then 'numero_equipe'
        when v_estado ->> 'agente_modo' = 'desligado' then 'agente_desligado'
        when v_estado ->> 'agente_modo' = 'teste' and not (v_estado ->> 'na_whitelist')::boolean then 'fora_da_lista_de_teste'
        when (v_estado ->> 'humano_comercial')::boolean then 'humano_comercial'
        when v_estado ->> 'modo' = 'humano_nominal' then 'humano_nominal'
        when (v_estado ->> 'nao_lead')::boolean or v_conv.classificacao <> 'lead' then 'nao_e_lead'
        when (v_estado ->> 'cliente')::boolean then 'cliente'
        -- [v4.3] reunião marcada ou feita: a cadência antes da reunião acabou
        when exists (select 1 from public.sessao_venda s
                     where s.familia_id = privado.familia_vigente(v_rec.familia_id) and s.status in ('agendada', 'realizada'))
          then 'reuniao_agendada_ou_realizada'
        when (v_estado ->> 'handoff_aberto')::boolean then 'transferencia_aberta'
        when (v_estado ->> 'pausa')::boolean then 'pausado'
        when (v_estado ->> 'nao_contatar')::boolean then 'nao_contatar'
        when v_conv.wa_jid is null then 'sem_jid'
        when v_conv.ultima_entrada_em is null
             or v_conv.ultima_entrada_em is distinct from (v_rec.payload ->> 'ultima_entrada_em')::timestamptz
             or v_conv.ultima_entrada_em > pg_catalog.now() - pg_catalog.make_interval(secs => (v_dias * 86400)::double precision)
          then 'familia_respondeu'
        when v_conv.ultima_saida_em is null or v_conv.ultima_saida_em < v_conv.ultima_entrada_em
          then 'sem_resposta_da_kraamzorg'
      end;

      if v_cancelar is null then
        v_pode := privado.pode_enviar_mensagem(v_rec.familia_id, 'conteudo');
        if not coalesce((v_pode ->> 'pode')::boolean, false) then
          if v_pode ->> 'motivo' in ('fora_da_janela', 'janela_nao_configurada', 'conteudo_ja_enviado_hoje') then
            v_aguardando := v_aguardando + 1;
            continue;
          end if;
          v_cancelar := coalesce(v_pode ->> 'motivo', 'pode_enviar_recusou');
        end if;
      end if;

      if v_cancelar is null then
        v_o := privado.agente_oportunidade_aberta(v_rec.familia_id);
        v_nunca := (select pg_catalog.count(*) from public.mensagem m
                    where m.conversa_id = v_conv.id and m.direcao = 'entrada') <= 1;
        v_total := pg_catalog.cardinality(v_cad);
        select f.dpp, f.cidade_informada into v_dpp, v_cidade from public.familia f where f.id = v_rec.familia_id;
        v_vars := '{}'::jsonb;
        v_legado := null;
        v_unica := null;

        -- [0094, D-34] depoimento aprovado (parametro.agente_depoimentos_aprovados, lista vazia no
        -- repositório): um por família, sempre o mesmo, escolhido pelo id da conversa. Sem
        -- nenhum aprovado, o D+3 usa o outro motivo (a reunião de 30 minutos).
        select coalesce(pg_catalog.array_agg(pg_catalog.btrim(x.d) order by x.ord), '{}'::text[]) into v_depos
        from pg_catalog.jsonb_array_elements_text(
               case when pg_catalog.jsonb_typeof(privado.agente_parametro('agente_depoimentos_aprovados')) = 'array'
                    then privado.agente_parametro('agente_depoimentos_aprovados') else '[]'::jsonb end) with ordinality as x(d, ord)
        where pg_catalog.btrim(x.d) <> '';
        if pg_catalog.cardinality(v_depos) > 0 then
          v_depo := v_depos[((pg_catalog.hashtext(v_conv.id::text)::bigint & 2147483647) % pg_catalog.cardinality(v_depos))::integer + 1];
        else
          v_depo := null;
        end if;

        -- [0094, D-34] fora da área e DPP que já passou: mensagem única, sem insistir. A
        -- DPP só escolhe o texto; o retorno continua nascendo do silêncio da família
        -- (PRD 6.10, regra das quatro datas).
        if v_o.estagio_p2 is null and v_o.estagio_p1 = 'fora_de_cobertura' then
          v_unica := 'cadencia_j_fora_area';
        elsif v_dpp is not null and v_dpp < v_hoje then
          v_unica := 'cadencia_i_dpp_passou';
        end if;

        if v_unica is not null then
          if v_etapa > 1 then
            v_cancelar := 'mensagem_unica_ja_enviada';
          else
            v_chave := v_unica;
            v_motivo := case v_unica when 'cadencia_j_fora_area' then 'fora_da_area' else 'dpp_passou' end;
            v_vars := pg_catalog.jsonb_build_object('cidade', coalesce(v_cidade, ''));
          end if;
        elsif v_etapa = 1 then
          if v_o.pdf_enviado_em is not null then
            v_chave := 'cadencia_a_d1';
            v_legado := 'followup_d1_pos_pdf';
            v_motivo := 'esclarecer_apresentacao';
          elsif v_nunca then
            v_chave := 'followup_d1_pos_abertura';
            v_motivo := 'retomar_abertura';
          else
            -- cadência E: respondeu, mas nunca recebeu o preço
            v_chave := 'cadencia_e_toque_1';
            v_legado := 'followup_d1_pos_abertura';
            v_motivo := 'retomar_abertura';
          end if;
        elsif v_etapa = v_total and v_total >= 3 then
          -- a última etapa é sempre o encerramento (D+14): respeita o tempo e combina o retorno
          v_motivo := 'respeitar_o_tempo';
          -- a promessa de voltar na semana do retorno só vale com DPP e antes dessa semana; sem
          -- DPP ou já além dela o banco recusaria a data (registrar_marco), então o texto não promete
          v_sem_ig := case when v_dpp is null then null else (public.ig(v_dpp, v_hoje)).semanas end;
          v_promete := coalesce(v_retorno, 0) > 0 and v_sem_ig is not null and v_sem_ig < v_retorno;
          if v_promete then
            v_chave := 'cadencia_a_d14';
            v_vars := pg_catalog.jsonb_build_object('semanas', v_retorno::text);
          else
            v_chave := 'cadencia_a_d14_sem_data';
          end if;
          v_legado := 'followup_d14';
        elsif v_etapa = v_total - 1 and v_total >= 4 then
          -- D+7: disponibilidade real, sem número de vagas
          v_chave := case when v_dpp is not null then 'cadencia_a_d7' else 'cadencia_a_d7_sem_dpp' end;
          v_motivo := 'disponibilidade';
          if v_dpp is not null then
            v_vars := pg_catalog.jsonb_build_object('mes_dpp', v_meses[pg_catalog.date_part('month', v_dpp)::integer]);
          end if;
        elsif v_nunca then
          v_chave := 'sem_resposta_abertura_2';
          v_motivo := 'retomar_abertura';
        elsif v_o.pdf_enviado_em is null then
          v_chave := 'cadencia_e_d3';
          v_legado := 'followup_d3';
          v_motivo := 'apresentar_planos';
        elsif v_depo is not null then
          v_chave := 'cadencia_a_d3_prova_social';
          v_legado := 'followup_d3';
          v_motivo := 'prova_social';
          v_vars := pg_catalog.jsonb_build_object('depoimento', v_depo);
        else
          v_chave := 'followup_d3';
          v_motivo := 'oferecer_reuniao';
        end if;

        -- opções de horário oferecidas e vencidas sem escolha: nas etapas 1 e 2 o retorno retoma
        -- com opções atualizadas (o fluxo 3 consulta a agenda pelo fluxo 4 e preenche as
        -- variáveis opcao_1 e opcao_2; as etapas seguintes só respeitam o tempo da família)
        v_reoferecer := v_unica is null and v_etapa < 3
          and exists (select 1 from public.sessao_venda_opcao op
                      where op.conversa_id = v_conv.id and op.escolhida_em is null and op.descartada_em is null
                        and op.valida_ate <= pg_catalog.now())
          and not exists (select 1 from public.sessao_venda_opcao op
                          where op.conversa_id = v_conv.id and op.escolhida_em is null and op.descartada_em is null
                            and op.valida_ate > pg_catalog.now());
        if v_reoferecer then
          v_chave := 'opcoes_vencidas';
          v_legado := null;
          v_motivo := 'opcoes_vencidas';
          v_vars := '{}'::jsonb;
        end if;

        -- o texto do v4 vale quando aprovado; sem ele, o texto de antes (enquanto o Leonardo aprova)
        if v_cancelar is null then
          v_texto := privado.agente_texto(v_chave, true);
          if v_texto is null and v_legado is not null then
            v_texto := privado.agente_texto(v_legado, true);
            if v_texto is not null then
              v_chave := v_legado;
              v_vars := '{}'::jsonb;
              if v_motivo = 'prova_social' then
                v_motivo := 'oferecer_reuniao';
              end if;
            end if;
          end if;
          if v_texto is null then
            if v_unica is not null then
              -- I e J: sem o texto aprovado nada sai, mas a execução espera (não é cancelada): quando
              -- o Leonardo aprovar, a família ainda sem resposta recebe a mensagem única
              v_aguardando := v_aguardando + 1;
              continue;
            end if;
            v_cancelar := 'texto_nao_aprovado';
          end if;
        end if;
      end if;
    end if;

    if v_cancelar is not null then
      update public.automacao_execucao e
         set status = 'cancelada', motivo_aborto = v_cancelar
       where e.id = v_rec.id;
      v_canceladas := v_canceladas + 1;
      continue;
    end if;

    -- reserva: a próxima chamada não devolve esta execução de novo
    update public.automacao_execucao e
       set payload = coalesce(e.payload, '{}'::jsonb)
                     || pg_catalog.jsonb_build_object('reservada_em', pg_catalog.now(), 'chave_texto', v_chave)
     where e.id = v_rec.id;
    v_reservadas := v_reservadas + 1;

    v_nome := privado.agente_primeiro_nome(v_conv.id);
    v_horas_sem := pg_catalog.floor(pg_catalog.date_part('epoch', pg_catalog.now() - v_conv.ultima_entrada_em) / 3600)::integer;

    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('de', u.de, 'texto', u.texto) order by u.enviada_em, u.criado_em), '[]'::jsonb)
      into v_ctx
    from (
      select case when m.direcao = 'entrada' then 'familia'
                  when m.enviado_por = 'ia' then 'isadora'
                  when m.enviado_por = 'humano' then 'equipe'
                  else 'sistema' end as de,
             coalesce(nullif(pg_catalog.btrim(m.conteudo), ''), m.transcricao) as texto,
             m.enviada_em, m.criado_em
      from public.mensagem m
      where m.conversa_id = v_conv.id
      order by m.enviada_em desc, m.criado_em desc
      limit v_n_ctx
    ) u;

    v_itens := v_itens || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'execucao_id', v_rec.id,
      'conversa_id', v_conv.id,
      'wa_jid', v_conv.wa_jid,
      'nome', coalesce(v_nome, ''),
      'etapa', v_etapa,
      'etapas_total', v_total,
      'motivo', v_motivo,
      'chave_texto', v_chave,
      'precisa_agenda', v_chave = 'opcoes_vencidas',
      'prova_social', v_chave = 'cadencia_a_d3_prova_social',
      'depoimento', case when v_chave = 'cadencia_a_d3_prova_social' then v_depo end,
      'retorno_semanas', case when v_etapa = v_total and v_total >= 3 and v_chave = 'cadencia_a_d14' then v_retorno end,
      'texto_base', privado.aplicar_texto(v_texto, v_nome, v_vars),
      'tempo_sem_resposta', case when v_horas_sem >= 24
                                 then (v_horas_sem / 24)::text || case when v_horas_sem / 24 = 1 then ' dia' else ' dias' end
                                 else v_horas_sem::text || case when v_horas_sem = 1 then ' hora' else ' horas' end end,
      'data_hora', privado.formatar_data_hora(pg_catalog.now()),
      'ultimas_mensagens', v_ctx));
  end loop;

  -- mensagens proativas que saíram hoje, para a comparação por hash e semelhança
  -- no código (11.11 item 7); nunca vão para o modelo
  select coalesce(pg_catalog.jsonb_agg(m.conteudo), '[]'::jsonb) into v_enviados
  from public.automacao_execucao e
  join public.mensagem m on m.id = (e.payload ->> 'mensagem_id')::uuid
  where e.automacao_id in ('followup_d1', 'followup_d3_d14', 'reuniao_falta_remarcar', 'lembrete_sessao')
    and e.status = 'executada'
    and (e.executada_em at time zone 'America/Sao_Paulo')::date = privado.agente_hoje();

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'itens', v_itens,
    'validador', pg_catalog.jsonb_build_object('listas', privado.agente_parametro('validador_listas')),
    'enviados_hoje', v_enviados,
    'limite_similaridade', v_lim,
    'max_toques', v_max,
    'reservadas', v_reservadas,
    'canceladas', v_canceladas,
    'abortadas_freio', v_abortadas,
    'aguardando', v_aguardando);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.followups_devidos() is 'Apêndice A [0094, D-34] e PRD 19.4 nó 37: lista reservada dos retornos devidos da cadência de até quatro etapas (D+1, D+3, D+7 e D+14; followup_d1 e followup_d3_d14 agendados pelo motor), com freio, nao_contatar, pausa, transferência aberta, modo (nunca humano_comercial), reunião agendada ou realizada, lista de teste, conversa iniciada pela família, janela, uma mensagem de conteúdo por dia e os dias da etapa sem resposta. O texto é escolhido pela posição na cadência: a última etapa é o encerramento, a penúltima de uma cadência de quatro é a disponibilidade, a segunda é a prova social (só com depoimento aprovado em parametro.agente_depoimentos_aprovados, um por família) ou a reunião de 30 minutos; quem respondeu mas nunca recebeu o preço segue a cadência E; DPP que já passou (I) e fora da área (J) recebem uma mensagem única (sem o texto aprovado esperam, nada sai). Reserva no máximo parametro.agente_proativos_lote_max itens por chamada e libera antes a reserva presa há mais de parametro.agente_reserva_expira_minutos. O encerramento só promete o retorno às semanas do parâmetro com DPP e antes dessa semana; senão usa o texto sem data. O texto do v4 vale quando aprovado; senão o de antes. Nas etapas 1 e 2, com opções de horário vencidas sem escolha, o motivo é opcoes_vencidas e precisa_agenda vem verdadeiro. Devolve {ok, itens: [{execucao_id, conversa_id, wa_jid, nome, etapa, etapas_total, motivo, chave_texto, precisa_agenda, prova_social, depoimento, retorno_semanas, texto_base, tempo_sem_resposta, data_hora, ultimas_mensagens}], validador, enviados_hoje, limite_similaridade, max_toques}.';


-- =============================================================================
-- 4. Textos-base do treinamento v4 (capítulo 9), em rascunho
--
-- Sem nome de cliente, sem frase de conversa real e sem depoimento: a prova
-- social entra pela variável {depoimento}, que o banco preenche com um item de
-- parametro.agente_depoimentos_aprovados. Nada daqui sai antes de o Leonardo aprovar
-- (agente.followups_devidos só devolve texto aprovado). Texto de rascunho já
-- existente não é tocado (on conflict do nothing).
-- =============================================================================

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  -- A. Pós-preço
  ('cadencia_a_d1', 'whatsapp', 'familia',
   'Oi, {nome}! Conseguiu dar uma olhada nos planos? Se ficou alguma dúvida, posso te explicar por aqui ou já reservo um horário com a Edilaine para você.',
   array['nome'], 'rascunho'),
  ('cadencia_a_d3_prova_social', 'whatsapp', 'familia',
   '{nome}, compartilho o que uma mãe atendida nos escreveu: "{depoimento}" Se quiser, a Edilaine explica na reunião como são os primeiros dias com a enfermeira.',
   array['nome', 'depoimento'], 'rascunho'),
  ('cadencia_a_d7', 'whatsapp', 'familia',
   'Oi, {nome}! Passando porque a agenda de {mes_dpp} está andando. Quer que eu veja com a Edilaine a disponibilidade para a sua data enquanto vocês decidem?',
   array['nome', 'mes_dpp'], 'rascunho'),
  ('cadencia_a_d7_sem_dpp', 'whatsapp', 'familia',
   'Oi, {nome}! A agenda da Edilaine está andando. Quer que eu veja com ela a disponibilidade para a sua data enquanto vocês decidem?',
   array['nome'], 'rascunho'),
  ('cadencia_a_d14', 'whatsapp', 'familia',
   '{nome}, não quero ficar te enchendo de mensagens 🤍 Posso te chamar de novo quando você estiver com {semanas} semanas, para ver se faz sentido? Se preferir decidir antes, é só me responder aqui.',
   array['nome', 'semanas'], 'rascunho'),
  ('cadencia_a_d14_sem_data', 'whatsapp', 'familia',
   '{nome}, não quero ficar te enchendo de mensagens 🤍 Se fizer sentido mais para frente, é só me chamar aqui que eu te ajudo.',
   array['nome'], 'rascunho'),

  -- B. Decisão do casal (a Isadora escreve na hora, na conversa; o gatilho depende de um marco que ainda não existe)
  ('cadencia_b_na_hora', 'whatsapp', 'familia',
   'Faz todo sentido decidirem juntos! Que tal a Edilaine explicar para os dois ao mesmo tempo? É online e evita que você tenha que repassar tudo. Funciona {opcao_1} ou {opcao_2}?',
   array['opcao_1', 'opcao_2'], 'rascunho'),
  ('cadencia_b_d1', 'whatsapp', 'familia',
   '{nome}, posso te mandar um resumo curto para você compartilhar com {parceiro}? O que a enfermeira faz em casa e quantos dias. Assim fica fácil conversarem.',
   array['nome', 'parceiro'], 'rascunho'),
  ('cadencia_b_d3', 'whatsapp', 'familia',
   'Oi, {nome}! Conseguiram conversar? Se ficou alguma dúvida dele, respondo por aqui mesmo ou combinamos a conversa com a Edilaine.',
   array['nome'], 'rascunho'),
  ('cadencia_b_d7', 'whatsapp', 'familia',
   '{nome}, para vocês decidirem com tranquilidade: posso verificar com a Edilaine a disponibilidade para a sua DPP?',
   array['nome'], 'rascunho'),

  -- E. Parou antes do preço (respondeu, mas nunca recebeu valores)
  ('cadencia_e_toque_1', 'whatsapp', 'familia',
   'Oi, {nome}! Ficou faltando eu te explicar como funciona. Para eu te mandar a opção certa: o bebê nasce em qual mês, e vocês estão em qual cidade e bairro?',
   array['nome'], 'rascunho'),
  ('cadencia_e_d3', 'whatsapp', 'familia',
   '{nome}, resumindo em uma frase: uma enfermeira obstétrica ou neonatal vai até a sua casa nos primeiros dias depois da alta e cuida da amamentação, do bebê e da sua recuperação. Quer receber os planos?',
   array['nome'], 'rascunho'),

  -- G. Reserva antecipada (DPP distante; o retorno às 26 semanas é uma tarefa de retorno combinado)
  ('cadencia_g_toque_1', 'whatsapp', 'familia',
   'Oi, {nome}! Como a sua DPP é em {mes_dpp}, já dá para garantir a data com antecedência e ficar tranquila. Quer que eu te explique como funciona a reserva?',
   array['nome', 'mes_dpp'], 'rascunho'),
  ('cadencia_g_26_semanas', 'whatsapp', 'familia',
   '{nome}, você está chegando às 26 semanas, quando começa a janela ideal para fechar o planejamento do pós-parto. A Edilaine tem {opcao_1} para uma conversa com vocês. Fica bom?',
   array['nome', 'opcao_1'], 'rascunho'),

  -- H. Presente (quem pergunta não é a gestante)
  ('cadencia_h_abertura', 'whatsapp', 'familia',
   'Que presente lindo, {nome}! Temos tido muita procura de avós e outras pessoas queridas. Para eu ver a disponibilidade, me conta a DPP e a cidade da {gestante}?',
   array['nome', 'gestante'], 'rascunho'),
  ('cadencia_h_followup', 'whatsapp', 'familia',
   'Oi, {nome}! Conseguiu ver a data da {gestante}? Se preferir, falo direto com ela para combinar os detalhes, sem estragar a surpresa.',
   array['nome', 'gestante'], 'rascunho'),

  -- I e J. Mensagem única (sem insistir)
  ('cadencia_i_dpp_passou', 'whatsapp', 'familia',
   'Oi, {nome}! Imagino que o bebê já chegou. Parabéns! Espero que esteja tudo bem com vocês. Se você conhecer alguém grávida que vai precisar de apoio nos primeiros dias, vamos adorar ajudar.',
   array['nome'], 'rascunho'),
  ('cadencia_j_fora_area', 'whatsapp', 'familia',
   '{nome}, hoje atendemos São Paulo, Londrina e regiões metropolitanas, então ainda não chegamos em {cidade}. Posso te avisar quando abrirmos por aí? E se você conhecer alguém em SP ou Londrina, vamos adorar ajudar.',
   array['nome', 'cidade'], 'rascunho')
on conflict (chave) do nothing;

-- O catálogo da automação (documentação do que cada ID envia)
update public.automacao a
   set gatilho = pg_catalog.jsonb_set(a.gatilho, '{etapas}', '[2,3,4]'::jsonb),
       acoes = '[{"tipo":"mensagem_agente","chaves":["cadencia_a_d3_prova_social","followup_d3","cadencia_e_d3","sem_resposta_abertura_2","cadencia_a_d7","cadencia_a_d7_sem_dpp","cadencia_a_d14","cadencia_a_d14_sem_data","followup_d14"]}]'::jsonb,
       nome = '[v4.9] Segundo ao quarto retorno da Isadora, 3, 7 e 14 dias',
       descricao = 'PRD 10.1, D-21 e D-34: uma mensagem da Isadora por etapa, com motivo novo (prova social ou a reunião de 30 minutos, a disponibilidade, o encerramento com retorno de longo prazo). No máximo quatro retornos, nunca dois no mesmo dia. Depois da reunião realizada a cadência é do Leonardo.'
 where a.id = 'followup_d3_d14';

update public.automacao a
   set acoes = '[{"tipo":"mensagem_agente","chaves":["cadencia_a_d1","followup_d1_pos_pdf","cadencia_e_toque_1","followup_d1_pos_abertura","cadencia_i_dpp_passou","cadencia_j_fora_area"]}]'::jsonb
 where a.id = 'followup_d1';


-- =============================================================================
-- 5. Chamada das rotas do app pelo banco (agente_motor = 'nativo')
--
-- Mesmo padrão de privado.whatsapp_interno_enviar (0073): a URL vem de
-- parametro, o segredo do Vault, e qualquer falta devolve nulo sem levantar
-- erro (um agendamento do pg_cron nunca pode quebrar por configuração). O
-- segredo é o mesmo valor de CRON_SECRET no servidor do app: guardar uma vez
-- com select vault.create_secret('<valor>', 'agente_rotas_segredo', '...').
-- =============================================================================

create or replace function privado.chamar_rota_agente(rota text, corpo jsonb default '{}'::jsonb)
  returns bigint
  language plpgsql
  volatile
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_motor   text;
  v_url     text;
  v_segredo text;
  v_id      bigint;
begin
  if chamar_rota_agente.rota is null or chamar_rota_agente.rota not in ('proativos', 'varredura') then
    return null;
  end if;
  begin
    select p.valor #>> '{}' into v_motor from public.parametro p where p.chave = 'agente_motor';
    if v_motor is distinct from 'nativo' then
      return null;
    end if;
    select nullif(pg_catalog.btrim(p.valor #>> '{}'), '') into v_url
    from public.parametro p where p.chave = 'agente_rota_' || chamar_rota_agente.rota;
    if v_url is null then
      return null;
    end if;
    select s.decrypted_secret into v_segredo
    from vault.decrypted_secrets s where s.name = 'agente_rotas_segredo';
    if v_segredo is null or v_segredo = '' then
      return null;
    end if;

    select net.http_post(
             url     := v_url,
             body    := coalesce(chamar_rota_agente.corpo, '{}'::jsonb),
             headers := pg_catalog.jsonb_build_object(
                          'Content-Type', 'application/json',
                          'Authorization', 'Bearer ' || v_segredo)
           )
      into v_id;
  exception
    when others then
      return null;
  end;
  return v_id;
end;
$$;
comment on function privado.chamar_rota_agente(text, jsonb) is '[0094, D-31] Chama uma rota do motor nativo da Isadora (proativos ou varredura) por pg_net, com a URL de parametro.agente_rota_<rota> e o segredo do Vault (agente_rotas_segredo) no cabeçalho Authorization. Só com parametro.agente_motor = nativo; URL ou segredo vazio, rota desconhecida ou qualquer falha: devolve nulo e não levanta erro. Devolve o id da chamada do pg_net. Sem grant: só o pg_cron (postgres) chama.';
revoke execute on function privado.chamar_rota_agente(text, jsonb) from public, anon, authenticated, service_role;

-- Intervalos do PRD 19: follow-up e agenda a cada 30 minutos (a agenda defasada 15, para não pesar junto),
-- transcrição a cada 10 (a função do banco ainda espaça as procuras pelo intervalo do parâmetro) e varredura a
-- cada 3. cron.schedule com nome atualiza o job se ele já existir.
select cron.schedule('agente_proativos_followup', '*/30 * * * *',
                     $$select privado.chamar_rota_agente('proativos', '{"tarefa":"followup"}'::jsonb)$$);
select cron.schedule('agente_proativos_agenda', '15,45 * * * *',
                     $$select privado.chamar_rota_agente('proativos', '{"tarefa":"agenda"}'::jsonb)$$);
select cron.schedule('agente_proativos_transcricao', '*/10 * * * *',
                     $$select privado.chamar_rota_agente('proativos', '{"tarefa":"transcricao"}'::jsonb)$$);
select cron.schedule('agente_varredura', '*/3 * * * *',
                     $$select privado.chamar_rota_agente('varredura', '{}'::jsonb)$$);
