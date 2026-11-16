-- 0084_etiquetas_coordenacao.sql
--
-- R6c, Revisão 2 da interface (reunião de 10/11/2026), ação 8. PRD v4.8
-- [R6c]: 7.2, 13 e O-24.
--
-- A coluna única "Aguardando assinatura e pagamento" mostra no cartão
-- "Contrato assinado" ou "Assinatura pendente" e "Pagamento confirmado" ou
-- "Pagamento pendente". A 0071b negava essas etiquetas à coordenação, porque
-- o PRD 13 nega a ela contrato e cobrança. Na ata a coordenação pediu para ver
-- o que falta ("melhor deixar discriminado o que está faltando"). Caminho
-- conservador: a coordenação passa a receber SÓ o estado, dois sim ou não por
-- família, e nada do contrato nem da cobrança (sem valor, forma de pagamento,
-- parcelas, link, documento, data ou nome). Contrato e cobrança continuam sem
-- leitura para a coordenação em qualquer outra função e tabela.
--
-- Recria api.pipeline_pendencias(uuid[]) com a mesma forma de devolução da
-- 0071b e o papel coordenacao a mais. AAL2 continua exigido (a coordenação já
-- trabalha só com MFA). Idempotente: create or replace.

create or replace function api.pipeline_pendencias(familias uuid[])
  returns table (
    familia_id           uuid,
    contrato_assinado    boolean,
    pagamento_confirmado boolean
  )
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'financeiro', 'diretoria']::public.papel_usuario[], true);

  return query
    select k.familia_id,
           k.status = 'assinado',
           exists (select 1 from public.cobranca c where c.contrato_id = k.id and c.status = 'paga')
    from (
      select distinct on (k0.familia_id) k0.id, k0.familia_id, k0.status
      from public.contrato k0
      where k0.familia_id = any (pipeline_pendencias.familias)
        and k0.status <> 'cancelado'
      order by k0.familia_id, k0.criado_em desc, k0.id desc
    ) k;
end;
$$;
comment on function api.pipeline_pendencias(uuid[]) is '[0071b, 0084] Para as etiquetas do cartão na coluna "Aguardando assinatura e pagamento" (PRD 7.2): por família, se o contrato vigente está assinado e se há cobrança paga. Só os dois booleanos, sem valor, forma de pagamento, parcelas, link nem documento. Comercial, coordenação, financeiro e diretoria, AAL2. A coordenação recebe só o estado (PRD 13 [v4.8, R6c]); contrato e cobrança continuam sem leitura para ela em qualquer outro lugar.';
revoke execute on function api.pipeline_pendencias(uuid[]) from public, anon, service_role;
grant execute on function api.pipeline_pendencias(uuid[]) to authenticated;
