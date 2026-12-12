-- =============================================================================
-- 0106_contrato_forma_pagamento.sql · [v5 6.1, D-38] Forma de pagamento antes do contrato
--
-- A forma de pagamento (Pix à vista ou cartão) muda o valor escrito no
-- contrato, então é definida antes de o contrato ser gerado:
--   escolhe a forma -> gera o contrato com o valor certo -> Autentique ->
--   link de pagamento da mesma forma.
--
-- No pedido de venda (ficha, 0051) isso já valia: a família escolhe a forma na
-- ficha, o comercial revisa e aprova (api.aprovar_pedido_venda recusa sem
-- forma) e api.dados_para_contrato recusa sem aprovação. A cobrança e o link
-- saem do mesmo contrato (valor com o desconto da forma, parcelas da forma).
--
-- Faltava o caminho da proposta (0018/0050, contrato.ficha = false): o
-- formulário chegava e "Gerar o contrato" saía com forma_pagamento nula; o PDF
-- deduzia a forma pelas parcelas. Agora todo contrato passa pela mesma porta:
-- formulário recebido -> revisão do pedido (forma) -> aprovação -> contrato.
--
--   1. privado.contrato_etapa: aguardando_aprovacao para qualquer contrato
--      com o formulário recebido e sem aprovação (não só os da ficha).
--   2. api.dados_para_contrato: recusa sem aprovação e sem forma também fora
--      da ficha. Contrato da proposta que já estava gerado antes desta
--      migration (status gerado) continua podendo ser refeito e enviado.
--
-- Nenhuma tabela nem coluna nova. Corpos copiados da 0051 e da 0065.
-- =============================================================================

create or replace function privado.contrato_etapa(p_k public.contrato) returns text
  language sql
  stable
  set search_path = ''
  as $$
  select case
           when p_k.id is null then 'sem_proposta'
           when p_k.status = 'rascunho' then 'sem_formulario'
           when p_k.status = 'aguardando_dados' and p_k.formulario_token_hash is not null
                and p_k.formulario_expira_em > pg_catalog.now() then 'aguardando_dados'
           when p_k.status = 'aguardando_dados' and p_k.formulario_token_hash is not null then 'formulario_vencido'
           when p_k.status = 'aguardando_dados' and (p_k.aprovado_em is null or p_k.forma_pagamento is null)
             then 'aguardando_aprovacao'
           when p_k.status = 'aguardando_dados' then 'pronto_para_gerar'
           when p_k.status = 'gerado' and p_k.enviado_em is not null and p_k.autentique_doc_id is null then 'envio_em_andamento'
           when p_k.status = 'gerado' then 'gerado'
           when p_k.status = 'enviado' then 'aguardando_assinatura'
           when p_k.status = 'assinado' then 'assinado'
           else p_k.status::text
         end
$$;
comment on function privado.contrato_etapa(public.contrato) is '[P31; ficha 0051; 0106] Etapa do contrato para a tela: sem_proposta, sem_formulario, aguardando_dados, formulario_vencido, aguardando_aprovacao (formulário recebido, pedido sem forma de pagamento ou sem aprovação, da ficha ou da proposta), pronto_para_gerar, gerado, envio_em_andamento, aguardando_assinatura, assinado. Sem grant.';

create or replace function api.dados_para_contrato(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k       public.contrato;
  v_f       public.familia;
  v_o       public.oportunidade;
  v_pv      public.pacote_versao;
  v_pa      public.pacote;
  v_g       public.pessoa;
  v_gd      public.pessoa_dados_contrato;
  v_p       public.pessoa;
  v_pd      public.pessoa_dados_contrato;
  v_t       public.pessoa;
  v_modelo  jsonb := privado.venda_parametro('contrato_modelo');
  v_kz      jsonb := privado.venda_parametro('contrato_kraamzorg');
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);

  select k.* into v_k from public.contrato k where k.id = dados_para_contrato.contrato_id;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.status not in ('aguardando_dados', 'gerado') or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('formulario_pendente');
  end if;
  if v_k.enviado_em is not null then
    perform privado.venda_recusar('contrato_ja_enviado');
  end if;
  -- [0106, v5 6.1] A forma de pagamento vem antes do contrato, em todo caminho:
  -- a aprovação do pedido (que exige a forma) é a porta. Só o contrato da
  -- proposta que já estava gerado antes desta regra segue sem ela.
  if v_k.ficha or v_k.status = 'aguardando_dados' then
    if v_k.aprovado_em is null then
      perform privado.venda_recusar('pedido_sem_aprovacao');
    end if;
    if v_k.forma_pagamento is null then
      perform privado.venda_recusar('pedido_sem_forma');
    end if;
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;
  if v_modelo is null or pg_catalog.jsonb_typeof(v_modelo -> 'clausulas') <> 'array' then
    perform privado.venda_recusar('modelo_sem_cadastro');
  end if;

  v_o := privado.venda_oportunidade(v_f.id);
  select pv.* into v_pv from public.pacote_versao pv where pv.id = v_k.pacote_versao_id;
  select pa.* into v_pa from public.pacote pa where pa.id = v_pv.pacote_id;

  select p.* into v_g from public.pessoa p where p.id = v_k.contratante_pessoa_id;
  select d.* into v_gd from public.pessoa_dados_contrato d where d.pessoa_id = v_g.id;
  if v_g.id is null or v_gd.cpf is null or v_gd.data_nascimento is null or v_gd.endereco_residencial is null
     or v_g.email is null then
    perform privado.venda_recusar('dados_incompletos');
  end if;
  if v_k.pagador_pessoa_id is not null then
    select p.* into v_p from public.pessoa p where p.id = v_k.pagador_pessoa_id;
    select d.* into v_pd from public.pessoa_dados_contrato d where d.pessoa_id = v_p.id;
    if v_pd.cpf is null or v_pd.endereco_residencial is null then
      perform privado.venda_recusar('dados_incompletos');
    end if;
  end if;
  if v_k.testemunha_pessoa_id is not null then
    select p.* into v_t from public.pessoa p where p.id = v_k.testemunha_pessoa_id;
  end if;

  perform privado.registrar_leitura('pessoa_dados_contrato', v_g.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  if v_p.id is not null then
    perform privado.registrar_leitura('pessoa_dados_contrato', v_p.id::text,
      pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  end if;

  return pg_catalog.jsonb_build_object(
    'contrato', pg_catalog.jsonb_build_object(
      'id', v_k.id,
      'variante', case when v_o.para_quem = 'presente' then 'presente' else 'completa' end,
      'modelo', coalesce(v_k.modelo, case when v_pa.gemelar then 'gemelar' else 'padrao' end),
      'forma_pagamento', v_k.forma_pagamento,
      'condicoes_especiais', v_k.condicoes_especiais,
      'clausulas_alteradas', v_k.clausulas_alteradas,
      'valor_centavos', v_k.valor_centavos,
      'taxa_centavos', v_k.taxa_deslocamento_centavos,
      'desconto_centavos', v_k.desconto_centavos,
      'parcelas', v_k.parcelas,
      'conta', privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas),
      'parcelas_max_sem_juros', v_pv.parcelas_max_sem_juros),
    'pacote', pg_catalog.jsonb_build_object('nome', v_pa.nome, 'linha', v_pa.linha, 'dias', v_pa.dias,
      'gemelar', v_pa.gemelar, 'horas_por_visita', v_pv.horas_por_visita),
    'familia', pg_catalog.jsonb_build_object('id', v_f.id, 'endereco_atendimento', v_f.endereco_atendimento),
    'contratante', pg_catalog.jsonb_build_object('nome', v_g.nome, 'email', v_g.email, 'cpf', v_gd.cpf,
      'data_nascimento', v_gd.data_nascimento, 'endereco', v_gd.endereco_residencial,
      'estado_civil', v_gd.estado_civil, 'profissao', v_gd.profissao),
    'pagador', case when v_p.id is not null then pg_catalog.jsonb_build_object('nome', v_p.nome, 'email', v_p.email,
      'cpf', v_pd.cpf, 'endereco', v_pd.endereco_residencial) end,
    'testemunha', case when v_t.id is not null then pg_catalog.jsonb_build_object('nome', v_t.nome, 'email', v_t.email) end,
    'modelo', v_modelo,
    'kraamzorg', v_kz,
    'template_versao_atual', v_modelo ->> 'versao');
end;
$$;
comment on function api.dados_para_contrato(uuid) is '[P31 item 1; ficha 0051; 0065; 0106] Tudo o que o PDF do contrato imprime, com CPF e endereço completos, mais modelo (padrao, gemelar ou extensao), forma de pagamento, condições especiais, cláusulas alteradas só neste contrato, estado civil e profissão: só depois do formulário seguro recebido e do pedido aprovado com a forma de pagamento escolhida (venda:pedido_sem_aprovacao, venda:pedido_sem_forma; vale para a ficha e para a proposta), antes do envio, em família sem freio. Grava a leitura de pessoa_dados_contrato no log de auditoria. Comercial e diretoria, AAL2.';


-- =============================================================================
-- [v5 1.5, D-38] "Pacote" vira "plano" no que a família lê: o rótulo do valor
-- no contrato. A chave do JSON (valores.pacote) e as tabelas pacote não mudam.
-- =============================================================================
update public.parametro p
   set valor = pg_catalog.jsonb_set(p.valor, '{valores,pacote}', '"Valor do plano"'::jsonb)
 where p.chave = 'contrato_modelo'
   and p.valor #>> '{valores,pacote}' = 'Valor do pacote';
