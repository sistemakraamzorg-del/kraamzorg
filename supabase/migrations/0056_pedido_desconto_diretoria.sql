-- =============================================================================
-- 0056_pedido_desconto_diretoria.sql · ficha de pedido (0051), achado do
-- security-review de 29/10
--
-- A revisão do pedido deixa o comercial mudar taxa e desconto e aprovar o
-- próprio pedido. Pela regra da Revisão 1 (PRD 22.2 C-04 e 11.12, "condições
-- fora da tabela só com aprovação registrada"), só o Pix 5% é automático:
-- desconto manual pede a diretoria.
--
-- api.aprovar_pedido_venda passa a exigir a diretoria quando o pedido sai da
-- regra: desconto acima do que privado.ficha_condicao dá para a forma (Pix 5%,
-- cartão zero) ou taxa de deslocamento abaixo da tabela (privado.ficha_taxa
-- para a cidade e os dias do pacote). Dentro da regra, o comercial segue
-- aprovando sozinho. Recusa: venda:pedido_precisa_diretoria.
--
-- Mesma assinatura e mesmos grants da 0051 (create or replace os mantém).
-- =============================================================================

create or replace function api.aprovar_pedido_venda(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k     public.contrato;
  v_f     public.familia;
  v_pv    public.pacote_versao;
  v_dias  integer;
  v_cond  jsonb;
  v_fora  boolean;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select k.* into v_k from public.contrato k where k.id = aprovar_pedido_venda.contrato_id for update;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.aprovado_em is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id, 'ja_aprovado', true);
  end if;
  if v_k.status <> 'aguardando_dados' or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('pedido_fora_de_revisao', v_k.status::text);
  end if;
  if v_k.forma_pagamento is null then
    perform privado.venda_recusar('pedido_sem_forma');
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;

  -- [0056] Fora da regra (desconto acima do da forma ou taxa abaixo da tabela)
  -- só a diretoria aprova.
  select pv.* into v_pv from public.pacote_versao pv where pv.id = v_k.pacote_versao_id;
  select pa.dias into v_dias from public.pacote pa where pa.id = v_pv.pacote_id;
  v_cond := privado.ficha_condicao(v_k.valor_centavos, v_k.forma_pagamento, v_pv.parcelas_max_sem_juros);
  v_fora := coalesce(v_k.desconto_centavos, 0) > coalesce((v_cond ->> 'desconto_centavos')::integer, 0)
         or coalesce(v_k.taxa_deslocamento_centavos, 0) < privado.ficha_taxa(v_f.cidade_id, v_dias);
  if v_fora and not privado.tem_papel('diretoria') then
    perform privado.venda_recusar('pedido_precisa_diretoria');
  end if;

  update public.contrato k set aprovado_em = pg_catalog.now(), aprovado_por = auth.uid() where k.id = v_k.id;

  perform privado.venda_evento(v_k.familia_id, 'pedido', 'Pedido de venda aprovado',
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'fora_da_regra', v_fora));
  perform privado.venda_log('pedido_aprovado', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('total_centavos',
      (privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas) ->> 'total_centavos')::integer,
      'fora_da_regra', v_fora));
  return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id, 'ja_aprovado', false);
end;
$$;
comment on function api.aprovar_pedido_venda(uuid) is '[ficha, 0056] Aprova o pedido revisado (contrato.aprovado_em e aprovado_por): só com a ficha recebida, com forma escolhida, antes de gerar o contrato, em família sem freio. Dentro da regra (desconto da forma, taxa da tabela) o comercial aprova; fora dela (desconto maior ou taxa menor) só a diretoria (venda:pedido_precisa_diretoria, PRD C-04 e 11.12). Idempotente. Comercial ou diretoria, AAL2.';
