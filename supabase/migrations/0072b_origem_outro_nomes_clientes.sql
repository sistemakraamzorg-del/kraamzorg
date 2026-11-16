-- =============================================================================
-- 0072b_origem_outro_nomes_clientes.sql · R6, frente F2 (ações 38, 40, 41 e 42)
--
-- PRD v4.8: 6.2 e D-26 (origem), 6.10 item 1 e D-27 (nome da paciente),
-- 9.1 e K-32 (proposta do DOC 1).
--
-- Rode DEPOIS do 0072a, em outra execução do SQL Editor: este arquivo usa
-- os valores 'indicacao_obstetra' e 'indicacao_pediatra' do enum.
--
--   1. familia.origem_outro: texto livre de quando a origem é "Outro".
--   2. api.lead_origem passa a devolver origem_outro.
--   3. privado.painel_experiencia conta as duas origens novas como indicação.
--   4. api.nomes_de_clientes: o nome a exibir da família (a paciente).
--   5. api.indicacao_registrar: qualquer médico da base indica, e a origem
--      sai da especialidade dele (obstetra, pediatra ou a genérica).
--   6. api.parceiros_listar devolve também os médicos da base, para a lista
--      de "Quem indicou".
--   7. privado.pagamento_equipe_json e api.extrato devolvem familia_id, para
--      a tela trocar o nome de cadastro pelo nome da paciente.
--   8. Proposta v2 do DOC 1, com vigente = false (nada muda até a aprovação).
--
-- Nada aqui muda o modelo: a família continua a entidade raiz e
-- familia.nome_exibicao continua como está. Nada aqui apaga dado.
-- Idempotente o bastante para colar no SQL Editor mais de uma vez.
-- Revisão humana do SQL antes de aplicar (CLAUDE.md).
-- =============================================================================


-- =============================================================================
-- 1. familia.origem_outro (PRD 6.2, D-26)
-- =============================================================================
alter table public.familia add column if not exists origem_outro text;
comment on column public.familia.origem_outro is '[v4.8] Texto livre de quando origem = outro (D-26); nulo nas demais. Nunca vira valor de enum. Fora do grant de leitura, como a origem: lido por api.lead_origem.';

alter table public.familia drop constraint if exists familia_origem_outro_tamanho;
alter table public.familia add constraint familia_origem_outro_tamanho
  check (origem_outro is null or pg_catalog.char_length(origem_outro) between 1 and 200);

-- Texto livre pode trazer nome de pessoa (quem indicou): no log de auditoria
-- entra como "[oculto]" mais HMAC, como o nome e o bairro da família.
insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('familia', 'origem_outro', 'sessao_p05')
on conflict do nothing;

-- Quem troca a origem não precisa lembrar de limpar o texto: fora de
-- "outro" ele some, e texto em branco vira nulo. Assim nenhuma função que já
-- grava a origem (indicação, agente, formulário) passa a falhar.
create or replace function privado.familia_origem_outro() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if new.origem is distinct from 'outro'::public.origem_lead then
    new.origem_outro := null;
  else
    new.origem_outro := nullif(pg_catalog.btrim(new.origem_outro), '');
  end if;
  return new;
end;
$$;
comment on function privado.familia_origem_outro() is '[v4.8] Gatilho de familia: origem_outro só existe com origem = outro; em branco vira nulo (D-26). Sem grant.';
revoke all on function privado.familia_origem_outro() from public;

drop trigger if exists origem_outro_coerente on public.familia;
create trigger origem_outro_coerente before insert or update of origem, origem_outro on public.familia
  for each row execute function privado.familia_origem_outro();

-- Mesma regra das outras colunas de origem (0007, seção 5.2): entra no
-- grant de inclusão e de alteração, e fica fora do de leitura.
grant insert (origem_outro), update (origem_outro) on public.familia to authenticated;


-- =============================================================================
-- 2. api.lead_origem devolve origem_outro
--    O tipo de retorno muda, então a função é recriada (o corpo é o da 0007,
--    com a coluna nova no fim). Mesma checagem de papel, mesmo grant.
-- =============================================================================
drop function if exists api.lead_origem(uuid[]);
create function api.lead_origem(familias uuid[] default null)
  returns table (
    familia_id           uuid,
    origem               public.origem_lead,
    codigo_origem        text,
    utm                  jsonb,
    indicacao_medico_id  uuid,
    indicacao_familia_id uuid,
    origem_outro         text
  )
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], false);

  return query
    select f.id, f.origem, f.codigo_origem, f.utm, f.indicacao_medico_id, f.indicacao_familia_id, f.origem_outro
    from public.familia f
    where lead_origem.familias is null or f.id = any (lead_origem.familias)
    order by f.criado_em, f.id;
end;
$$;
comment on function api.lead_origem(uuid[]) is 'Origem do lead (origem, código, UTM, indicação e, [v4.8], o texto livre de "outro") para o comercial e a diretoria (PRD 13, "Lead e origem"): as colunas ficam fora do grant de familia porque financeiro e coordenação leem a linha. familias nulo = todas. ADR 0002 seção 5.';
revoke all on function api.lead_origem(uuid[]) from public;
grant execute on function api.lead_origem(uuid[]) to authenticated;


-- =============================================================================
-- 3. privado.painel_experiencia: as origens novas contam como indicação
--    Corpo da 0026, só com a lista de origens ampliada.
-- =============================================================================
create or replace function privado.painel_experiencia(de date, ate_exclusivo date) returns jsonb
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_min   integer := ((select p.valor -> 'nps_amostra_minima' from public.parametro p where p.chave = 'painel_executivo') #>> '{}')::integer;
  v_resp  integer;
  v_prom  integer;
  v_detr  integer;
begin
  if v_min is null then
    perform privado.gestao_recusar('parametro_ausente', 'painel_executivo.nps_amostra_minima');
  end if;
  select count(*)::integer,
         count(*) filter (where pv.classificacao = 'promotor')::integer,
         count(*) filter (where pv.classificacao = 'detrator')::integer
    into v_resp, v_prom, v_detr
  from public.pos_venda pv
  where pv.nps is not null and pv.classificacao is not null
    and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date >= painel_experiencia.de
    and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date < painel_experiencia.ate_exclusivo;

  return pg_catalog.jsonb_build_object(
    'respostas', v_resp,
    'promotores', v_prom,
    'detratores', v_detr,
    'amostra_minima', v_min,
    'nps', case when v_resp >= v_min and v_resp > 0 then pg_catalog.round(100.0 * (v_prom - v_detr) / v_resp)::integer end,
    'indicacoes', (select count(*)::integer from public.familia f
                   where f.mesclada_em_id is null
                     and f.origem in ('indicacao_medica', 'indicacao_obstetra', 'indicacao_pediatra',
                                      'indicacao_cliente', 'indicacao_amigo')
                     and (f.criado_em at time zone 'America/Sao_Paulo')::date >= painel_experiencia.de
                     and (f.criado_em at time zone 'America/Sao_Paulo')::date < painel_experiencia.ate_exclusivo),
    'depoimentos', (select count(*)::integer from public.pos_venda pv
                    where pv.depoimento_autorizado is true
                      and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date >= painel_experiencia.de
                      and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date < painel_experiencia.ate_exclusivo));
end;
$$;
comment on function privado.painel_experiencia(date, date) is '[P52] Experiência do período: respostas da pesquisa com NPS e classificação, promotores, detratores, NPS (promotores menos detratores sobre as respostas, só com o mínimo de painel_executivo.nps_amostra_minima), indicações (famílias com origem de indicação; [v4.8] inclui indicação do obstetra e do pediatra) e depoimentos autorizados. Sem grant.';


-- =============================================================================
-- 4. api.nomes_de_clientes: o nome a exibir da família (PRD 6.10 item 1, D-27)
--
-- O ponto único do banco: devolve o nome completo da paciente (a pessoa com
-- papel 'mae'; se houver mais de uma, a de contato principal e depois a mais
-- antiga). Família sem mãe cadastrada não devolve linha, e a tela usa
-- familia.nome_exibicao. Não grava nada e não muda o modelo.
--
-- Quem lê: os mesmos papéis que já leem pessoa (política "ler" da 0007:
-- comercial, coordenação, diretoria e o financeiro nas famílias com
-- contrato) e a enfermeira nas famílias atribuídas a ela, que já recebe o
-- nome das pessoas da família pelo portal (0022). Os demais papéis recebem
-- lista vazia, sem erro. security definer porque a enfermeira não tem
-- select em pessoa; a regra de acesso está no where.
--
-- AAL: a função repete a política restritiva exige_mfa_do_perfil de pessoa
-- e familia (0007): quem tem papel enfermeira, financeiro, coordenação ou
-- diretoria só recebe nome em AAL2. Sem isso o security definer furaria a
-- regra do MFA. Comercial puro continua lendo em AAL1, como na tabela.
-- =============================================================================
create or replace function api.nomes_de_clientes(p_familias uuid[])
  returns table (familia_id uuid, nome text)
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  -- quem não lê família nenhuma recebe 42501; o app cai para nome_exibicao (pgTAP 053, 066)
  perform privado.autorizar(array['comercial', 'enfermeira', 'financeiro', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return query
  select f.id, pg_catalog.btrim(m.nome)
  from public.familia f
  cross join lateral (
    select p.nome
    from public.pessoa p
    where p.familia_id = f.id and p.papel = 'mae' and pg_catalog.btrim(p.nome) <> ''
    order by p.contato_principal desc, p.criado_em, p.id
    limit 1
  ) m
  where f.id = any (p_familias)
    and auth.uid() is not null
    and ((select privado.aal2())
         or not ((select privado.tem_papel('enfermeira'))
                 or (select privado.tem_papel('financeiro'))
                 or (select privado.tem_papel('coordenacao'))
                 or (select privado.tem_papel('diretoria'))))
    and (
      (select privado.tem_papel('comercial'))
      or (select privado.tem_papel('coordenacao'))
      or (select privado.tem_papel('diretoria'))
      or ((select privado.tem_papel('financeiro'))
          and f.id in (select k.familia_id from public.contrato k))
      or ((select privado.tem_papel('enfermeira'))
          and f.id in (select a.id from privado.familias_atribuidas() as a(id)))
    );
end;
$$;
comment on function api.nomes_de_clientes(uuid[]) is '[v4.8] Nome a exibir das famílias pedidas: o nome completo da paciente (pessoa com papel mae). Sem mãe cadastrada, sem linha (a tela usa familia.nome_exibicao). Mesmos leitores de pessoa (comercial, coordenação, diretoria, financeiro com contrato) e a enfermeira nas famílias atribuídas; quem tem papel com MFA obrigatório só recebe em AAL2, como na política exige_mfa_do_perfil. Só exibição: a família continua a entidade raiz (PRD 6.10 item 1, D-27).';
revoke all on function api.nomes_de_clientes(uuid[]) from public;
grant execute on function api.nomes_de_clientes(uuid[]) to authenticated;


-- =============================================================================
-- 5. api.indicacao_registrar (PRD 6.2, D-26): recriação da função da 0027
--
-- Mesma assinatura e mesmo retorno. Mudam duas coisas:
--
--   a) Quem pode ser registrado como quem indicou: qualquer médico da base
--      (public.medico sem família). Antes só valia o médico com linha em
--      privado.parceiro_medico, e a tela não classifica mais médico (D-26):
--      o médico cadastrado pela aba Médicos antes da mudança ficava de fora
--      sem a tela dizer por quê. A linha de relacionamento nasce aqui, sob
--      demanda, em 'prospeccao'; a que já existe não é tocada.
--   b) A origem gravada na família sai da especialidade do médico:
--      obstetra -> indicacao_obstetra, pediatra -> indicacao_pediatra. Com
--      outra especialidade, a origem que o comercial já tinha escolhido
--      (obstetra ou pediatra) é mantida; senão fica indicacao_medica.
--      Antes a função regravava sempre indicacao_medica e desfazia a
--      separação pedida justamente nas famílias com o médico registrado.
--
-- O código de recusa continua 'parceiro_inexistente' (a tela já tem a frase).
-- =============================================================================
create or replace function api.indicacao_registrar(
  familia_id           uuid,
  medico_id            uuid default null,
  familia_promotora_id uuid default null,
  observacao           text default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_f      public.familia;
  v_id     uuid;
  v_esp    public.especialidade_medico;
  v_origem public.origem_lead;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], false);
  if (indicacao_registrar.medico_id is null) = (indicacao_registrar.familia_promotora_id is null) then
    perform privado.relacao_recusar('indicacao_invalida', 'informe o médico ou a família promotora, só um');
  end if;
  select f.* into v_f from public.familia f where f.id = indicacao_registrar.familia_id for update;
  if not found or v_f.mesclada_em_id is not null then
    perform privado.relacao_recusar('familia_inexistente');
  end if;
  if exists (select 1 from privado.indicacao i where i.familia_id = v_f.id) then
    perform privado.relacao_recusar('indicacao_ja_registrada');
  end if;
  if indicacao_registrar.medico_id is not null then
    select m.especialidade into v_esp
      from public.medico m
     where m.id = indicacao_registrar.medico_id and m.familia_id is null;
    if not found then
      perform privado.relacao_recusar('parceiro_inexistente');
    end if;
  end if;
  if indicacao_registrar.familia_promotora_id is not null then
    if indicacao_registrar.familia_promotora_id = v_f.id then
      perform privado.relacao_recusar('promotora_e_indicada', 'a família não indica a si mesma');
    end if;
    if not exists (select 1 from public.familia p where p.id = indicacao_registrar.familia_promotora_id and p.mesclada_em_id is null) then
      perform privado.relacao_recusar('promotora_inexistente');
    end if;
  end if;

  v_origem := case
    when indicacao_registrar.medico_id is null then 'indicacao_cliente'::public.origem_lead
    when v_esp = 'obstetra' then 'indicacao_obstetra'::public.origem_lead
    when v_esp = 'pediatra' then 'indicacao_pediatra'::public.origem_lead
    when v_f.origem in ('indicacao_obstetra'::public.origem_lead, 'indicacao_pediatra'::public.origem_lead) then v_f.origem
    else 'indicacao_medica'::public.origem_lead
  end;

  if indicacao_registrar.medico_id is not null then
    insert into privado.parceiro_medico (medico_id, criado_por)
    values (indicacao_registrar.medico_id, auth.uid())
    on conflict (medico_id) do nothing;
  end if;

  insert into privado.indicacao (familia_id, medico_id, familia_promotora_id, observacao, criado_por)
  values (v_f.id, indicacao_registrar.medico_id, indicacao_registrar.familia_promotora_id,
          nullif(pg_catalog.btrim(indicacao_registrar.observacao), ''), auth.uid())
  returning id into v_id;

  update public.familia f
     set origem = v_origem,
         indicacao_medico_id = coalesce(indicacao_registrar.medico_id, f.indicacao_medico_id),
         indicacao_familia_id = coalesce(indicacao_registrar.familia_promotora_id, f.indicacao_familia_id)
   where f.id = v_f.id;
  perform privado.venda_evento(v_f.id, 'indicacao', 'Indicação registrada',
    pg_catalog.jsonb_build_object('tipo', case when indicacao_registrar.medico_id is not null then 'medico' else 'familia' end));
  return pg_catalog.jsonb_build_object('ok', true, 'indicacao_id', v_id, 'origem', v_origem::text);
end;
$$;
comment on function api.indicacao_registrar(uuid, uuid, uuid, text) is '[P50, v4.8] Registra quem indicou a família: um médico da base (origem pela especialidade dele: indicacao_obstetra, indicacao_pediatra ou, nas demais, a origem médica que a família já tinha ou indicacao_medica) ou uma família promotora (origem indicacao_cliente). Uma indicação por família. Cria a linha de relacionamento do médico se faltar. Grava o vínculo na família, o evento na linha do tempo (sem nome) e entra no relatório de origem do marketing. Sem valor de contrapartida. Comercial e diretoria.';


-- =============================================================================
-- 6. api.parceiros_listar (PRD 6.2, D-26): recriação da função da 0027
--
-- Igual à da 0027, mais a chave 'medicos': todos os médicos da base (sem
-- família), só id, nome e especialidade, para a lista de "Quem indicou". A
-- chave 'parceiros' não muda (quem tem relacionamento registrado).
-- =============================================================================
create or replace function api.parceiros_listar() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_hoje date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  v_cfg  jsonb := coalesce(privado.venda_parametro('indicacoes'), '{}'::jsonb);
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], false);
  return pg_catalog.jsonb_build_object(
    'aviso', (select m.texto from public.mensagem_modelo m where m.chave = 'parceiros_aviso_vedacao'),
    'relacionamento_dias', (v_cfg ->> 'relacionamento_dias')::integer,
    'medicos', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'medico_id', m.id, 'nome', m.nome, 'especialidade', m.especialidade::text)
             order by m.nome, m.id)
      from public.medico m where m.familia_id is null), '[]'::jsonb),
    'parceiros', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'medico_id', m.id, 'nome', m.nome, 'especialidade', m.especialidade::text, 'hospital', m.hospital,
               'telefone_e164', m.telefone_e164, 'email', m.email, 'estado', pm.estado::text, 'observacao', pm.observacao,
               'ultimo_contato_em', pm.ultimo_contato_em, 'proximo_contato_em', pm.proximo_contato_em,
               'dias_sem_contato', case when pm.ultimo_contato_em is not null
                                        then v_hoje - (pm.ultimo_contato_em at time zone 'America/Sao_Paulo')::date end,
               'precisa_contato', pm.estado in ('prospeccao', 'ativo') and pm.proximo_contato_em is not null and pm.proximo_contato_em <= v_hoje,
               'indicacoes', (select pg_catalog.count(*) from privado.indicacao i where i.medico_id = m.id),
               'contratos', (select pg_catalog.count(*) from privado.indicacao i
                             where i.medico_id = m.id
                               and exists (select 1 from public.oportunidade op
                                           where op.familia_id = i.familia_id and op.estagio_p2 is not null
                                             and op.estagio_p2 not in ('proposta_enviada', 'em_negociacao', 'perdido', 'cancelado', 'distrato'))),
               'tarefas_abertas', (select pg_catalog.count(*) from public.tarefa t
                                   where t.status in ('aberta', 'em_andamento') and t.payload ->> 'acao' = 'relacionamento_medico'
                                     and t.payload ->> 'medico_id' = m.id::text))
             order by pm.estado, m.nome, m.id)
      from privado.parceiro_medico pm join public.medico m on m.id = pm.medico_id), '[]'::jsonb));
end;
$$;
comment on function api.parceiros_listar() is '[P50, v4.8] Médicos com relacionamento registrado (estado, último e próximo contato, indicações recebidas, contratos que viraram e tarefas de relacionamento abertas), a lista de todos os médicos da base para o registro de quem indicou, e o aviso sobre a vedação de contrapartida financeira. Comercial e diretoria.';


-- =============================================================================
-- 7. familia_id nos pagamentos da equipe e no extrato (PRD 6.10 item 1, D-27)
--
-- As duas funções da 0026 devolviam só familia_nome. Com familia_id ao lado,
-- a camada de dados troca o nome de cadastro pelo nome da paciente pela
-- regra central, como nas outras listas. Nada mais muda. No pagamento, o id
-- sai só para o financeiro (com_familia), como o nome: a enfermeira não
-- recebe nenhum dos dois.
-- =============================================================================
create or replace function privado.pagamento_equipe_json(p privado.pagamento_equipe, com_familia boolean) returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'id', p.id,
    'acompanhamento_id', p.acompanhamento_id,
    'profissional_id', p.profissional_id,
    'profissional_nome', pr.nome,
    'familia_id', case when pagamento_equipe_json.com_familia then f.id end,
    'familia_nome', case when pagamento_equipe_json.com_familia then f.nome_exibicao end,
    'visitas', p.visitas,
    'horas', p.horas,
    'valor_hora_centavos', p.valor_hora_centavos,
    'valor_horas_centavos', p.valor_horas_centavos,
    'ajuda_deslocamento_centavos', p.ajuda_deslocamento_centavos,
    'total_centavos', p.total_centavos,
    'status', p.status,
    'motivo_bloqueio', p.motivo_bloqueio,
    'pago_em', p.pago_em,
    'estado_acompanhamento', a.estado))
  from public.profissional pr, public.acompanhamento a, public.familia f
  where pr.id = p.profissional_id and a.id = p.acompanhamento_id and f.id = a.familia_id
$$;
comment on function privado.pagamento_equipe_json(privado.pagamento_equipe, boolean) is '[P46, v4.8] Uma linha de pagamento da equipe em json; o id e o nome da família só saem para o financeiro (com_familia). Sem grant.';

create or replace function api.extrato(importacao_id uuid default null) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['financeiro', 'diretoria']::public.papel_usuario[], true);
  return pg_catalog.jsonb_build_object(
    'importacoes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', i.id, 'formato', i.formato, 'linhas', i.linhas, 'linhas_novas', i.linhas_novas,
               'periodo_inicio', i.periodo_inicio, 'periodo_fim', i.periodo_fim, 'importado_em', i.criado_em,
               'conferidas', (select count(*) from privado.extrato_linha x where x.importacao_id = i.id and x.situacao = 'conferida'),
               'sugeridas', (select count(*) from privado.extrato_linha x where x.importacao_id = i.id and x.situacao = 'sugerida'),
               'sem_correspondencia', (select count(*) from privado.extrato_linha x where x.importacao_id = i.id and x.situacao = 'sem_correspondencia'))
             order by i.criado_em desc, i.id)
      from privado.extrato_importacao i), '[]'::jsonb),
    'linhas', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', x.id, 'importacao_id', x.importacao_id, 'data', x.data, 'valor_centavos', x.valor_centavos,
               'descricao', x.descricao, 'situacao', x.situacao,
               'cobranca_id', x.cobranca_id, 'cobranca_parcela', c.parcela, 'cobranca_situacao', c.status,
               'familia_id', f.id, 'familia_nome', f.nome_exibicao,
               'despesa_id', x.despesa_id, 'despesa_descricao', d.descricao)
             order by x.data desc, x.id)
      from privado.extrato_linha x
      left join public.cobranca c on c.id = x.cobranca_id
      left join public.contrato k on k.id = c.contrato_id
      left join public.familia f on f.id = k.familia_id
      left join privado.despesa d on d.id = x.despesa_id
      where extrato.importacao_id is not null and x.importacao_id = extrato.importacao_id), '[]'::jsonb));
end;
$$;
comment on function api.extrato(uuid) is '[P46, v4.8] Importações de extrato com as contagens por situação e, informada a importação, as linhas com o par sugerido ou conferido (cobrança com o id e o nome da família, ou despesa). Financeiro e diretoria, AAL2.';


-- =============================================================================
-- 8. Proposta v2 do DOC 1 (PRD 9.1, K-32) [clínico]
--
-- GERADO a partir de supabase/dados/instrumentos/doc1-v2-proposta.json (o
-- teste src/lib/instrumentos/proposta-doc1.test.ts confere que batem).
-- Em relação à v1 muda só o bloco A: "Indicação médica" vira "Indicação do
-- obstetra" e "Indicação do pediatra", e entra "Outro" com texto livre.
--
-- Entra com vigente = false e sem aprovação: a entrevista continua usando a
-- versão vigente até a coordenadora aprovar esta na tela de instrumentos.
-- Se a versão já existir, nada é trocado.
-- =============================================================================
insert into public.instrumento (codigo, versao, definicao, vigente)
values ('DOC1_ENTREVISTA', 'v2-2026-11', $instrumento${
  "codigo": "DOC1_ENTREVISTA",
  "versao": "v2-2026-11",
  "titulo": "Ficha de entrevista pré-natal",
  "fonte": "PRD v4.8, 9.1 (K-32)",
  "descricao": "Preenchida na consulta pré-natal online, pelo celular, com salvamento a cada campo. Toda entrevista nova começa em branco. Proposta da reunião de 10/11/2026: só o campo de origem muda. Não vale até a coordenação aprovar.",
  "blocos": [
    {
      "id": "A",
      "titulo": "Origem",
      "campos": [
        {
          "id": "como_chegou",
          "tipo": "opcao_unica",
          "rotulo": "Como chegou até a Kraamzorg",
          "opcoes": [
            {
              "valor": "instagram",
              "rotulo": "Instagram"
            },
            {
              "valor": "indicacao_de_amigo",
              "rotulo": "Indicação de amigo"
            },
            {
              "valor": "indicacao_obstetra",
              "rotulo": "Indicação do obstetra"
            },
            {
              "valor": "indicacao_pediatra",
              "rotulo": "Indicação do pediatra"
            },
            {
              "valor": "presente",
              "rotulo": "Presente"
            },
            {
              "valor": "outro",
              "rotulo": "Outro"
            }
          ]
        },
        {
          "id": "como_chegou_outro",
          "tipo": "texto",
          "rotulo": "Como chegou (outro)",
          "aparece_se": {
            "campo": "A.como_chegou",
            "operador": "=",
            "valor": "outro"
          }
        }
      ]
    },
    {
      "id": "B",
      "titulo": "Dados da entrevista",
      "campos": [
        {
          "id": "data_da_entrevista",
          "tipo": "data",
          "rotulo": "Data da entrevista"
        },
        {
          "id": "hora_de_inicio",
          "tipo": "hora",
          "rotulo": "Hora de início",
          "preenchimento": "ao_abrir",
          "ajuda": "Preenchida automaticamente, editável."
        },
        {
          "id": "hora_de_termino",
          "tipo": "hora",
          "rotulo": "Hora de término",
          "preenchimento": "ao_concluir",
          "ajuda": "Preenchida automaticamente, editável."
        },
        {
          "id": "data_provavel_do_parto",
          "tipo": "data",
          "rotulo": "Data provável do parto"
        },
        {
          "id": "local_maternidade",
          "tipo": "texto",
          "rotulo": "Local (maternidade)"
        },
        {
          "id": "idade_gestacional_atual",
          "tipo": "automatico",
          "origem": "idade_gestacional_calculada",
          "rotulo": "Idade gestacional atual (semanas e dias)",
          "ajuda": "Calculada da data provável do parto e da data da entrevista. Não é gravada."
        },
        {
          "id": "percentil",
          "tipo": "numero",
          "rotulo": "Percentil"
        },
        {
          "id": "ganho_de_peso",
          "tipo": "numero",
          "rotulo": "Ganho de peso"
        },
        {
          "id": "tipo_de_parto_esperado",
          "tipo": "opcao_unica",
          "rotulo": "Tipo de parto esperado",
          "opcoes": [
            {
              "valor": "vaginal",
              "rotulo": "Vaginal"
            },
            {
              "valor": "cesarea",
              "rotulo": "Cesárea"
            }
          ]
        },
        {
          "id": "data_do_parto_agendado",
          "tipo": "data",
          "rotulo": "Data do parto agendado"
        },
        {
          "id": "ila",
          "tipo": "opcao_unica",
          "rotulo": "ILA",
          "opcoes": [
            {
              "valor": "normal",
              "rotulo": "Normal"
            },
            {
              "valor": "diminuido",
              "rotulo": "Diminuído"
            },
            {
              "valor": "aumentado",
              "rotulo": "Aumentado"
            }
          ]
        },
        {
          "id": "coletador",
          "tipo": "automatico",
          "origem": "login",
          "rotulo": "Coletador"
        }
      ]
    },
    {
      "id": "C",
      "titulo": "Identificação",
      "campos": [
        {
          "id": "nome_da_gestante",
          "tipo": "texto",
          "rotulo": "Nome da gestante"
        },
        {
          "id": "idade_da_gestante",
          "tipo": "numero",
          "rotulo": "Idade da gestante",
          "unidade": "anos"
        },
        {
          "id": "ocupacao_da_gestante",
          "tipo": "texto",
          "rotulo": "Ocupação da gestante"
        },
        {
          "id": "nome_do_companheiro",
          "tipo": "texto",
          "rotulo": "Nome do companheiro"
        },
        {
          "id": "idade_do_companheiro",
          "tipo": "numero",
          "rotulo": "Idade do companheiro",
          "unidade": "anos"
        },
        {
          "id": "ocupacao_do_companheiro",
          "tipo": "texto",
          "rotulo": "Ocupação do companheiro"
        },
        {
          "id": "gestacao_planejada",
          "tipo": "sim_nao",
          "rotulo": "Gestação planejada"
        },
        {
          "id": "sexo_do_bebe",
          "tipo": "texto",
          "rotulo": "Sexo do bebê"
        },
        {
          "id": "nome_do_bebe",
          "tipo": "texto",
          "rotulo": "Nome do bebê"
        },
        {
          "id": "crenca_religiosa",
          "tipo": "texto",
          "rotulo": "Crença religiosa"
        },
        {
          "id": "situacao_conjugal",
          "tipo": "opcao_unica",
          "rotulo": "Situação conjugal",
          "opcoes": [
            {
              "valor": "solteira",
              "rotulo": "Solteira"
            },
            {
              "valor": "casada",
              "rotulo": "Casada, civil e/ou religioso"
            },
            {
              "valor": "uniao_estavel",
              "rotulo": "União estável ou vive em união"
            }
          ]
        },
        {
          "id": "escolaridade",
          "tipo": "opcao_unica",
          "rotulo": "Escolaridade",
          "opcoes": [
            {
              "valor": "sem_instrucao",
              "rotulo": "Sem instrução ou menos de 1 ano"
            },
            {
              "valor": "fundamental_incompleto",
              "rotulo": "Fundamental incompleto"
            },
            {
              "valor": "fundamental_completo",
              "rotulo": "Fundamental completo"
            },
            {
              "valor": "medio_incompleto",
              "rotulo": "Médio incompleto"
            },
            {
              "valor": "medio_completo",
              "rotulo": "Médio completo"
            },
            {
              "valor": "superior_incompleto",
              "rotulo": "Superior incompleto"
            },
            {
              "valor": "superior_completo",
              "rotulo": "Superior completo"
            }
          ]
        },
        {
          "id": "ocupacao",
          "tipo": "opcao_unica",
          "rotulo": "Ocupação",
          "opcoes": [
            {
              "valor": "autonoma",
              "rotulo": "Autônoma"
            },
            {
              "valor": "empregadora",
              "rotulo": "Empregadora"
            },
            {
              "valor": "empregada",
              "rotulo": "Empregada"
            }
          ]
        },
        {
          "id": "endereco_completo",
          "tipo": "texto_longo",
          "rotulo": "Endereço completo"
        },
        {
          "id": "telefone_da_gestante",
          "tipo": "texto",
          "rotulo": "Telefone da gestante",
          "teclado": "telefone"
        },
        {
          "id": "telefone_do_acompanhante",
          "tipo": "texto",
          "rotulo": "Telefone do acompanhante",
          "teclado": "telefone"
        }
      ]
    },
    {
      "id": "D",
      "titulo": "História obstétrica",
      "campos": [
        {
          "id": "gestacoes_anteriores",
          "tipo": "opcao_unica",
          "rotulo": "Gestações anteriores",
          "opcoes": [
            {
              "valor": "nenhuma",
              "rotulo": "Nenhuma"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "filhos_vivos",
          "tipo": "opcao_unica",
          "rotulo": "Filhos vivos",
          "opcoes": [
            {
              "valor": "nenhum",
              "rotulo": "Nenhum"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "partos_vaginais_anteriores",
          "tipo": "opcao_unica",
          "rotulo": "Partos vaginais anteriores",
          "opcoes": [
            {
              "valor": "nenhum",
              "rotulo": "Nenhum"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "cesareas_anteriores",
          "tipo": "opcao_unica",
          "rotulo": "Cesáreas anteriores",
          "opcoes": [
            {
              "valor": "nenhuma",
              "rotulo": "Nenhuma"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "consultas_de_prenatal",
          "tipo": "opcao_unica",
          "rotulo": "Número de consultas de pré-natal",
          "opcoes": [
            {
              "valor": "menos_de_6",
              "rotulo": "Menos de 6"
            },
            {
              "valor": "seis_ou_mais",
              "rotulo": "Seis ou mais"
            }
          ]
        },
        {
          "id": "intercorrencias_gestacao_atual",
          "tipo": "texto",
          "rotulo": "Intercorrências na gestação atual"
        },
        {
          "id": "orientacao_amamentacao_prenatal",
          "tipo": "sim_nao_texto",
          "rotulo": "Orientação sobre amamentação no pré-natal",
          "rotulo_texto": "Detalhe"
        }
      ]
    },
    {
      "id": "E",
      "titulo": "História de amamentação",
      "campos": [
        {
          "id": "amamentou_anteriormente",
          "tipo": "opcao_unica",
          "rotulo": "Amamentou anteriormente",
          "opcoes": [
            {
              "valor": "sim",
              "rotulo": "Sim"
            },
            {
              "valor": "nao",
              "rotulo": "Não"
            },
            {
              "valor": "nao_se_aplica",
              "rotulo": "Não se aplica"
            }
          ]
        },
        {
          "id": "numero_de_filhos_amamentados",
          "tipo": "opcao_unica",
          "rotulo": "Número de filhos amamentados",
          "opcoes": [
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ],
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        },
        {
          "id": "maior_tempo_de_amamentacao",
          "tipo": "opcao_unica",
          "rotulo": "Maior tempo de amamentação",
          "opcoes": [
            {
              "valor": "menos_de_1_mes",
              "rotulo": "Menos de 1 mês"
            },
            {
              "valor": "de_2_a_3_meses",
              "rotulo": "2 a 3 meses"
            },
            {
              "valor": "de_4_a_6_meses",
              "rotulo": "4 a 6 meses"
            },
            {
              "valor": "de_7_meses_a_1_ano",
              "rotulo": "7 meses a 1 ano"
            },
            {
              "valor": "mais_de_1_ano",
              "rotulo": "Mais de 1 ano"
            }
          ],
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        },
        {
          "id": "dor_lesao_mamilar_anterior",
          "tipo": "sim_nao",
          "rotulo": "Dor ou lesão mamilar em amamentação anterior",
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        },
        {
          "id": "motivo_do_desmame",
          "tipo": "opcao_unica",
          "rotulo": "Motivo do desmame",
          "opcoes": [
            {
              "valor": "dor_ou_lesao_mamilar",
              "rotulo": "Dor ou lesão mamilar"
            },
            {
              "valor": "naturalmente",
              "rotulo": "Naturalmente"
            },
            {
              "valor": "contexto_ou_desejo",
              "rotulo": "Contexto ou desejo"
            },
            {
              "valor": "indesejado_ou_insucesso",
              "rotulo": "Indesejado ou insucesso da amamentação"
            }
          ],
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        }
      ]
    },
    {
      "id": "F",
      "titulo": "Expectativas",
      "ajuda": "Texto livre.",
      "campos": [
        {
          "id": "sobre_amamentacao",
          "tipo": "texto_longo",
          "rotulo": "O que pensam e sabem sobre amamentação"
        },
        {
          "id": "disponibilidade_para_o_processo",
          "tipo": "texto_longo",
          "rotulo": "Disponibilidade para o processo"
        },
        {
          "id": "o_que_motiva_a_amamentar",
          "tipo": "texto_longo",
          "rotulo": "O que motiva a amamentar"
        },
        {
          "id": "sobre_o_puerperio",
          "tipo": "texto_longo",
          "rotulo": "O que sabem sobre o puerpério"
        },
        {
          "id": "medos_e_receios",
          "tipo": "texto_longo",
          "rotulo": "Medos e receios"
        },
        {
          "id": "ajuda_prevista",
          "tipo": "texto_longo",
          "rotulo": "Ajuda prevista e de quem"
        },
        {
          "id": "expectativas_primeira_semana",
          "tipo": "texto_longo",
          "rotulo": "Expectativas para a primeira semana"
        },
        {
          "id": "o_que_esperam_do_cuidado",
          "tipo": "texto_longo",
          "rotulo": "O que esperam do cuidado"
        }
      ]
    },
    {
      "id": "G",
      "titulo": "Temas essenciais abordados",
      "campos": [
        {
          "id": "temas_abordados",
          "tipo": "multipla",
          "rotulo": "Temas essenciais abordados",
          "opcoes": [
            {
              "valor": "golden_hour",
              "rotulo": "Golden Hour"
            },
            {
              "valor": "apojadura",
              "rotulo": "Apojadura"
            },
            {
              "valor": "complemento",
              "rotulo": "Complemento"
            },
            {
              "valor": "chupeta_e_mamadeira",
              "rotulo": "Chupeta e mamadeira"
            },
            {
              "valor": "beneficios_leite_materno",
              "rotulo": "Benefícios do leite materno e malefícios do leite de vaca"
            },
            {
              "valor": "aviso_do_nascimento",
              "rotulo": "Necessidade de aviso do nascimento"
            }
          ]
        }
      ]
    },
    {
      "id": "H",
      "titulo": "Médicos e preferências",
      "campos": [
        {
          "id": "nome_do_obstetra",
          "tipo": "texto",
          "rotulo": "Nome do obstetra",
          "destino": "medico.obstetra"
        },
        {
          "id": "telefone_do_obstetra",
          "tipo": "texto",
          "rotulo": "Telefone do obstetra",
          "teclado": "telefone",
          "destino": "medico.obstetra"
        },
        {
          "id": "nome_do_pediatra",
          "tipo": "texto",
          "rotulo": "Nome do pediatra",
          "destino": "medico.pediatra",
          "ajuda": "Opcional aqui, obrigatório no último dia."
        },
        {
          "id": "telefone_do_pediatra",
          "tipo": "texto",
          "rotulo": "Telefone do pediatra",
          "teclado": "telefone",
          "destino": "medico.pediatra",
          "ajuda": "Opcional aqui, obrigatório no último dia."
        },
        {
          "id": "recomendacoes_pedidos_especiais",
          "tipo": "texto_longo",
          "rotulo": "Recomendações ou pedidos especiais",
          "destino": "consulta_prenatal.plano_cuidado"
        },
        {
          "id": "preferencia_de_periodo",
          "tipo": "multipla",
          "rotulo": "Preferência de período em ordem",
          "opcoes": [
            {
              "valor": "manha",
              "rotulo": "Manhã"
            },
            {
              "valor": "tarde",
              "rotulo": "Tarde"
            },
            {
              "valor": "noite_avaliar",
              "rotulo": "Noite"
            }
          ],
          "ordenada": true,
          "destino": "consulta_prenatal.periodo_preferido"
        }
      ]
    }
  ]
}$instrumento$::jsonb, false)
on conflict (codigo, versao) do nothing;
