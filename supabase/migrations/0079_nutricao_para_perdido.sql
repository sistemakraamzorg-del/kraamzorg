-- =============================================================================
-- 0079_nutricao_para_perdido.sql
--
-- Revisão 2 da interface (reunião de 10/11/2026), ação 11 da ata, fechada na
-- R6b (16/11). PRD v4.8, 7.1 e D-23: perdido é quando a paciente informa que
-- fechou com outra empresa ou contratou outra solução.
--
-- Hoje o lead em nutricao que conta isso não tinha caminho: a máquina do
-- pipeline 1 (0006) não tem a transição nutricao para perdido. A 0075 contornou
-- no marco fechou_com_outro (nutricao, em_conversa_ia, perdido), o que deixava
-- um estágio falso na linha do tempo e não existia para a equipe, que não
-- conseguia marcar o lead de nutrição como perdido pelo menu "Mover para" nem
-- arrastando no quadro.
--
--   1. privado.transicao_permitida: p1 nutricao para perdido, automatica
--      (marco da Isadora) e papel_minimo comercial (equipe), como as linhas
--      vizinhas de qualificado e em_conversa_ia para perdido (0006).
--   2. agente.registrar_marco: corpo vigente da 0075 inteiro; a única diferença
--      é fechou_com_outro ir direto para perdido, sem passar por em_conversa_ia.
--      O motivo continua optou_outro_servico. Nenhum outro marco muda.
--
-- Sem tabela, enum ou coluna nova; sem grant novo (create or replace mantém os
-- da 0075). Idempotente: a linha entra com on conflict do nothing e a função é
-- create or replace. SQL escrito, não aplicado: depende de revisão humana.
-- =============================================================================

insert into privado.transicao_permitida (maquina, de, para, automatica, papel_minimo) values
  ('p1', 'nutricao', 'perdido', true, 'comercial')
on conflict do nothing;

create or replace function agente.registrar_marco(conversa_id uuid, marco text, valor text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c       public.conversa;
  v_fam     uuid;
  v_f       public.familia;
  v_o       public.oportunidade;
  v_data    date;
  v_semanas integer;
  v_aviso   text;
  v_hoje    date := privado.agente_hoje();
  v_canceladas integer := 0;
  v_texto   text;
begin
  perform privado.agente_contexto();
  if registrar_marco.marco is null
     or registrar_marco.marco not in ('pdf_enviado', 'sessao_interesse', 'quer_contratar', 'proximo_contato',
                                      'nao_contatar', 'sem_interesse', 'nutricao', 'anotacao_comercial',
                                      'fechou_com_outro') then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'marco_desconhecido');
  end if;

  select c.* into v_c from public.conversa c where c.id = registrar_marco.conversa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  if v_c.classificacao not in ('nao_classificado', 'lead', 'cliente') then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_e_lead');
  end if;

  v_fam := privado.agente_garantir_familia(v_c.id, true, null);
  select f.* into v_f from public.familia f where f.id = v_fam;
  v_o := privado.agente_oportunidade_aberta(v_fam);

  case registrar_marco.marco
    when 'pdf_enviado' then
      update public.oportunidade o set pdf_enviado_em = pg_catalog.now() where o.id = v_o.id;

    when 'sessao_interesse' then
      update public.oportunidade o set sessao_interesse_em = coalesce(o.sessao_interesse_em, pg_catalog.now())
       where o.id = v_o.id;

    when 'quer_contratar' then
      update public.oportunidade o
         set qualificacao = o.qualificacao || pg_catalog.jsonb_build_object('quer_contratar_em', pg_catalog.now())
       where o.id = v_o.id and not (o.qualificacao ? 'quer_contratar_em');

    when 'proximo_contato' then
      v_data := privado.agente_data(registrar_marco.valor);
      if v_data is null then
        v_semanas := nullif(pg_catalog.substring(coalesce(registrar_marco.valor, ''), '([0-9]+)'), '')::integer;
        if v_semanas is null then
          return pg_catalog.jsonb_build_object('ok', false, 'erro', 'valor_invalido');
        end if;
        if v_f.dpp is null then
          return pg_catalog.jsonb_build_object('ok', false, 'erro', 'dpp_necessaria');
        end if;
        -- data em que a gestação chega às semanas pedidas (ig, PRD 6.10 regra 7)
        v_data := v_f.dpp - 280 + v_semanas * 7;
      end if;
      if v_data <= v_hoje then
        return pg_catalog.jsonb_build_object('ok', false, 'erro', 'data_no_passado');
      end if;
      update public.oportunidade o set proximo_contato_em = v_data where o.id = v_o.id;

    when 'nao_contatar' then
      update public.familia f
         set nao_contatar = true,
             nao_contatar_em = coalesce(f.nao_contatar_em, pg_catalog.now()),
             nao_contatar_motivo = coalesce(privado.campo_livre(registrar_marco.valor), f.nao_contatar_motivo)
       where f.id = v_fam;
      update public.automacao_execucao e
         set status = 'cancelada', motivo_aborto = 'nao_contatar'
        from public.automacao a
       where a.id = e.automacao_id and e.familia_id = v_fam and e.status = 'agendada'
         and a.categoria in ('conteudo', 'marketing');
      get diagnostics v_canceladas = row_count;

    when 'sem_interesse' then
      -- [0075, D-23] quem não quer agora vai para nutrição, não para perdido. Os
      -- retornos da Isadora param: os agendados são cancelados aqui e a marca
      -- retornos_parados_em impede o motor de agendar outros (privado.agendar_followup_d1).
      -- A régua de nutrição (tarefa humana) continua.
      if v_o.pipeline = 1 and v_o.estagio_p2 is null and v_o.estagio_p1 not in ('nutricao', 'perdido') then
        v_aviso := privado.agente_transicionar(v_o.id, 'nutricao', 'agente: sem_interesse');
        if v_aviso is null then
          update public.oportunidade o set proximo_contato_em = null where o.id = v_o.id;
        end if;
      end if;
      update public.oportunidade o
         set qualificacao = o.qualificacao || pg_catalog.jsonb_build_object('retornos_parados_em', pg_catalog.now())
       where o.id = v_o.id;
      update public.automacao_execucao e
         set status = 'cancelada', motivo_aborto = 'sem_interesse'
       where e.familia_id = v_fam and e.status = 'agendada'
         and e.automacao_id in ('followup_d1', 'followup_d3_d14', 'retorno_combinado');
      get diagnostics v_canceladas = row_count;

    when 'fechou_com_outro' then
      -- [0075, D-23] o único marco que leva a perdido: a pessoa contou que fechou
      -- com outra empresa ou contratou outra solução.
      if v_o.pipeline = 1 and v_o.estagio_p2 is null and v_o.estagio_p1 <> 'perdido' then
        -- [0079] nutricao tem transição direta para perdido (PRD 7.1, ação 11 da Revisão 2):
        -- nutrição é onde a maioria está quando conta isso, e não passa mais por em_conversa_ia.
        v_aviso := privado.agente_transicionar(v_o.id, 'perdido', 'agente: fechou_com_outro');
        if v_aviso is null then
          update public.oportunidade o set motivo_perda = 'optou_outro_servico', proximo_contato_em = null where o.id = v_o.id;
        end if;
      end if;
      update public.oportunidade o
         set qualificacao = o.qualificacao || pg_catalog.jsonb_build_object('retornos_parados_em', pg_catalog.now())
       where o.id = v_o.id;
      update public.automacao_execucao e
         set status = 'cancelada', motivo_aborto = 'fechou_com_outro'
       where e.familia_id = v_fam and e.status = 'agendada'
         and e.automacao_id in ('followup_d1', 'followup_d3_d14', 'retorno_combinado', 'regua_nutricao');
      get diagnostics v_canceladas = row_count;

    when 'anotacao_comercial' then
      -- [v4.3] pedido de desconto, parcelamento, condição, indicação ou dúvida de
      -- contrato antes da reunião: não transfere, anota para o resumo do Leonardo
      v_texto := privado.campo_livre(privado.mascarar_documentos(registrar_marco.valor));
      if v_texto is null then
        return pg_catalog.jsonb_build_object('ok', false, 'erro', 'valor_invalido');
      end if;
      update public.oportunidade o
         set qualificacao = o.qualificacao || pg_catalog.jsonb_build_object(
               'anotacoes_comerciais',
               (select coalesce(pg_catalog.jsonb_agg(x.a order by x.i), '[]'::jsonb)
                from (select a, i from pg_catalog.jsonb_array_elements(
                              coalesce(o.qualificacao -> 'anotacoes_comerciais', '[]'::jsonb)
                              || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('em', pg_catalog.now(), 'texto', v_texto)))
                              with ordinality as e(a, i)
                      order by i desc limit 10) x))
       where o.id = v_o.id;

    when 'nutricao' then
      if v_o.pipeline = 1 and v_o.estagio_p2 is null and v_o.estagio_p1 <> 'nutricao' then
        v_aviso := privado.agente_transicionar(v_o.id, 'nutricao', 'agente: nutricao');
      end if;
  end case;

  insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
  values (v_fam, case when registrar_marco.marco = 'pdf_enviado' then 'pdf_enviado' else 'marco' end,
          registrar_marco.marco,
          pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
            'marco', registrar_marco.marco, 'origem', 'agente', 'conversa_id', v_c.id,
            'data', v_data, 'aviso', v_aviso)),
          false);

  v_o := privado.agente_oportunidade_aberta(v_fam);
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'marco', registrar_marco.marco,
    'familia_id', v_fam,
    'estagio', coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text),
    'data', v_data,
    'execucoes_canceladas', v_canceladas,
    'aviso', v_aviso);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.registrar_marco(uuid, text, text) is 'Apêndice A [v4.3]: pdf_enviado, sessao_interesse, quer_contratar (qualificacao.quer_contratar_em), proximo_contato (data ou semanas-alvo pela DPP), nao_contatar (cancela conteúdo e marketing agendados), nutricao (P1 para nutricao, sem cancelar a cadência), anotacao_comercial (texto curto, mascarado, guardado em qualificacao.anotacoes_comerciais, as 10 últimas, para o resumo do Leonardo) e, [0075, D-23], sem_interesse (P1 para nutricao, cancela follow-ups e retorno combinado; antes ia para perdido) e fechou_com_outro (a pessoa informou que fechou com outra empresa ou outra solução: P1 para perdido com motivo optou_outro_servico, de qualquer estágio do P1, inclusive nutricao, direto e sem passar por em_conversa_ia [0079]; cancela follow-ups, retorno e régua). Os dois gravam qualificacao.retornos_parados_em, que impede o motor de agendar cadência nova enquanto o P1 estiver em nutricao ou perdido. Nenhum marco leva a nao_qualificado. Grava evento na linha do tempo.';
