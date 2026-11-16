-- =============================================================================
-- 0053_auditoria_criticos.sql · auditoria de 14/10 revalidada
-- (docs/aceite/auditoria-revalidada.md)
--
-- 1. A-01/A-04: a pausa da Isadora não vence enquanto a transferência estiver
--    aberta ou assumida. Antes, passadas as 48 horas, ela voltava a responder
--    numa conversa com relato de saúde ou reclamação ainda sem desfecho. A pausa
--    só sai quando a equipe resolve a transferência e o prazo já passou, ou pelo
--    botão "Devolver à Isadora" (privado.retomar_agente). PRD 11.7 atualizado
--    no mesmo branch.
-- 2. O-01: a ocupação passa a ser famílias da semana ÷ limite de famílias da
--    região (antes, dias de atendimento ÷ limite × 7), numa fonte só:
--    privado.capacidade_semanal, lida pela tela Capacidade, pelo Início e agora
--    também pelo Radar (api.radar_nascimentos lia a view ocupacao_projetada,
--    com outra conta). A chance de sobrevenda continua separada
--    (prob_excesso_pct). A view ocupacao_projetada fica como está para a
--    disponibilidade do agente e o copiloto.
-- 3. S-09/O-02/O-08 e alerta de 34 semanas: o que faltava nos jobs.
--    privado.escalonar_pendencias(), de hora em hora: alerta clínico imediato
--    aberto sem acionamento registrado depois de
--    parametro.alerta_clinico_escalonar_minutos sobe para coordenação e
--    diretoria com prioridade máxima (uma vez por alerta); evolução com erro de
--    envio avisa a coordenação (uma vez por falha).
--    privado.resumo_coordenacao(), todo dia às 7h15: um aviso só para a
--    coordenação com as prioridades do dia (alertas abertos, famílias com 34
--    semanas ou mais sem pré-natal ou titular, transferências e ocorrências
--    com prazo vencido, evoluções com erro de envio) e o link do Início.
--    Interno: nada vai à família, sem nome de família no título nem no corpo.
-- 4. O-05/K-01: privado.gerar_visitas saía cedo quando as visitas já existiam
--    e deixava o acompanhamento em "aguardando" para sempre. Agora ativa o
--    acompanhamento também nesse caso.
-- 5. Botão de ligar para a coordenação clínica a partir do alerta: parâmetro
--    coordenacao_clinica_telefone (vazio até a Kraamzorg informar) e
--    api.coordenacao_clinica_telefone(), no molde do telefone da supervisão.
-- 6. S-09: a etapa ficha_pendente do recálculo diário, que ficava vazia, passa
--    a existir (privado.recalculo_ficha_pendente), com os prazos da automação
--    ficha_pendente, ainda desligada no seed.
-- =============================================================================

-- --- 1. Pausa presa à transferência aberta (A-01) ------------------------------
create or replace function privado.agente_estado_conversa(conversa_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c           public.conversa;
  v_tel         text;
  v_equipe      boolean := false;
  v_plantao     boolean := false;
  v_whitelist   boolean := false;
  v_agente_modo text;
  v_familia     uuid;
  v_estado      public.estado_sensivel;
  v_nao_contatar boolean := false;
  v_cliente     boolean := false;
  v_contratou   boolean := false;
  v_atendimento boolean := false;
  v_nao_lead    boolean;
  v_pausa       boolean;
  v_modo        text;
  v_motivo      text;
  v_handoff     boolean;
begin
  select c.* into v_c from public.conversa c where c.id = agente_estado_conversa.conversa_id;
  if not found then
    return null;
  end if;

  v_tel := privado.telefone_normalizado(v_c.telefone_e164);
  if v_tel is not null then
    v_equipe := exists (select 1 from public.perfil p
                        where p.ativo and privado.telefone_normalizado(p.telefone_e164) = v_tel)
             or exists (select 1 from public.profissional pr
                        where pr.ativa and privado.telefone_normalizado(pr.telefone_e164) = v_tel);
    v_plantao := exists (select 1 from privado.agente_lista_telefones('plantao_telefones') t(n) where t.n = v_tel);
    v_whitelist := exists (select 1 from privado.agente_lista_telefones('agente_whitelist') t(n) where t.n = v_tel);
  end if;

  v_agente_modo := privado.agente_parametro('agente_modo') #>> '{}';
  if v_agente_modo is null or v_agente_modo not in ('desligado', 'teste', 'producao') then
    v_agente_modo := 'desligado';
  end if;

  if v_c.familia_id is not null then
    v_familia := privado.familia_vigente(v_c.familia_id);
    select greatest(f.estado_sensivel, fv.estado_sensivel), f.nao_contatar or fv.nao_contatar
      into v_estado, v_nao_contatar
    from public.familia f
    join public.familia fv on fv.id = v_familia
    where f.id = v_c.familia_id;

    v_atendimento := exists (
      select 1 from public.acompanhamento a
      where a.familia_id in (v_c.familia_id, v_familia));
    v_cliente := v_atendimento
      or exists (
        select 1 from public.oportunidade o
        where o.familia_id in (v_c.familia_id, v_familia)
          and o.estagio_p2 in ('assinado', 'cobranca_gerada', 'pagamento_confirmado', 'nota_fiscal_emitida',
                               'consulta_prenatal_agendada', 'consulta_realizada', 'enfermeira_designada',
                               'aguardando_nascimento', 'bebe_nasceu', 'aguardando_alta', 'atendimento_liberado',
                               'intercorrencia', 'distrato'));
  end if;
  v_cliente := v_cliente or v_c.classificacao = 'cliente';
  v_contratou := v_cliente;
  v_cliente := v_cliente or v_estado = 'atencao';

  v_nao_lead := v_c.classificacao in ('candidata', 'fornecedor', 'consultorio', 'parceiro_medico', 'outro');
  v_handoff := exists (select 1 from public.handoff h
                       where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido'));
  -- [0053] A pausa não vence enquanto a transferência estiver aberta ou
  -- assumida (A-01): só sai quando a equipe resolve ou devolve à Isadora
  -- (privado.retomar_agente limpa agente_pausado_ate).
  v_pausa := v_c.agente_pausado_ate is not null
             and (v_c.agente_pausado_ate > pg_catalog.now() or v_handoff);

  if v_equipe or v_plantao then
    v_modo := 'silencio';
    v_motivo := case when v_equipe then 'numero_equipe' else 'numero_plantao' end;
  elsif v_agente_modo = 'desligado' then
    v_modo := 'desligado';
    v_motivo := 'agente_desligado';
  elsif v_agente_modo = 'teste' and not v_whitelist then
    v_modo := 'teste';
    v_motivo := 'fora_da_lista_de_teste';
  elsif v_estado in ('bloqueio_total', 'encerrado_sensivel') then
    v_modo := 'humano_nominal';
    v_motivo := 'freio_' || v_estado::text;
  elsif v_c.agente_encerrado_em is not null then
    v_modo := 'humano_comercial';
    v_motivo := v_c.agente_encerrado_motivo;
  elsif v_nao_lead then
    v_modo := 'nao_lead';
    v_motivo := v_c.classificacao::text;
  elsif v_pausa then
    v_modo := 'pausado';
    v_motivo := v_c.agente_pausa_motivo;
  elsif v_cliente then
    v_modo := 'cliente';
    v_motivo := case when v_estado = 'atencao' then 'freio_atencao' else 'cliente' end;
  else
    v_modo := 'vendas';
    v_motivo := null;
  end if;

  return pg_catalog.jsonb_build_object(
    'conversa_id', v_c.id,
    'familia_id', v_familia,
    'familia_conversa_id', v_c.familia_id,
    'pessoa_id', v_c.pessoa_id,
    'modo', v_modo,
    'motivo', v_motivo,
    'agente_modo', v_agente_modo,
    'na_whitelist', v_whitelist,
    'numero_equipe', v_equipe,
    'numero_plantao', v_plantao,
    'pausa', v_pausa,
    'pausado_ate', v_c.agente_pausado_ate,
    'agente_pausa_motivo', v_c.agente_pausa_motivo,
    'humano_comercial', v_c.agente_encerrado_em is not null,
    'agente_encerrado_em', v_c.agente_encerrado_em,
    'agente_encerrado_motivo', v_c.agente_encerrado_motivo,
    'estado_sensivel', v_estado,
    'nao_contatar', coalesce(v_nao_contatar, false),
    'cliente', v_cliente,
    'contratou', v_contratou,
    'atendimento', v_atendimento,
    'nao_lead', v_nao_lead,
    'classificacao', v_c.classificacao,
    'iniciada_por', v_c.iniciada_por,
    'handoff_aberto', v_handoff,
    'telefone_e164', v_c.telefone_e164
  );
end;
$$;
comment on function privado.agente_estado_conversa(uuid) is 'Estado da conversa para o agente (PRD 11.7): modo na precedência silêncio, desligado, teste fora da lista, humano_nominal, humano_comercial, nao_lead, pausado, cliente, vendas; mais família vigente, freio, pausa, lista de teste e transferência aberta. [0053] Pausa com transferência aberta ou assumida não vence por prazo. Nulo se a conversa não existe. Sem grant.';

create or replace function privado.retomar_agente(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c public.conversa;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);

  select c.* into v_c from public.conversa c where c.id = retomar_agente.conversa_id for update;
  if not found then
    raise exception 'retomar_agente: conversa % não existe', retomar_agente.conversa_id using errcode = 'P0002';
  end if;
  -- [0053] pausa vencida com transferência aberta continua pausa (A-01).
  if v_c.agente_encerrado_em is null
     and (v_c.agente_pausado_ate is null
          or (v_c.agente_pausado_ate <= pg_catalog.now()
              and not exists (select 1 from public.handoff h
                              where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido')))) then
    raise exception 'retomar_agente: a conversa já está com a Isadora (nem humano_comercial nem pausada)' using errcode = '22023';
  end if;

  update public.conversa c
     set agente_pausado_ate = null,
         agente_pausa_motivo = null,
         agente_encerrado_em = null,
         agente_encerrado_motivo = null
   where c.id = v_c.id;

  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (auth.uid(), 'agente_retomado', 'conversa', v_c.id::text,
          pg_catalog.jsonb_build_object('agente_encerrado_em', v_c.agente_encerrado_em,
                                        'agente_encerrado_motivo', v_c.agente_encerrado_motivo,
                                        'agente_pausado_ate', v_c.agente_pausado_ate),
          pg_catalog.jsonb_build_object('agente_encerrado_em', null, 'agente_pausado_ate', null),
          privado.origem_atual(), privado.ip_requisicao());

  if v_c.familia_id is not null then
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
    values (privado.familia_vigente(v_c.familia_id), 'agente_retomado', 'agente_retomado',
            pg_catalog.jsonb_build_object('conversa_id', v_c.id, 'estava_em', case when v_c.agente_encerrado_em is not null
                                                                               then 'humano_comercial' else 'pausado' end),
            false, auth.uid());
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'conversa_id', v_c.id,
                                       'estava_em', case when v_c.agente_encerrado_em is not null then 'humano_comercial' else 'pausado' end);
end;
$$;
comment on function privado.retomar_agente(uuid) is 'Botão "Devolver à Isadora" (P22 item 4, PRD 11.7 [v4.2], D-17): comercial, coordenação ou diretoria (privado.autorizar). Limpa agente_pausado_ate, agente_encerrado_em e agente_encerrado_motivo, grava log_auditoria (agente_retomado) e evento na ficha. Única saída de humano_comercial. Sem grant: o app chega por api.retomar_agente.';


-- --- 2. Capacidade com um número só (O-01) -------------------------------------
create or replace function privado.capacidade_semanal(p_de date, p_ate date, p_regiao uuid default null)
  returns table (
    regiao_id          uuid,
    regiao             text,
    semana             date,
    limite_familias    integer,
    familias_esperadas numeric,
    familias_p90       integer,
    dias_atendimento   numeric,
    capacidade_dias    integer,
    ocupacao_pct       numeric,
    prob_excesso_pct   numeric,
    profissionais_ativas integer,
    capacidade_equipe  integer,
    cobertura          text,
    nivel              text
  )
  language plpgsql
  stable
  set search_path = ''
  set jit = off
  as $$
declare
  v_alerta   numeric := privado.parametro_numero('capacidade_alerta_pct');
  v_sobre    numeric := privado.parametro_numero('sobrevenda_prob_pct');
  v_visitas  numeric := privado.parametro_numero('agenda_visitas_por_dia');
  v_reserva  numeric := privado.parametro_numero('backup_reserva_profissionais');
  r          record;
  v_pmf      numeric[];
  v_acum     numeric;
  v_exc      numeric;
  v_p90      integer;
  v_cap      integer;
  v_cob      text;
  v_ocup     numeric;
  k          integer;
begin
  for r in
    with semanas as (
      select pg_catalog.generate_series(pg_catalog.date_trunc('week', capacidade_semanal.p_de)::date,
                                        pg_catalog.date_trunc('week', capacidade_semanal.p_ate)::date,
                                        interval '7 days')::date as s
    ),
    regioes as (
      select rg.* from public.regiao rg
      where rg.ativa and rg.limite_familias_semana > 0
        and (capacidade_semanal.p_regiao is null or rg.id = capacidade_semanal.p_regiao)
    ),
    por_cenario as (
      -- semanas tocadas por cada início possível, com os dias que caem em cada uma
      select cn.familia_id, cn.regiao_id, cn.inicio, cn.peso,
             pg_catalog.date_trunc('week', (cn.inicio + d.n))::date as semana,
             count(*) as dias_na_semana
      from privado.capacidade_cenarios() cn
      cross join lateral pg_catalog.generate_series(0, cn.dias - 1) as d(n)
      group by cn.familia_id, cn.regiao_id, cn.inicio, cn.peso, pg_catalog.date_trunc('week', (cn.inicio + d.n))::date
    ),
    por_familia as (
      select pc.familia_id, pc.regiao_id, pc.semana,
             least(sum(pc.peso), 1::numeric) as p,
             sum(pc.peso * pc.dias_na_semana) as dias_esp
      from por_cenario pc
      group by pc.familia_id, pc.regiao_id, pc.semana
    ),
    agg as (
      select pf.regiao_id, pf.semana,
             pg_catalog.array_agg(pf.p order by pf.familia_id) as ps,
             sum(pf.p) as fam, sum(pf.dias_esp) as dias
      from por_familia pf
      group by pf.regiao_id, pf.semana
    ),
    equipe as (
      select rg.id as regiao_id, s.s as semana,
             count(pr.id)::integer as n,
             coalesce(sum(7 - (
               select count(*) from pg_catalog.generate_series(0, 6) as gs(dia_n)
               where exists (select 1 from public.bloqueio_agenda b
                             where b.profissional_id = pr.id and (s.s + gs.dia_n) between b.inicio and b.fim)
             )), 0)::integer as dias_livres
      from regioes rg
      cross join semanas s
      join public.profissional pr on pr.ativa and rg.id = any (pr.regioes)
      group by rg.id, s.s
    )
    select rg.id as rid, rg.nome as rnome, s.s as sem, rg.limite_familias_semana as lim,
           coalesce(a.ps, '{}'::numeric[]) as ps, coalesce(a.fam, 0) as fam, coalesce(a.dias, 0) as dias,
           coalesce(e.n, 0) as nprof, coalesce(e.dias_livres, 0) as livres
    from regioes rg
    cross join semanas s
    left join agg a on a.regiao_id = rg.id and a.semana = s.s
    left join equipe e on e.regiao_id = rg.id and e.semana = s.s
    order by rg.nome, s.s
  loop
    v_pmf := privado.poisson_binomial(r.ps);
    v_exc := 0;
    v_acum := 0;
    v_p90 := null;
    for k in 0 .. pg_catalog.array_length(v_pmf, 1) - 1 loop
      v_acum := v_acum + v_pmf[k + 1];
      if v_p90 is null and v_acum >= 0.9 - 0.000000001 then
        v_p90 := k;
      end if;
      if k > r.lim then
        v_exc := v_exc + v_pmf[k + 1];
      end if;
    end loop;
    v_p90 := coalesce(v_p90, pg_catalog.array_length(v_pmf, 1) - 1);
    v_cap := floor(r.livres * v_visitas / 7)::integer;
    v_cob := case
               when v_cap < v_p90 then 'insuficiente'
               when v_cap < v_p90 + v_reserva * v_visitas then 'sem_reserva'
               else 'ok'
             end;
    -- [0053] O-01: ocupação é famílias da semana ÷ limite de famílias, o mesmo
    -- número em Início, Radar e Capacidade. A chance de sobrevenda segue à
    -- parte em prob_excesso_pct.
    v_ocup := pg_catalog.round(100 * r.fam / r.lim, 1);

    regiao_id := r.rid;
    regiao := r.rnome;
    semana := r.sem;
    limite_familias := r.lim;
    familias_esperadas := pg_catalog.round(r.fam, 2);
    familias_p90 := v_p90;
    dias_atendimento := pg_catalog.round(r.dias, 2);
    capacidade_dias := r.lim * 7;
    ocupacao_pct := v_ocup;
    prob_excesso_pct := pg_catalog.round(100 * v_exc, 1);
    profissionais_ativas := r.nprof;
    capacidade_equipe := v_cap;
    cobertura := v_cob;
    nivel := case
               when 100 * v_exc >= v_sobre then 'sobrevenda'
               when v_ocup >= v_alerta or v_cob <> 'ok' then 'atencao'
               else 'folga'
             end;
    return next;
  end loop;
end;
$$;
comment on function privado.capacidade_semanal(date, date, uuid) is '[P45] Capacidade por região ativa e semana (segunda-feira) entre duas datas. familias_esperadas: soma das probabilidades de cada família estar em atendimento na semana; familias_p90: o menor número de famílias simultâneas que cobre 90% dos casos (soma exata de Bernoullis); ocupacao_pct: famílias esperadas na semana sobre o limite de famílias ([0053] O-01, fonte única de Início, Radar e Capacidade); prob_excesso_pct: chance de passar o limite de famílias; capacidade_equipe: famílias que a equipe livre na semana atende (dias livres × visitas por dia / 7); cobertura: ok, sem_reserva (falta a reserva de backup) ou insuficiente (menos que o P90); nivel: sobrevenda (probabilidade ≥ sobrevenda_prob_pct), atencao (ocupação ≥ capacidade_alerta_pct ou cobertura sem reserva) ou folga. Erro capacidade:parametro_ausente se faltar parâmetro. Sem grant.';

create or replace function api.radar_nascimentos(regiao_id uuid default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_hoje      date := privado.op_hoje();
  v_antes     integer := privado.venda_numero('janela_dpp_dias', 'antes')::integer;
  v_depois    integer := privado.venda_numero('janela_dpp_dias', 'depois')::integer;
  v_horizonte integer := coalesce(privado.venda_numero('radar_horizonte_dias')::integer, v_antes);
  v_sem       integer := privado.venda_numero('radar_sem_contato_dias')::integer;
  v_alerta    numeric := privado.venda_numero('capacidade_alerta_pct');
  v_familias  jsonb;
  v_nasceram  jsonb;
  v_ocupacao  jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if v_antes is null or v_depois is null then
    perform privado.operacao_recusar('parametro_ausente', 'janela_dpp_dias');
  end if;

  select coalesce(pg_catalog.jsonb_agg(r.linha order by r.dpp, r.nome, r.id), '[]'::jsonb)
    into v_familias
  from (
    select f.id, f.nome_exibicao as nome, f.dpp,
           pg_catalog.jsonb_build_object(
             'familia_id', f.id,
             'nome', f.nome_exibicao,
             'cidade', c.nome, 'uf', c.uf,
             'regiao_id', f.regiao_id, 'regiao', rg.nome,
             'gemelar', f.gemelar,
             'dpp', f.dpp,
             'ig', (public.ig(f.dpp, v_hoje)).texto,
             'ig_semanas', (public.ig(f.dpp, v_hoje)).semanas,
             'dias_para_dpp', f.dpp - v_hoje,
             'na_janela', v_hoje between f.dpp - v_antes and f.dpp + v_depois,
             'passou_da_janela', v_hoje > f.dpp + v_depois,
             'estagio_p2', o.estagio_p2,
             'confirmada', true,
             'consulta_status', (select cp.status from public.consulta_prenatal cp
                                  where cp.familia_id = f.id and cp.status in ('pendente', 'agendada', 'realizada')),
             'titular', (select pg_catalog.jsonb_build_object('designacao_id', d.id, 'profissional_id', d.profissional_id,
                                                              'nome', privado.op_nome_profissional(d.profissional_id),
                                                              'status', d.status, 'prazo_resposta_em', d.prazo_resposta_em)
                           from privado.op_designacao_ativa(f.id, 'titular') d where d.id is not null),
             'backup', (select pg_catalog.jsonb_build_object('designacao_id', d.id, 'profissional_id', d.profissional_id,
                                                             'nome', privado.op_nome_profissional(d.profissional_id),
                                                             'status', d.status, 'prazo_resposta_em', d.prazo_resposta_em)
                          from privado.op_designacao_ativa(f.id, 'backup') d where d.id is not null),
             'ultimo_contato', privado.op_ultimo_contato(f.id),
             'dias_sem_contato', case when privado.op_ultimo_contato(f.id) is null then null
                                      else v_hoje - (privado.op_ultimo_contato(f.id) at time zone 'America/Sao_Paulo')::date end,
             'sem_contato', case when v_sem is null then false
                                 else coalesce(v_hoje - (privado.op_ultimo_contato(f.id) at time zone 'America/Sao_Paulo')::date >= v_sem, true) end,
             'checkin_pendente', privado.op_tarefa_aberta(f.id, 'checkin_dpp') is not null,
             'dpp_sem_confirmacao', exists (select 1 from public.automacao_execucao e
                                             where e.automacao_id = 'dpp_sem_confirmacao' and e.familia_id = f.id
                                               and e.status = 'executada'),
             'dpp_sem_contato', exists (select 1 from public.automacao_execucao e
                                         where e.automacao_id = 'dpp_sem_contato' and e.familia_id = f.id
                                           and e.status = 'executada'),
             'estado_sensivel', f.estado_sensivel) as linha
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    left join public.cidade c on c.id = f.cidade_id
    left join public.regiao rg on rg.id = f.regiao_id
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2 in ('pagamento_confirmado', 'nota_fiscal_emitida', 'consulta_prenatal_agendada',
                           'consulta_realizada', 'enfermeira_designada', 'aguardando_nascimento')
      and f.dpp <= v_hoje + v_horizonte + v_depois
      and (radar_nascimentos.regiao_id is null or f.regiao_id = radar_nascimentos.regiao_id)
  ) r;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'familia_id', f.id, 'nome', f.nome_exibicao, 'regiao_id', f.regiao_id,
           'data_nascimento', f.data_nascimento, 'estagio_p2', o.estagio_p2,
           'previsao_alta', (privado.op_acompanhamento(f.id)).previsao_alta,
           'titular', (select privado.op_nome_profissional(d.profissional_id)
                         from privado.op_designacao_ativa(f.id, 'titular') d where d.id is not null))
         order by f.data_nascimento, f.nome_exibicao, f.id), '[]'::jsonb)
    into v_nasceram
  from public.familia f
  join public.oportunidade o on o.familia_id = f.id
  where f.mesclada_em_id is null
    and f.data_nascimento is not null
    and o.estagio_p2 in ('bebe_nasceu', 'aguardando_alta')
    and (radar_nascimentos.regiao_id is null or f.regiao_id = radar_nascimentos.regiao_id);

  -- [0053] O-01: a mesma fonte da tela Capacidade e do Início.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'regiao_id', op.regiao_id, 'regiao', op.regiao, 'semana', op.semana,
           'ocupacao_pct', op.ocupacao_pct,
           'familias', pg_catalog.round(op.familias_esperadas)::integer,
           'acima_do_limite', v_alerta is not null and op.ocupacao_pct >= v_alerta)
         order by op.regiao, op.semana), '[]'::jsonb)
    into v_ocupacao
  from privado.capacidade_semanal(v_hoje, v_hoje + v_horizonte + v_depois, radar_nascimentos.regiao_id) op;

  return pg_catalog.jsonb_build_object(
    'hoje', v_hoje,
    'janela', pg_catalog.jsonb_build_object('antes', v_antes, 'depois', v_depois),
    'limite_alerta_pct', v_alerta,
    'familias', v_familias,
    'nasceram', v_nasceram,
    'ocupacao', v_ocupacao);
end;
$$;
comment on function api.radar_nascimentos(uuid) is '[P36 item 2] Radar de nascimentos: famílias com pagamento confirmado que ainda não tiveram o bebê, pela DPP (estimativa, só para enxergar), com IG calculada, se estão na janela de parametro.janela_dpp_dias, titular e backup (aceita ou em oferta), consulta pré-natal, último contato e dias sem contato, check-in pendente e os alertas de DPP; as que já nasceram e esperam a alta; e a ocupação por praça e semana ([0053] privado.capacidade_semanal, a mesma da tela Capacidade). Coordenação e diretoria, AAL2.';


-- --- 3. Escalonamento e resumo diário (S-09, O-02, O-08, 34 semanas) ----------

insert into public.parametro (chave, valor, descricao) values
  ('alerta_clinico_escalonar_minutos', '30',
   '[0053] Minutos que um alerta clínico imediato pode ficar aberto sem acionamento registrado antes de subir para coordenação e diretoria com prioridade máxima (O-02). [confirmar: Edilaine]')
on conflict (chave) do nothing;

create function privado.escalonar_pendencias() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_min       numeric := privado.venda_numero('alerta_clinico_escalonar_minutos');
  v_rec       record;
  v_link      text;
  v_alertas   integer := 0;
  v_evolucoes integer := 0;
  c_tit_alerta constant text := 'Alerta clínico imediato sem acionamento registrado';
  c_tit_evol   constant text := 'Uma evolução não foi enviada';
begin
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'cron', true);
  end if;

  if v_min is not null then
    for v_rec in
      select a.id, a.criado_em
      from public.alerta_clinico a
      where a.severidade = 'imediato'
        and a.fechado_em is null
        and a.acionado_em is null
        and a.criado_em <= pg_catalog.now() - pg_catalog.make_interval(mins => v_min::integer)
    loop
      v_link := '/alertas-clinicos?alerta=' || v_rec.id::text;
      continue when exists (select 1 from public.notificacao n
                            where n.link = v_link and n.titulo = c_tit_alerta);
      insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
      select p.papel, 'maxima', c_tit_alerta,
             'Aberto desde ' || pg_catalog.to_char(v_rec.criado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
               || '. Registre o acionamento ou feche o alerta com a conduta adotada.',
             v_link, array['app', 'push', 'whatsapp_interno']
      from (values ('coordenacao'::public.papel_usuario), ('diretoria'::public.papel_usuario)) p(papel);
      v_alertas := v_alertas + 1;
    end loop;
  end if;

  for v_rec in
    select r.id, r.acompanhamento_id, r.atualizado_em
    from public.relatorio_medico r
    where r.status = 'erro_envio'
  loop
    v_link := '/evolucoes/' || v_rec.acompanhamento_id::text;
    continue when exists (select 1 from public.notificacao n
                          where n.link = v_link and n.titulo = c_tit_evol and n.criado_em >= v_rec.atualizado_em);
    perform privado.op_notificar('coordenacao', null, 'alta', c_tit_evol,
      'O envio deu erro. Abra a evolução e tente de novo.', v_link);
    v_evolucoes := v_evolucoes + 1;
  end loop;

  return pg_catalog.jsonb_build_object('alertas_escalonados', v_alertas, 'evolucoes_com_erro', v_evolucoes);
end;
$$;
comment on function privado.escalonar_pendencias() is '[0053] pg_cron de hora em hora (O-02, O-08): alerta clínico imediato aberto sem acionamento depois de parametro.alerta_clinico_escalonar_minutos vira aviso de prioridade máxima à coordenação e à diretoria, uma vez por alerta; evolução em erro_envio vira aviso à coordenação, uma vez por falha. Sem nome de família. Sem o parâmetro, não escalona alertas. Sem grant: só o cron (postgres) chama.';

create function privado.resumo_coordenacao() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hoje      date := privado.op_hoje();
  v_semanas   numeric := privado.venda_numero('prenatal_semanas_alerta');
  v_alertas   integer;
  v_34s       integer := 0;
  v_handoffs  integer;
  v_ocorr     integer;
  v_evol      integer;
  v_linhas    text[] := '{}';
  c_titulo constant text := 'Prioridades do dia';
begin
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'cron', true);
  end if;
  if exists (select 1 from public.notificacao n
             where n.titulo = c_titulo and n.papel = 'coordenacao'
               and (n.criado_em at time zone 'America/Sao_Paulo')::date = v_hoje) then
    return pg_catalog.jsonb_build_object('ja_enviado', true);
  end if;

  select pg_catalog.count(*)::integer into v_alertas
  from public.alerta_clinico a
  where a.fechado_em is null and a.severidade in ('imediato', 'prioritario');

  if v_semanas is not null then
    select pg_catalog.count(*)::integer into v_34s
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2 in ('pagamento_confirmado', 'nota_fiscal_emitida', 'consulta_prenatal_agendada',
                           'consulta_realizada', 'enfermeira_designada', 'aguardando_nascimento')
      and (public.ig(f.dpp, v_hoje)).semanas >= v_semanas::integer
      and (not exists (select 1 from public.consulta_prenatal cp
                       where cp.familia_id = f.id and cp.status = 'realizada')
           or (privado.op_designada(f.id, 'titular')).id is null);
  end if;

  select pg_catalog.count(*)::integer into v_handoffs
  from public.handoff h
  where h.status in ('aberto', 'assumido') and h.sla_vence_em < pg_catalog.now();

  select pg_catalog.count(*)::integer into v_ocorr
  from public.ocorrencia oc
  where oc.status not in ('resolvida', 'encerrada') and oc.sla_vence_em < pg_catalog.now();

  select pg_catalog.count(*)::integer into v_evol
  from public.relatorio_medico r
  where r.status = 'erro_envio';

  if v_alertas > 0 then
    v_linhas := v_linhas || (v_alertas::text || case when v_alertas = 1 then ' alerta clínico aberto.' else ' alertas clínicos abertos.' end);
  end if;
  if v_34s > 0 then
    v_linhas := v_linhas || (v_34s::text || case when v_34s = 1 then ' família' else ' famílias' end
                 || ' com 34 semanas ou mais sem pré-natal feito ou sem titular.');
  end if;
  if v_handoffs > 0 then
    v_linhas := v_linhas || (v_handoffs::text || case when v_handoffs = 1 then ' transferência' else ' transferências' end
                 || ' da Isadora com prazo vencido.');
  end if;
  if v_ocorr > 0 then
    v_linhas := v_linhas || (v_ocorr::text || case when v_ocorr = 1 then ' ocorrência' else ' ocorrências' end
                 || ' com prazo vencido.');
  end if;
  if v_evol > 0 then
    v_linhas := v_linhas || (v_evol::text || case when v_evol = 1 then ' evolução' else ' evoluções' end
                 || ' com erro de envio.');
  end if;

  if pg_catalog.cardinality(v_linhas) = 0 then
    return pg_catalog.jsonb_build_object('enviado', false);
  end if;

  insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
  values ('coordenacao',
          case when v_alertas > 0 or v_34s > 0 then 'alta'::public.prioridade else 'normal'::public.prioridade end,
          c_titulo, pg_catalog.array_to_string(v_linhas, ' '), '/inicio',
          array['app', 'push', 'whatsapp_interno']);

  return pg_catalog.jsonb_build_object('enviado', true, 'alertas', v_alertas, 'familias_34s', v_34s,
    'transferencias_vencidas', v_handoffs, 'ocorrencias_vencidas', v_ocorr, 'evolucoes_com_erro', v_evol);
end;
$$;
comment on function privado.resumo_coordenacao() is '[0053] pg_cron às 10:15 UTC (7h15 em Brasília), depois do recálculo: um aviso por dia para a coordenação com as prioridades (alertas clínicos abertos, famílias com parametro.prenatal_semanas_alerta semanas ou mais sem pré-natal realizado ou sem titular, transferências e ocorrências com prazo vencido, evoluções com erro de envio) e o link do Início. Só contagens, nenhum nome de família; nada à família (D-10). Dia sem pendência: nada. Sem grant: só o cron (postgres) chama.';

select cron.schedule('escalonar_pendencias', '15 * * * *', 'select privado.escalonar_pendencias()');
select cron.schedule('resumo_coordenacao', '15 10 * * *', 'select privado.resumo_coordenacao()');

revoke execute on function privado.escalonar_pendencias() from public, anon, authenticated, service_role;
revoke execute on function privado.resumo_coordenacao()   from public, anon, authenticated, service_role;


-- --- 4. Acompanhamento que ficava em "aguardando" (O-05, K-01) ----------------
create or replace function privado.gerar_visitas(familia_id uuid) returns integer
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_f       public.familia;
  v_a       public.acompanhamento;
  v_t       public.designacao;
  v_exec    uuid;
  v_hora    time;
  v_txt     text;
  v_max     numeric := privado.venda_numero('visitas_maximo_por_dia');
  v_dia     date;
  v_n       integer;
  v_sobre   text := '';
  v_prim    text;
  v_id      uuid;
  v_enf     text;
begin
  select f.* into v_f from public.familia f where f.id = gerar_visitas.familia_id;
  if not found or v_f.data_alta is null or v_f.data_nascimento is null then
    return null;
  end if;
  v_a := privado.op_acompanhamento(v_f.id);
  if v_a.id is null then
    return null;
  end if;
  if exists (select 1 from public.visita v where v.acompanhamento_id = v_a.id) then
    -- [0053] O-05/K-01: visitas já marcadas e acompanhamento ainda aguardando
    -- (o caminho antigo saía aqui e nada mais o ativava).
    if v_a.estado = 'aguardando' then
      perform privado.transicionar('acompanhamento', v_a.id, 'ativo', 'Alta registrada');
    end if;
    return 0;
  end if;
  v_t := privado.op_designada(v_f.id, 'titular');
  if v_t.id is null or v_a.inicio_efetivo is null or v_a.periodo is null or v_a.periodo = 'noite_avaliar' then
    return null;
  end if;

  v_exec := privado.op_iniciar_automacao('alta', v_f.id, true,
              pg_catalog.jsonb_build_object('acompanhamento_id', v_a.id));
  if v_exec is null then
    return null;
  end if;

  v_txt := privado.venda_parametro('visita_hora_por_periodo') ->> v_a.periodo::text;
  if v_txt ~ '^[0-2][0-9]:[0-5][0-9]$' then
    v_hora := v_txt::time;
  end if;

  for v_n in 1 .. v_a.dias_contratados loop
    v_dia := v_a.inicio_efetivo + (v_n - 1);
    insert into public.visita (acompanhamento_id, profissional_id, dia_numero, data, hora_prevista, estado, criado_por)
    values (v_a.id, v_t.profissional_id, v_n, v_dia, v_hora, 'agendada', auth.uid());

    -- no máximo N visitas da mesma profissional por dia (PRD 3.4): aviso, não trava
    if v_max is not null and (
         select pg_catalog.count(*) from public.visita v
         where v.profissional_id = v_t.profissional_id and v.data = v_dia and v.acompanhamento_id <> v_a.id
           and v.estado not in ('cancelada', 'reagendada', 'nao_realizada_familia', 'nao_realizada_profissional')
       ) >= v_max then
      v_sobre := v_sobre || case when v_sobre = '' then '' else ', ' end || privado.formatar_data(v_dia);
    end if;
  end loop;

  if v_a.estado = 'aguardando' then
    perform privado.transicionar('acompanhamento', v_a.id, 'ativo', 'Alta registrada');
  end if;

  v_enf := privado.venda_primeiro_nome(privado.op_nome_profissional(v_t.profissional_id));
  v_prim := privado.op_dia_da_semana(v_a.inicio_efetivo) || ', ' || pg_catalog.to_char(v_a.inicio_efetivo, 'DD/MM');

  -- tarefa do guia (texto alta_boas_vindas, 23.2); sem texto se o freio ou
  -- "não contatar" barram a mensagem, e então a tarefa nem nasce
  v_id := privado.venda_criar_tarefa(v_f.id, 'enviar_guia', 'Enviar o guia de início do acompanhamento', null, 'alta',
            ((v_a.inicio_efetivo - 1) + time '09:00') at time zone 'America/Sao_Paulo',
            'alta_boas_vindas',
            pg_catalog.jsonb_build_object('enfermeira', v_enf, 'dia', v_prim, 'hora', coalesce(v_txt, '')),
            'operacional',
            pg_catalog.jsonb_build_object('acompanhamento_id', v_a.id));
  if v_id is not null then
    update public.tarefa t set papel_responsavel = 'coordenacao', origem_automacao_id = 'alta' where t.id = v_id;
  end if;

  perform privado.op_notificar('enfermeira', privado.op_usuario_profissional(v_t.profissional_id), 'alta',
    'Um acompanhamento seu foi liberado',
    'As visitas de ' || v_a.dias_contratados::text || ' dias foram marcadas a partir de '
      || privado.formatar_data(v_a.inicio_efetivo) || ', ' || (case v_a.periodo when 'manha' then 'de manhã' else 'à tarde' end) || '.',
    '/minhas-familias');

  if v_sobre <> '' then
    perform privado.op_notificar('coordenacao', null, 'alta',
      'A agenda de uma titular passa do limite de visitas por dia',
      v_f.nome_exibicao || ': conferir ' || v_sobre || '.', '/radar/' || v_f.id::text);
  end if;

  perform privado.op_evento(v_f.id, 'acompanhamento',
    'Visitas de D1 a D' || v_a.dias_contratados::text || ' marcadas',
    pg_catalog.jsonb_build_object('acompanhamento_id', v_a.id, 'inicio_efetivo', v_a.inicio_efetivo,
                                  'periodo', v_a.periodo), true);
  return v_a.dias_contratados;
end;
$$;
comment on function privado.gerar_visitas(uuid) is '[P36 item 4] Gera as visitas de D1 a D6 ou D12 do acompanhamento (uma por dia corrido a partir de inicio_efetivo, mesmo período, titular aceita), ativa o acompanhamento por privado.transicionar, cria a tarefa enviar_guia (texto alta_boas_vindas) e avisa a titular; sobrecarga acima de parametro.visitas_maximo_por_dia vira aviso à coordenação. Automação alta: desligada ou barrada pelo freio, não gera. Devolve o número de visitas, 0 se já existiam ([0053] e então só ativa o acompanhamento que ficou aguardando), nulo se falta alta, titular, período ou D1. Sem grant.';


-- --- 5. Telefone da coordenação clínica no alerta ------------------------------

insert into public.parametro (chave, valor, descricao) values
  ('coordenacao_clinica_telefone', '""',
   '[0053] Telefone da coordenação clínica (E.164) para o botão Ligar da lista de alertas clínicos. Vazio até a Kraamzorg informar; vazio, o botão não aparece.')
on conflict (chave) do nothing;

create function api.coordenacao_clinica_telefone() returns text
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['enfermeira', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  return coalesce((select p.valor #>> '{}'
                     from public.parametro p where p.chave = 'coordenacao_clinica_telefone'), '');
end;
$$;
comment on function api.coordenacao_clinica_telefone() is '[0053] Telefone da coordenação clínica (parâmetro coordenacao_clinica_telefone, E.164) para o botão Ligar da lista de alertas. Enfermeira, coordenação e diretoria, AAL2. Vazio até a Kraamzorg informar.';
revoke execute on function api.coordenacao_clinica_telefone() from public, anon, service_role;
grant execute on function api.coordenacao_clinica_telefone() to authenticated;

-- --- 6. Ficha pendente (etapa do recálculo diário, S-09) ------------------------
-- privado.recalculo_diario procura privado.recalculo_ficha_pendente pelo nome
-- (0011); até aqui a etapa ficava 'vazia'. Regra do PRD 10.1: visita concluída
-- há mais de N horas sem registro avisa a profissional; mais M horas, a
-- coordenação. N e M vêm da automação ficha_pendente (gatilho.horas e a ação
-- escalar_coordenacao_horas), que nasce desligada no seed (Fase 2).
-- ponytail: roda uma vez por dia, às 7h, junto com o recálculo (PRD 10.2); se
-- o aviso precisar sair na hora exata, mover para privado.escalonar_pendencias.

create function privado.recalculo_ficha_pendente() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_auto    public.automacao;
  v_aviso   numeric;
  v_escala  numeric;
  v_rec     record;
  v_avisos  integer := 0;
  v_escalas integer := 0;
begin
  select a.* into v_auto from public.automacao a where a.id = 'ficha_pendente';
  if not coalesce(v_auto.ativa, false) then
    return pg_catalog.jsonb_build_object('ativa', false);
  end if;
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'cron', true);
  end if;

  v_aviso := coalesce((v_auto.gatilho ->> 'horas')::numeric, 6);
  v_escala := v_aviso + coalesce((select (x ->> 'horas')::numeric
                                    from pg_catalog.jsonb_array_elements(v_auto.acoes) x
                                   where x ->> 'tipo' = 'escalar_coordenacao_horas' limit 1), 6);

  for v_rec in
    select v.id as visita_id, a.familia_id, pr.usuario_id, v.checkout_em
    from public.visita v
    join public.acompanhamento a on a.id = v.acompanhamento_id
    join public.profissional pr on pr.id = v.profissional_id
    where v.estado in ('concluida', 'ficha_pendente')
      and v.checkout_em is not null
      and v.checkout_em <= pg_catalog.now() - pg_catalog.make_interval(mins => (v_aviso * 60)::integer)
      and not exists (select 1 from public.registro_atendimento r where r.visita_id = v.id)
  loop
    if not privado.pode_executar(v_rec.familia_id, 'ficha_pendente') then
      continue;
    end if;
    if not exists (select 1 from public.automacao_execucao e
                    where e.automacao_id = 'ficha_pendente'
                      and e.payload ->> 'visita_id' = v_rec.visita_id::text
                      and e.payload ->> 'etapa' = 'aviso') then
      if v_rec.usuario_id is not null then
        insert into public.notificacao (usuario_id, prioridade, titulo, link, canais)
        values (v_rec.usuario_id, 'alta', 'Uma ficha de visita ainda não foi enviada', '/hoje', '{app,push}');
      end if;
      insert into public.automacao_execucao (automacao_id, familia_id, agendada_para, executada_em, status, payload)
      values ('ficha_pendente', v_rec.familia_id, pg_catalog.now(), pg_catalog.now(), 'executada',
              pg_catalog.jsonb_build_object('visita_id', v_rec.visita_id, 'etapa', 'aviso'));
      v_avisos := v_avisos + 1;
    end if;

    if v_rec.checkout_em <= pg_catalog.now() - pg_catalog.make_interval(mins => (v_escala * 60)::integer)
       and not exists (select 1 from public.automacao_execucao e
                        where e.automacao_id = 'ficha_pendente'
                          and e.payload ->> 'visita_id' = v_rec.visita_id::text
                          and e.payload ->> 'etapa' = 'escala') then
      perform privado.venda_avisar('coordenacao', 'alta', 'Ficha de visita pendente: chegou à coordenação', '/agenda');
      insert into public.automacao_execucao (automacao_id, familia_id, agendada_para, executada_em, status, payload)
      values ('ficha_pendente', v_rec.familia_id, pg_catalog.now(), pg_catalog.now(), 'executada',
              pg_catalog.jsonb_build_object('visita_id', v_rec.visita_id, 'etapa', 'escala'));
      v_escalas := v_escalas + 1;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object('avisos', v_avisos, 'escaladas', v_escalas);
end;
$$;
comment on function privado.recalculo_ficha_pendente() is '[0053] Etapa ficha_pendente do recálculo diário (PRD 10.1, 10.2): visita concluída sem registro há gatilho.horas avisa a profissional; mais escalar_coordenacao_horas, a coordenação. Uma vez cada por visita, sem nome de família. Desligada com a automação ficha_pendente. Sem grant.';
revoke execute on function privado.recalculo_ficha_pendente() from public, anon, authenticated, service_role;
