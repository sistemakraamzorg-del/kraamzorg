-- =============================================================================
-- 0115_equipe_fora_do_marketing.sql · PRD D-40 (item 4)
--
-- Depende da 0114. O contato marcado como equipe ou parceiro deixa de contar
-- como lead nos relatórios de marketing:
--
--   1. View familia_elegivel_marketing: a família ligada a uma conversa
--      classificada como enfermeira, prestador, fornecedor, parceiro_medico,
--      candidata ou consultorio sai da view. É o único ponto de leitura de
--      api.marketing_leads_por_origem, api.marketing_funil e
--      api.marketing_exportar (PRD 6.9), então os três mudam juntos. As
--      mesmas colunas, na mesma ordem, e continua security_invoker.
--   2. api.marketing_relatorio lê a tabela familia (financeiro, comercial e
--      diretoria veem mais que o marketing) e por isso leva o mesmo filtro,
--      só na contagem de leads. A receita paga não muda. É a definição viva
--      do banco, com um único trecho a mais.
--
-- A família continua cadastrada, na etapa em que estava; sai da conta, não do
-- sistema. Voltar para leads (api.voltar_para_leads) a devolve às contas.
-- =============================================================================

-- --- 1. a view ---------------------------------------------------------------------
create or replace view public.familia_elegivel_marketing with (security_invoker = true) as
  select f.id, f.nome_exibicao, f.cidade_id, f.regiao_id, f.dpp, f.gemelar, f.primeira_gestacao, f.origem, f.codigo_origem, f.utm,
         f.indicacao_medico_id, f.indicacao_familia_id, f.criado_em
  from public.familia f
  where f.estado_sensivel = 'normal' and f.nao_contatar = false and f.mesclada_em_id is null
    and not exists (
      select 1 from public.conversa c
      where c.familia_id = f.id
        and c.classificacao in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio'));
comment on view public.familia_elegivel_marketing is '[v4.2] Toda exportação de marketing lê desta view, nunca da tabela familia (PRD 6.9, 13). Colunas explícitas: historico_sensivel, estado_sensivel_motivo, nao_contatar_motivo, endereco_atendimento e bairro ficam de fora de propósito. [0115, D-40] Família de contato marcado como equipe ou parceiro fica de fora.';

-- --- 2. relatório de marketing -------------------------------------------------------
CREATE OR REPLACE FUNCTION api.marketing_relatorio(desde date DEFAULT NULL::date, ate date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_ve     boolean := privado.tem_papel('diretoria') or privado.tem_papel('financeiro');
  v_todas  boolean := privado.tem_papel('diretoria') or privado.tem_papel('financeiro') or privado.tem_papel('comercial');
  v_mes_a  date := pg_catalog.date_trunc('month', marketing_relatorio.desde)::date;
  v_mes_b  date := pg_catalog.date_trunc('month', marketing_relatorio.ate)::date;
  v_res    jsonb;
begin
  perform privado.autorizar(array['marketing', 'diretoria', 'financeiro']::public.papel_usuario[], false);
  if not v_ve and privado.tem_papel('marketing') then
    v_ve := coalesce((privado.venda_parametro('marketing') ->> 've_receita')::boolean, false);
  end if;

  with lead as (
    select f.id, f.origem, f.codigo_origem as codigo,
           coalesce(o.qualificado, false) as qualificado, coalesce(o.ganho, false) as ganho
    from public.familia f
    left join lateral (
      select pg_catalog.bool_or(op.estagio_p2 is not null
                                or op.estagio_p1 in ('qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada')) as qualificado,
             pg_catalog.bool_or(op.estagio_p2 is not null
                                and op.estagio_p2 not in ('proposta_enviada', 'em_negociacao', 'perdido', 'cancelado', 'distrato')) as ganho
      from public.oportunidade op where op.familia_id = f.id
    ) o on true
    where f.mesclada_em_id is null
      -- [0115, D-40] contato marcado como equipe ou parceiro não é lead
      and not exists (select 1 from public.conversa c
                      where c.familia_id = f.id
                        and c.classificacao in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio'))
      and (v_todas or (f.estado_sensivel = 'normal' and not f.nao_contatar))
      and (marketing_relatorio.desde is null or (f.criado_em at time zone 'America/Sao_Paulo')::date >= marketing_relatorio.desde)
      and (marketing_relatorio.ate is null or (f.criado_em at time zone 'America/Sao_Paulo')::date <= marketing_relatorio.ate)
  ),
  pago as (
    select f.origem, f.codigo_origem as codigo, k.id as contrato_id, c.valor_pago_centavos as valor
    from public.cobranca c
    join public.contrato k on k.id = c.contrato_id
    join public.familia f on f.id = k.familia_id
    where c.status = 'paga' and c.valor_pago_centavos is not null and c.pago_em is not null
      and f.mesclada_em_id is null
      and (v_todas or (f.estado_sensivel = 'normal' and not f.nao_contatar))
      and (marketing_relatorio.desde is null or (c.pago_em at time zone 'America/Sao_Paulo')::date >= marketing_relatorio.desde)
      and (marketing_relatorio.ate is null or (c.pago_em at time zone 'America/Sao_Paulo')::date <= marketing_relatorio.ate)
  ),
  custo as (
    select k.id as canal_id, k.origem, k.codigo, pg_catalog.sum(cc.valor_centavos)::bigint as valor
    from privado.custo_canal cc
    join privado.canal_captacao k on k.id = cc.canal_id
    where (v_mes_a is null or cc.mes >= v_mes_a) and (v_mes_b is null or cc.mes <= v_mes_b)
    group by k.id, k.origem, k.codigo
  ),
  origens as (
    select l.origem from lead l union select p.origem from pago p union select c.origem from custo c
  ),
  por_origem as (
    select coalesce(pg_catalog.jsonb_agg(x.j order by x.ordem), '[]'::jsonb) as j
    from (
      select o.origem::text as ordem,
             pg_catalog.jsonb_build_object(
               'origem', o.origem::text,
               'leads', (select pg_catalog.count(*) from lead l where l.origem = o.origem),
               'qualificados', (select pg_catalog.count(*) from lead l where l.origem = o.origem and l.qualificado),
               'ganhos', (select pg_catalog.count(*) from lead l where l.origem = o.origem and l.ganho),
               'contratos_pagos', case when v_ve then (select pg_catalog.count(distinct p.contrato_id) from pago p where p.origem = o.origem) end,
               'receita_centavos', case when v_ve then (select coalesce(pg_catalog.sum(p.valor), 0) from pago p where p.origem = o.origem) end,
               'custo_centavos', case when v_ve then (select coalesce(pg_catalog.sum(c.valor), 0) from custo c where c.origem = o.origem) end
             ) as j
      from origens o
    ) x
  ),
  por_canal as (
    select coalesce(pg_catalog.jsonb_agg(x.j order by x.ordem), '[]'::jsonb) as j
    from (
      select k.nome || k.codigo as ordem,
             pg_catalog.jsonb_build_object(
               'canal_id', k.id, 'codigo', k.codigo, 'nome', k.nome, 'origem', k.origem::text, 'ativo', k.ativo,
               'leads', (select pg_catalog.count(*) from lead l where l.codigo = k.codigo),
               'qualificados', (select pg_catalog.count(*) from lead l where l.codigo = k.codigo and l.qualificado),
               'ganhos', (select pg_catalog.count(*) from lead l where l.codigo = k.codigo and l.ganho),
               'contratos_pagos', case when v_ve then (select pg_catalog.count(distinct p.contrato_id) from pago p where p.codigo = k.codigo) end,
               'receita_centavos', case when v_ve then (select coalesce(pg_catalog.sum(p.valor), 0) from pago p where p.codigo = k.codigo) end,
               'custo_centavos', case when v_ve then (select coalesce(pg_catalog.sum(c.valor), 0) from custo c where c.canal_id = k.id) end
             ) as j
      from privado.canal_captacao k
    ) x
  ),
  total as (
    select pg_catalog.jsonb_build_object(
      'leads', (select pg_catalog.count(*) from lead),
      'qualificados', (select pg_catalog.count(*) from lead l where l.qualificado),
      'ganhos', (select pg_catalog.count(*) from lead l where l.ganho),
      'contratos_pagos', case when v_ve then (select pg_catalog.count(distinct p.contrato_id) from pago p) end,
      'receita_centavos', case when v_ve then (select coalesce(pg_catalog.sum(p.valor), 0) from pago p) end,
      'custo_centavos', case when v_ve then (select coalesce(pg_catalog.sum(c.valor), 0) from custo c) end) as j
  )
  select pg_catalog.jsonb_build_object(
           'desde', marketing_relatorio.desde, 'ate', marketing_relatorio.ate,
           've_valores', v_ve, 'so_elegiveis', not v_todas,
           'por_origem', po.j, 'por_canal', pc.j, 'total', t.j)
    into v_res
  from por_origem po, por_canal pc, total t;
  return v_res;
end;
$function$;
