-- 0165_cadencia_manual_em_teste.sql · Camila 19/12, item 2 (decisão Gabriel: a Isadora fica em teste)
--
-- Problema: com agente_modo = 'teste', a cadência de quem está fora da agente_whitelist é agendada
-- pelo motor do banco (privado.agendar_followup_d1, 0134) e logo cancelada por
-- agente.followups_devidos com 'fora_da_lista_de_teste' (0134). Como a etapa seguinte só nasce depois
-- de uma 'executada', a cadência nunca passa da etapa 1, e nenhum envio manual do comercial conta.
--
-- Correção, por gatilho, sem reescrever agendar_followup_d1 nem followups_devidos e sem enviar nada:
--   1. execução de followup_d1 ou followup_d3_d14 que nasce para conversa fora da lista em modo
--      teste não fica 'agendada' (nenhum envio automático pode pegá-la): vira 'cancelada' com
--      motivo 'aguardando_comercial' e abre uma tarefa do comercial para a etapa;
--   2. a mensagem que o comercial manda nessa conversa (celular ou app: saída 'humano') fecha a
--      etapa: a execução vira 'executada' e a tarefa, concluída. A etapa seguinte nasce no motor
--      como hoje, nos dias da cadência A, B ou H;
--   3. resposta da família fecha a tarefa aberta; o motor recomeça a cadência pelo novo silêncio
--      (0134, como hoje);
--   4. conversa pausada (agente_pausado_ate no futuro, humano_comercial ou transferência aberta:
--      o comercial já está atendendo) não ganha etapa nem tarefa; o motor tenta de novo quando a
--      pausa acabar;
--   5. sem cascata: o motor conta a etapa N+1 a partir da última entrada da família, então num
--      lead antigo ela nasceria logo depois da N. Aqui a N+1 só nasce quando passa, desde a
--      execução da N, o intervalo da cadência entre as duas (dias[N+1] - dias[N]).
-- Lista de teste, modo produção e modo desligado não mudam: o gatilho só age em teste e fora da lista.
-- Nada é enviado aqui. Volta: supabase/voltas/0165_volta.sql
begin;

-- Conversa em modo teste e fora da lista (onde a Isadora não fala).
create or replace function privado.cadencia_manual(conversa_id uuid) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select coalesce(e ->> 'agente_modo' = 'teste' and not (e ->> 'na_whitelist')::boolean, false)
  from (select privado.agente_estado_conversa(cadencia_manual.conversa_id) as e) s;
$$;
comment on function privado.cadencia_manual(uuid) is '[0165] Verdadeiro quando agente_modo = teste e a conversa está fora da agente_whitelist: a cadência vira tarefa do comercial em vez de envio. Sem grant.';
revoke execute on function privado.cadencia_manual(uuid) from public, anon, authenticated, service_role;

-- 1a. A execução nasce fora do alcance de qualquer envio automático.
create or replace function privado.cadencia_manual_antes() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_conversa uuid := (new.payload ->> 'conversa_id')::uuid;
  v_estado   jsonb;
  v_etapa    integer := coalesce((new.payload ->> 'etapa')::integer, 1);
  v_entrada  timestamptz := (new.payload ->> 'ultima_entrada_em')::timestamptz;
  v_dias     numeric[];
  v_anterior timestamptz;
begin
  if new.status <> 'agendada' or v_conversa is null or not privado.cadencia_manual(v_conversa) then
    return new;
  end if;
  v_estado := privado.agente_estado_conversa(v_conversa);

  -- 4. o comercial já está na conversa: nada de etapa nem tarefa agora (return null pula a
  -- linha; o motor, a cada 5 min, tenta de novo e ela nasce quando a pausa acabar)
  if coalesce((v_estado ->> 'pausa')::boolean, false)
     or coalesce((v_estado ->> 'humano_comercial')::boolean, false)
     or coalesce((v_estado ->> 'handoff_aberto')::boolean, false) then
    return null;
  end if;

  -- 5. sem cascata: a etapa N+1 espera, desde a execução da N, o intervalo da cadência
  if v_etapa > 1 and v_entrada is not null then
    select max(e.executada_em) into v_anterior
    from public.automacao_execucao e
    where e.automacao_id in ('followup_d1', 'followup_d3_d14')
      and e.status = 'executada'
      and e.payload ->> 'conversa_id' = v_conversa::text
      and (e.payload ->> 'ultima_entrada_em')::timestamptz = v_entrada
      and coalesce((e.payload ->> 'etapa')::integer, 1) = v_etapa - 1;
    v_dias := privado.agente_cadencia_conversa(new.familia_id, v_entrada);
    if v_anterior is not null and pg_catalog.cardinality(v_dias) >= v_etapa
       and v_anterior + pg_catalog.make_interval(
             secs => (greatest(v_dias[v_etapa] - v_dias[v_etapa - 1], 0) * 86400)::double precision)
           > pg_catalog.now() then
      return null;
    end if;
  end if;

  new.status := 'cancelada';
  new.motivo_aborto := case
    when (v_estado ->> 'nao_contatar')::boolean then 'nao_contatar'
    when (v_estado ->> 'cliente')::boolean then 'cliente'
    when (v_estado ->> 'nao_lead')::boolean then 'nao_e_lead'
    else 'aguardando_comercial' end;
  return new;
end;
$$;
comment on function privado.cadencia_manual_antes() is '[0165] Gatilho BEFORE INSERT de automacao_execucao (followup_d1, followup_d3_d14): em teste e fora da lista, a etapa nasce cancelada com aguardando_comercial (ou nao_contatar, cliente, nao_e_lead), nunca agendada. Conversa pausada (pausa, humano_comercial, transferência aberta) ou etapa N+1 antes do intervalo da cadência contado da execução da N: a linha não nasce (o motor tenta de novo). Sem grant.';
revoke execute on function privado.cadencia_manual_antes() from public, anon, authenticated, service_role;

-- 1b. A tarefa da etapa, para o comercial.
create or replace function privado.cadencia_manual_tarefa() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_conversa uuid := (new.payload ->> 'conversa_id')::uuid;
  v_etapa    integer := coalesce((new.payload ->> 'etapa')::integer, 1);
begin
  insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload, vence_em, origem_automacao_id)
  values ('followup_comercial', new.familia_id, 'comercial', 'normal',
          'Retorno ' || v_etapa || ' da cadência: mandar mensagem para '
            || coalesce(privado.agente_primeiro_nome(v_conversa), 'a família'),
          pg_catalog.jsonb_build_object('acao', 'cadencia_manual', 'execucao_id', new.id,
                                        'conversa_id', v_conversa, 'etapa', v_etapa),
          pg_catalog.now(), new.automacao_id);
  return null;
end;
$$;
comment on function privado.cadencia_manual_tarefa() is '[0165] Gatilho AFTER INSERT de automacao_execucao com motivo aguardando_comercial: abre a tarefa followup_comercial da etapa (payload acao cadencia_manual). Sem grant.';
revoke execute on function privado.cadencia_manual_tarefa() from public, anon, authenticated, service_role;

drop trigger if exists cadencia_manual_antes on public.automacao_execucao;
create trigger cadencia_manual_antes
  before insert on public.automacao_execucao
  for each row
  when (new.automacao_id in ('followup_d1', 'followup_d3_d14'))
  execute function privado.cadencia_manual_antes();

drop trigger if exists cadencia_manual_tarefa on public.automacao_execucao;
create trigger cadencia_manual_tarefa
  after insert on public.automacao_execucao
  for each row
  when (new.automacao_id in ('followup_d1', 'followup_d3_d14') and new.motivo_aborto = 'aguardando_comercial')
  execute function privado.cadencia_manual_tarefa();

-- Busca por conversa nas execuções da cadência e nas tarefas da 0165 (gatilho da mensagem, que
-- roda a cada mensagem do celular do comercial, e o próprio motor da 0134).
create index if not exists automacao_execucao_cadencia_conversa_idx
  on public.automacao_execucao ((payload ->> 'conversa_id'))
  where automacao_id in ('followup_d1', 'followup_d3_d14');
create index if not exists tarefa_cadencia_manual_conversa_idx
  on public.tarefa ((payload ->> 'conversa_id'))
  where payload ->> 'acao' = 'cadencia_manual';

-- 2 e 3. O que passa no WhatsApp atualiza a etapa.
create or replace function privado.cadencia_manual_mensagem() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_execucoes uuid[];
begin
  if new.direcao = 'saida' and new.enviado_por = 'humano' then
    -- o comercial mandou a mensagem: a etapa aconteceu
    with feitas as (
      update public.automacao_execucao e
         set status = 'executada',
             executada_em = pg_catalog.now(),
             motivo_aborto = null,
             payload = e.payload || pg_catalog.jsonb_build_object('por', 'comercial', 'mensagem_id', new.id)
       where e.automacao_id in ('followup_d1', 'followup_d3_d14')
         and e.status = 'cancelada'
         and e.motivo_aborto = 'aguardando_comercial'
         and e.payload ->> 'conversa_id' = new.conversa_id::text
      returning e.id)
    select pg_catalog.array_agg(id) into v_execucoes from feitas;
    if v_execucoes is not null then
      update public.tarefa t
         set status = 'concluida', concluida_em = pg_catalog.now()
       where t.status in ('aberta', 'em_andamento')
         and t.payload ->> 'acao' = 'cadencia_manual'
         and (t.payload ->> 'execucao_id')::uuid = any (v_execucoes);
    end if;
  elsif new.direcao = 'entrada' then
    -- a família respondeu: a etapa perdeu o sentido; o motor recomeça pelo novo silêncio
    update public.automacao_execucao e
       set motivo_aborto = 'familia_respondeu'
     where e.automacao_id in ('followup_d1', 'followup_d3_d14')
       and e.status = 'cancelada'
       and e.motivo_aborto = 'aguardando_comercial'
       and e.payload ->> 'conversa_id' = new.conversa_id::text;
    update public.tarefa t
       set status = 'cancelada'
     where t.status in ('aberta', 'em_andamento')
       and t.payload ->> 'acao' = 'cadencia_manual'
       and t.payload ->> 'conversa_id' = new.conversa_id::text;
  end if;
  return null;
end;
$$;
comment on function privado.cadencia_manual_mensagem() is '[0165] Gatilho AFTER INSERT de mensagem: saída humana fecha a etapa aguardando_comercial da conversa (executada, tarefa concluída); entrada da família cancela a tarefa aberta e marca a etapa familia_respondeu. Nada é enviado. Sem grant.';
revoke execute on function privado.cadencia_manual_mensagem() from public, anon, authenticated, service_role;

drop trigger if exists cadencia_manual_mensagem on public.mensagem;
create trigger cadencia_manual_mensagem
  after insert on public.mensagem
  for each row
  when (new.direcao = 'entrada' or (new.direcao = 'saida' and new.enviado_por = 'humano'))
  execute function privado.cadencia_manual_mensagem();

commit;
