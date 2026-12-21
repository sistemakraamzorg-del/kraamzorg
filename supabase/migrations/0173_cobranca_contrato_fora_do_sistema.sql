-- =============================================================================
-- 0173_cobranca_contrato_fora_do_sistema.sql · decisão do Gabriel 21/12
--
-- Contrato assinado fora do sistema (venda antiga importada, 0161/0169) já foi
-- pago por fora: não gera cobrança.
--   1. privado.cobranca_gerar recusa com venda:contrato_assinado_fora_do_sistema
--      (cobre api.gerar_cobranca, api.pedido_cobranca e o webhook de assinatura).
--   2. api.contrato_situacao devolve contrato.assinado_fora_do_sistema para a
--      tela esconder o botão "Gerar a cobrança".
-- Contrato pago e assinado no sistema já não mostra o botão (a cobrança paga
-- existe) e cobranca_gerar devolve a cobrança existente sem criar outra.
-- Não muda dados, grants nem comentários (create or replace).
-- Volta: 1) app antigo; 2) voltas/0173_volta.sql (definições de antes).
-- =============================================================================
begin;

CREATE OR REPLACE FUNCTION privado.cobranca_gerar(p_contrato_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_k      public.contrato;
  v_id     uuid;
  v_status public.status_cobranca;
  v_conta  jsonb;
  v_dias   numeric;
  v_hoje   date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
begin
  select k.* into v_k from public.contrato k where k.id = p_contrato_id for update;
  if not found or not (v_k.status = 'assinado'
                       or (v_k.aprovado_em is not null and v_k.status in ('gerado', 'enviado'))) then
    perform privado.venda_recusar('contrato_nao_assinado');
  end if;
  -- [0173] venda antiga (assinada fora do sistema, já paga por fora): nunca
  -- nasce cobrança, nem pela tela nem por outro caminho
  if v_k.assinado_fora_do_sistema then
    perform privado.venda_recusar('contrato_assinado_fora_do_sistema');
  end if;

  select c.id, c.status into v_id, v_status from public.cobranca c
  where c.contrato_id = v_k.id and c.status in ('aberta', 'vencida', 'paga')
  order by c.parcela, c.criado_em limit 1;
  if v_id is not null then
    -- a cobrança nasceu antes da assinatura: assinado agora, o P2 anda e, se
    -- já foi paga, a venda se realiza aqui
    if v_k.status = 'assinado'
       and privado.venda_andar_p2(v_k.familia_id, 'assinado', 'cobranca_gerada', 'Cobrança gerada')
       and v_status = 'paga' then
      perform privado.venda_realizada(v_id, 'assinatura', true);
    end if;
    return v_id;
  end if;

  v_dias := privado.venda_numero('cobranca', 'vencimento_dias');
  if v_dias is null or v_dias < 0 then
    perform privado.venda_recusar('cobranca_sem_parametro');
  end if;

  v_conta := privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, 1);
  v_id := extensions.gen_random_uuid();
  insert into public.cobranca (id, criado_por, contrato_id, parcela, valor_centavos, vencimento, external_id, provider, status)
  values (v_id, auth.uid(), v_k.id, 1, (v_conta ->> 'total_centavos')::integer, v_hoje + v_dias::integer,
          v_id::text, 'infinitepay', 'aberta');

  perform privado.venda_andar_p2(v_k.familia_id, 'assinado', 'cobranca_gerada', 'Cobrança gerada');
  perform privado.venda_evento(v_k.familia_id, 'cobranca',
    'Cobrança gerada: ' || privado.formatar_reais((v_conta ->> 'total_centavos')::bigint),
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'cobranca_id', v_id,
                                  'valor_centavos', (v_conta ->> 'total_centavos')::integer));
  perform privado.venda_log('cobranca_gerada', 'cobranca', v_id::text, null,
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'valor_centavos', (v_conta ->> 'total_centavos')::integer,
                                  'vencimento', v_hoje + v_dias::integer, 'antes_da_assinatura', v_k.status <> 'assinado'));
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION api.contrato_situacao(familia_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_f          public.familia;
  v_k          public.contrato;
  v_o          public.oportunidade;
  v_etapa      text;
  v_comercial  boolean := privado.tem_papel('comercial') or privado.tem_papel('diretoria');
  v_financeiro boolean := privado.tem_papel('financeiro') or privado.tem_papel('diretoria');
  v_sensivel   boolean;
  v_gestante   public.pessoa;
  v_test       public.pessoa;
  v_kz         jsonb := privado.venda_parametro('contrato_kraamzorg');
  v_modelo     jsonb := privado.venda_parametro('contrato_modelo');
  v_cobrancas  jsonb;
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'diretoria']::public.papel_usuario[], true);

  select f.* into v_f from public.familia f where f.id = contrato_situacao.familia_id;
  if not found then
    perform privado.venda_recusar('familia_inexistente');
  end if;
  v_k := privado.contrato_vivo(v_f.id);
  if not v_comercial and v_k.id is null then
    raise exception 'venda:sem_permissao financeiro só vê família com contrato (PRD 13)' using errcode = '42501';
  end if;
  v_o := privado.venda_oportunidade(v_f.id);
  v_etapa := privado.contrato_etapa(v_k);
  v_sensivel := v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar;

  if v_k.id is not null then
    select p.* into v_gestante from public.pessoa p where p.id = v_k.contratante_pessoa_id;
    select p.* into v_test from public.pessoa p where p.id = v_k.testemunha_pessoa_id;
    select coalesce(pg_catalog.jsonb_agg(
             case when v_financeiro then
               pg_catalog.jsonb_build_object('id', c.id, 'parcela', c.parcela, 'vencimento', c.vencimento,
                 'status', c.status, 'pago_em', c.pago_em, 'valor_centavos', c.valor_centavos,
                 'tem_link', c.link_pagamento is not null)
             else
               pg_catalog.jsonb_build_object('parcela', c.parcela, 'vencimento', c.vencimento,
                 'status', c.status, 'pago_em', c.pago_em)
             end order by c.parcela, c.criado_em), '[]'::jsonb)
      into v_cobrancas
    from public.cobranca c where c.contrato_id = v_k.id;
  end if;

  return pg_catalog.jsonb_build_object(
    'familia', pg_catalog.jsonb_build_object('id', v_f.id, 'nome', v_f.nome_exibicao,
      'estado_sensivel', v_f.estado_sensivel, 'nao_contatar', v_f.nao_contatar),
    'oportunidade', case when v_o.id is not null then pg_catalog.jsonb_build_object(
      'id', v_o.id, 'estagio_p2', v_o.estagio_p2, 'para_quem', v_o.para_quem) end,
    'contrato', case when v_k.id is not null then pg_catalog.jsonb_build_object(
      'id', v_k.id,
      'status', v_k.status,
      'etapa', v_etapa,
      'template_versao', v_k.template_versao,
      'variante', case when v_o.para_quem = 'presente' then 'presente' else 'completa' end,
      'conta', case when v_comercial or v_financeiro then
                 privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas) end,
      'pdf_gerado', v_k.pdf_path is not null,
      'formulario_recebido_em', case when privado.contrato_formulario_recebido(v_k) then v_k.formulario_expira_em end,
      'enviado_em', v_k.enviado_em,
      'assinado_em', v_k.assinado_em,
      'assinado_fora_do_sistema', v_k.assinado_fora_do_sistema) end,
    'assinantes', case when v_k.id is not null then pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('papel', 'gestante', 'nome', v_gestante.nome,
        'email', privado.venda_email_mascarado(v_gestante.email), 'tem_contato', v_gestante.email is not null or v_gestante.telefone_e164 is not null),
      pg_catalog.jsonb_build_object('papel', 'kraamzorg', 'nome', v_kz ->> 'signatario_nome',
        'email', privado.venda_email_mascarado(v_kz ->> 'signatario_email'), 'tem_contato', coalesce(v_kz ->> 'signatario_email', '') <> ''))
      || case when v_test.id is not null then pg_catalog.jsonb_build_array(
           pg_catalog.jsonb_build_object('papel', 'testemunha', 'nome', v_test.nome,
             'email', privado.venda_email_mascarado(v_test.email), 'tem_contato', v_test.email is not null or v_test.telefone_e164 is not null))
         else '[]'::jsonb end
      else '[]'::jsonb end,
    'modelo', pg_catalog.jsonb_build_object(
      'versao', v_modelo ->> 'versao', 'aprovado', coalesce((v_modelo ->> 'aprovado')::boolean, false)),
    'cobrancas', coalesce(v_cobrancas, '[]'::jsonb),
    'pode_gerar', v_comercial and not v_sensivel and v_etapa in ('pronto_para_gerar', 'gerado'),
    'pode_enviar', v_comercial and not v_sensivel and v_etapa = 'gerado',
    'pode_ver_cobranca', v_financeiro,
    'sensivel', v_sensivel);
end;
$function$;

commit;
