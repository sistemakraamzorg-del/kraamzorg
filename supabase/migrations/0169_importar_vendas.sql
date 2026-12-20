-- =============================================================================
-- 0169_importar_vendas.sql · importação das vendas antigas (lote A do plano de
-- 20/12, as 18 vendas da planilha macro da Camila).
--
-- A planilha passa a trazer, opcionais, valor, data_venda, pacote e
-- forma_pagamento (pix ou Nx). O contrato legado deixa de nascer com valor 0,
-- data de hoje e o pacote mais barato:
--   1. privado.resolver_pacote_legado(pacote, dias, data): a ÚNICA regra de
--      escolha da versão de pacote, usada pela prévia (api.previa_pacote_legado,
--      somente leitura) e pela gravação. Com nome: pacote.nome exato (após
--      trim), ativo, fora de sob_medida (o pacote "teste" de 18/12 é
--      sob_medida), dias compatíveis quando informados, vigência inclusiva na
--      data da venda (hoje se ausente) e exatamente uma versão. Sem nome:
--      a escolha da 0168 (vigente mais barata, com os dias quando vierem),
--      agora também fora de sob_medida. Ausência, divergência ou empate
--      devolvem um código de erro, nunca outro pacote.
--   2. api.importar_cliente_legado: os dez parâmetros da 0168 (nomes e
--      defaults iguais) e mais p_valor_centavos, p_data_venda, p_pacote,
--      p_forma_pagamento, p_parcelas e p_versao_esperada, todos default null.
--      A assinatura anterior sai (sem chamada ambígua). valor_centavos é o
--      histórico da venda, sem recalcular desconto. assinado_em = meio-dia de
--      São Paulo da data da venda: convenção da venda legada, não comprova
--      hora nem data da assinatura jurídica. Sem valor e data: 0 e now(), como
--      na 0168. Pix = 1 parcela; cartão = N parcelas (1 a 12); sem forma = 1.
--      p_versao_esperada (a versão mostrada na prévia) diferente da resolvida
--      na hora: a linha não entra. Devolve também pacote_versao_id.
--      Nenhuma cobrança, recebível, tarefa ou mensagem.
-- Volta: supabase/voltas/0169_volta.sql (restaura a função da 0168).
-- =============================================================================
begin;

-- --- 1. a regra do pacote, compartilhada por prévia e gravação ---------------
create function privado.resolver_pacote_legado(p_pacote text, p_dias integer, p_data date)
  returns jsonb
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_nome   text := nullif(pg_catalog.btrim(p_pacote), '');
  v_data   date := coalesce(p_data, privado.op_hoje());
  v_versoes uuid[];
  v_id     uuid;
  r        record;
begin
  if v_nome is null then
    -- [0168] CSV sem pacote: a vigente mais barata (com os dias, se vierem)
    select pv.id into v_id
    from public.pacote_versao pv
    join public.pacote p on p.id = pv.pacote_id
    where p.ativo and not p.sob_medida
      and pv.vigencia_inicio <= v_data
      and (pv.vigencia_fim is null or pv.vigencia_fim >= v_data)
      and (p_dias is null or p.dias = p_dias)
    order by pv.valor_centavos, pv.id
    limit 1;
    if v_id is null then
      return pg_catalog.jsonb_build_object('erro', case when p_dias is null then 'sem_pacote_vigente' else 'dias_sem_pacote' end);
    end if;
  else
    if not exists (select 1 from public.pacote p
                    where p.ativo and not p.sob_medida and pg_catalog.btrim(p.nome) = v_nome) then
      return pg_catalog.jsonb_build_object('erro', 'pacote_desconhecido');
    end if;
    if p_dias is not null and not exists (select 1 from public.pacote p
                    where p.ativo and not p.sob_medida and pg_catalog.btrim(p.nome) = v_nome and p.dias = p_dias) then
      return pg_catalog.jsonb_build_object('erro', 'pacote_dias_incompativeis');
    end if;
    select pg_catalog.array_agg(pv.id order by pv.id) into v_versoes
    from public.pacote_versao pv
    join public.pacote p on p.id = pv.pacote_id
    where p.ativo and not p.sob_medida and pg_catalog.btrim(p.nome) = v_nome
      and (p_dias is null or p.dias = p_dias)
      and pv.vigencia_inicio <= v_data
      and (pv.vigencia_fim is null or pv.vigencia_fim >= v_data);
    if v_versoes is null then
      return pg_catalog.jsonb_build_object('erro', 'pacote_sem_versao_vigente');
    end if;
    if pg_catalog.cardinality(v_versoes) > 1 then
      return pg_catalog.jsonb_build_object('erro', 'pacote_ambiguo');
    end if;
    v_id := v_versoes[1];
  end if;

  select pv.id, p.nome, p.dias, pv.vigencia_inicio, pv.vigencia_fim, pv.valor_centavos, pv.parcelas_max_sem_juros
    into r
  from public.pacote_versao pv join public.pacote p on p.id = pv.pacote_id
  where pv.id = v_id;
  return pg_catalog.jsonb_build_object(
    'pacote_versao_id', r.id, 'nome', r.nome, 'dias', r.dias,
    'vigencia_inicio', r.vigencia_inicio, 'vigencia_fim', r.vigencia_fim,
    'valor_centavos', r.valor_centavos, 'parcelas_max_sem_juros', r.parcelas_max_sem_juros,
    'data_referencia', v_data, 'escolha', case when v_nome is null then 'mais_barato' else 'nome' end);
end;
$$;
comment on function privado.resolver_pacote_legado(text, integer, date) is '[0169] Versão de pacote do contrato legado, a mesma regra na prévia e na gravação. Com nome: pacote.nome exato (trim), ativo, não sob_medida, dias iguais quando informados, vigência inclusiva na data (hoje em São Paulo se nula), uma única versão. Sem nome: vigente mais barata de pacote ativo não sob_medida (com os dias, se vierem), como a 0168. Devolve jsonb com pacote_versao_id, nome, dias, vigência, valor_centavos e parcelas_max_sem_juros da tabela, ou {erro: pacote_desconhecido | pacote_dias_incompativeis | pacote_sem_versao_vigente | pacote_ambiguo | dias_sem_pacote | sem_pacote_vigente}. Sem grant.';
revoke execute on function privado.resolver_pacote_legado(text, integer, date) from public, anon, authenticated, service_role;

create function api.previa_pacote_legado(p_pacote text default null, p_dias integer default null, p_data_venda date default null)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  return privado.resolver_pacote_legado(p_pacote, p_dias, p_data_venda);
end;
$$;
comment on function api.previa_pacote_legado(text, integer, date) is '[0169] Prévia, somente leitura, da versão de pacote que api.importar_cliente_legado vai usar (privado.resolver_pacote_legado). A tela manda o pacote_versao_id devolvido como p_versao_esperada ao confirmar. Diretoria, AAL2.';
revoke execute on function api.previa_pacote_legado(text, integer, date) from public, anon, service_role;
grant execute on function api.previa_pacote_legado(text, integer, date) to authenticated;

-- --- 2. api.importar_cliente_legado com a venda -------------------------------
drop function api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita);

create function api.importar_cliente_legado(
  nome            text,
  telefone_e164   text,
  dpp             date,
  etapa           text,
  data_nascimento date default null,
  data_alta       date default null,
  enfermeira      text default null,
  primeira_visita date default null,
  dias_atendimento integer default null,
  periodo_visitas public.periodo_visita default null,
  p_valor_centavos  integer default null,
  p_data_venda      date default null,
  p_pacote          text default null,
  p_forma_pagamento text default null,
  p_parcelas        integer default null,
  p_versao_esperada uuid default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_nome    text := nullif(pg_catalog.btrim(importar_cliente_legado.nome), '');
  v_tel     text := pg_catalog.btrim(importar_cliente_legado.telefone_e164);
  v_etapa   text := pg_catalog.btrim(importar_cliente_legado.etapa);
  v_nasc    date := importar_cliente_legado.data_nascimento;
  v_alta    date := importar_cliente_legado.data_alta;
  v_enf     text := nullif(pg_catalog.btrim(importar_cliente_legado.enfermeira), '');
  v_hoje    date := privado.op_hoje();
  v_uid     uuid := auth.uid();
  v_prof    uuid[];
  v_pacote  uuid;
  v_res     jsonb;
  v_familia uuid;
  v_pessoa  uuid;
  v_oport   uuid;
  v_contr   uuid;
  v_acomp   uuid;
  v_desig   uuid;
  v_prim    date := importar_cliente_legado.primeira_visita;
  v_dias    integer := importar_cliente_legado.dias_atendimento;
  v_per     public.periodo_visita := importar_cliente_legado.periodo_visitas;
  v_visitas integer;
  v_forma   text := nullif(pg_catalog.lower(pg_catalog.btrim(p_forma_pagamento)), '');
  v_parc    integer := coalesce(p_parcelas, 1);
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);

  if v_nome is null then
    raise exception 'importar_cliente_legado: nome_obrigatorio' using errcode = '22023';
  end if;
  if pg_catalog.char_length(v_nome) > 120 then
    raise exception 'importar_cliente_legado: nome_longo' using errcode = '22023';
  end if;
  if v_tel is null or v_tel !~ '^\+[1-9][0-9]{9,14}$' then
    raise exception 'importar_cliente_legado: telefone_invalido' using errcode = '22023';
  end if;
  -- DPP: de 60 dias atrás a 300 à frente; com o bebê já nascido, também até
  -- 60 dias antes do nascimento (nascido há 90 dias tem DPP de antes da
  -- janela padrão). Dia de hoje em Brasília (op_hoje), como as outras datas.
  if importar_cliente_legado.dpp is null
     or importar_cliente_legado.dpp not between least(v_hoje, coalesce(v_nasc, v_hoje)) - 60 and v_hoje + 300 then
    raise exception 'importar_cliente_legado: dpp_invalida' using errcode = '22023';
  end if;
  -- depois da assinatura; as de depois do nascimento pedem as datas abaixo
  if v_etapa is null or v_etapa not in ('assinado', 'pagamento_confirmado', 'nota_fiscal_emitida',
       'aguardando_consulta_prenatal', 'consulta_prenatal_agendada', 'consulta_realizada',
       'enfermeira_designada', 'aguardando_nascimento', 'bebe_nasceu', 'aguardando_alta',
       'atendimento_liberado') then
    raise exception 'importar_cliente_legado: etapa_invalida' using errcode = '22023';
  end if;

  -- nascimento e alta: as regras de registrar_nascimento e registrar_alta
  if v_nasc is null and v_etapa in ('bebe_nasceu', 'aguardando_alta', 'atendimento_liberado') then
    raise exception 'importar_cliente_legado: data_nascimento_obrigatoria' using errcode = '22023';
  end if;
  if v_nasc is not null and v_etapa not in ('enfermeira_designada', 'bebe_nasceu', 'aguardando_alta',
                                            'atendimento_liberado') then
    raise exception 'importar_cliente_legado: nascimento_fora_da_etapa' using errcode = '22023';
  end if;
  if v_nasc is not null and (v_nasc > v_hoje or v_nasc < v_hoje - 90) then
    raise exception 'importar_cliente_legado: data_nascimento_invalida' using errcode = '22023';
  end if;
  if v_alta is null and v_etapa = 'atendimento_liberado' then
    raise exception 'importar_cliente_legado: data_alta_obrigatoria' using errcode = '22023';
  end if;
  if v_alta is not null and v_etapa <> 'atendimento_liberado' then
    raise exception 'importar_cliente_legado: alta_fora_da_etapa' using errcode = '22023';
  end if;
  if v_alta is not null and (v_alta > v_hoje or v_alta < v_nasc) then
    raise exception 'importar_cliente_legado: data_alta_invalida' using errcode = '22023';
  end if;

  -- [0168] visitas de quem já teve alta: primeira visita, dias e período vêm
  -- juntos (os três ou nenhum). Sem alta, ficam de fora (a alta pela tela
  -- marca as visitas depois); a prévia avisa.
  if v_etapa <> 'atendimento_liberado' then
    v_prim := null; v_dias := null; v_per := null;
  end if;
  if (v_prim is null) <> (v_dias is null) or (v_prim is null) <> (v_per is null) then
    raise exception 'importar_cliente_legado: visitas_incompletas' using errcode = '22023';
  end if;
  if v_prim is not null then
    if v_prim < v_alta then
      raise exception 'importar_cliente_legado: primeira_visita_antes_da_alta' using errcode = '22023';
    end if;
    if v_prim > v_alta + 30 then
      raise exception 'importar_cliente_legado: primeira_visita_invalida' using errcode = '22023';
    end if;
    if v_per not in ('manha', 'tarde') then
      raise exception 'importar_cliente_legado: periodo_invalido' using errcode = '22023';
    end if;
    if v_enf is null then
      raise exception 'importar_cliente_legado: visitas_sem_enfermeira' using errcode = '22023';
    end if;
  end if;

  -- [0169] a venda: valor e data juntos; pagamento coerente; nada de cobrança
  if p_valor_centavos is not null and p_valor_centavos <= 0 then
    raise exception 'importar_cliente_legado: valor_invalido' using errcode = '22023';
  end if;
  if (p_valor_centavos is null) <> (p_data_venda is null) then
    raise exception 'importar_cliente_legado: venda_incompleta' using errcode = '22023';
  end if;
  if p_data_venda > v_hoje then
    raise exception 'importar_cliente_legado: data_venda_invalida' using errcode = '22023';
  end if;
  if v_forma is not null and v_forma not in ('pix', 'cartao') then
    raise exception 'importar_cliente_legado: forma_pagamento_invalida' using errcode = '22023';
  end if;
  if v_parc not between 1 and 12 then
    raise exception 'importar_cliente_legado: parcelas_invalidas' using errcode = '22023';
  end if;
  if v_forma is distinct from 'cartao' and v_parc <> 1 then
    raise exception 'importar_cliente_legado: pagamento_incoerente' using errcode = '22023';
  end if;
  if v_forma is not null and p_valor_centavos is null then
    raise exception 'importar_cliente_legado: pagamento_sem_valor' using errcode = '22023';
  end if;

  -- Duas importações do mesmo telefone ao mesmo tempo: a segunda espera a
  -- primeira terminar e enxerga a família dela (sem a trava, as duas passam
  -- pelo EXISTS e nascem duas famílias).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('importar_legado:' || v_tel, 0));
  if exists (select 1 from public.pessoa p join public.familia f on f.id = p.familia_id
              where p.telefone_e164 = v_tel and f.mesclada_em_id is null) then
    raise exception 'importar_cliente_legado: telefone_ja_cadastrado' using errcode = '22023';
  end if;

  -- enfermeira: uma profissional ativa (não coordenação) pelo nome ou e-mail
  if v_enf is not null then
    if v_etapa = 'assinado' then
      raise exception 'importar_cliente_legado: enfermeira_antes_do_pagamento' using errcode = '22023';
    end if;
    select pg_catalog.array_agg(distinct pr.id) into v_prof
    from public.profissional pr
    left join public.perfil pe on pe.id = pr.usuario_id
    where pr.ativa
      and pr.funcao <> 'coordenacao'
      and coalesce(pe.ativo, true)
      and (pg_catalog.lower(privado.sem_acento(pg_catalog.btrim(pr.nome))) = pg_catalog.lower(privado.sem_acento(v_enf))
           or pg_catalog.lower(privado.sem_acento(pg_catalog.btrim(pe.nome))) = pg_catalog.lower(privado.sem_acento(v_enf))
           or pg_catalog.lower(pg_catalog.btrim(pe.email)) = pg_catalog.lower(v_enf));
    if v_prof is null then
      raise exception 'importar_cliente_legado: enfermeira_desconhecida' using errcode = '22023';
    end if;
    if pg_catalog.cardinality(v_prof) > 1 then
      raise exception 'importar_cliente_legado: enfermeira_ambigua' using errcode = '22023';
    end if;
  end if;

  -- [0169] a versão de pacote pela regra compartilhada com a prévia (os dias
  -- só contam quando as visitas valem, como na 0168)
  v_res := privado.resolver_pacote_legado(p_pacote, v_dias, coalesce(p_data_venda, v_hoje));
  if v_res ? 'erro' then
    raise exception 'importar_cliente_legado: %', v_res ->> 'erro' using errcode = '22023';
  end if;
  v_pacote := (v_res ->> 'pacote_versao_id')::uuid;
  if p_versao_esperada is not null and p_versao_esperada <> v_pacote then
    raise exception 'importar_cliente_legado: versao_divergente' using errcode = '22023';
  end if;

  -- datas no INSERT: o gatilho de fatos (nascimento, alta) é só de UPDATE
  insert into public.familia (nome_exibicao, dpp, data_nascimento, data_alta, data_inicio_efetivo, automacoes_dpp_ativas, criado_por)
  values (v_nome, importar_cliente_legado.dpp, v_nasc, v_alta, v_prim, false, v_uid)
  returning id into v_familia;

  insert into public.pessoa (familia_id, papel, nome, telefone_e164, contato_principal, criado_por)
  values (v_familia, 'mae', v_nome, v_tel, true, v_uid)
  returning id into v_pessoa;

  -- desvio documentado na 0161: dono da tabela insere direto na etapa
  insert into public.oportunidade (familia_id, pipeline, estagio_p1, estagio_p2, responsavel_id, criado_por)
  values (v_familia, 2, 'qualificado', v_etapa::public.estagio_p2, v_uid, v_uid)
  returning id into v_oport;

  -- [0169] valor histórico (sem recalcular desconto) e assinado_em ao
  -- meio-dia de São Paulo da data da venda (convenção, não prova jurídica)
  insert into public.contrato (familia_id, pacote_versao_id, contratante_pessoa_id, valor_centavos, parcelas,
                               forma_pagamento, template_versao, status, assinado_em, assinado_fora_do_sistema, criado_por)
  values (v_familia, v_pacote, v_pessoa, coalesce(p_valor_centavos, 0), v_parc, v_forma, 'legado', 'assinado',
          coalesce((p_data_venda + time '12:00') at time zone 'America/Sao_Paulo', pg_catalog.now()), true, v_uid)
  returning id into v_contr;

  insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
  values (v_familia, 'estagio', 'novo → ' || v_etapa,
          pg_catalog.jsonb_build_object('maquina', 'p2', 'entidade_id', v_oport, 'de', 'novo',
                                        'para', v_etapa, 'motivo', 'importação', 'sistema', false),
          false, v_uid);
  if v_nasc is not null then
    perform privado.op_evento(v_familia, 'nascimento', 'Nascimento registrado em ' || privado.formatar_data(v_nasc),
      pg_catalog.jsonb_build_object('data_nascimento', v_nasc, 'motivo', 'importação'), false);
  end if;
  if v_alta is not null then
    perform privado.op_evento(v_familia, 'alta', 'Alta registrada em ' || privado.formatar_data(v_alta),
      pg_catalog.jsonb_build_object('data_alta', v_alta, 'motivo', 'importação'), true);
  end if;

  -- a "Enfermeira designada" do fluxo normal (api.atribuir_designacao), sem
  -- aviso, sem tarefa, sem avancar_designacao e sem os parabéns (0107)
  if v_prof is not null then
    v_acomp := privado.garantir_acompanhamento(v_familia);
    perform pg_catalog.set_config('app.importacao_legado', 'on', true);
    insert into public.designacao (acompanhamento_id, profissional_id, papel, status, oferecida_em, respondida_em,
                                   direta, motivo_direta, criado_por)
    values (v_acomp, v_prof[1], 'titular', 'aceita', pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp(),
            true, 'importação de cliente antiga', v_uid)
    returning id into v_desig;
    perform pg_catalog.set_config('app.importacao_legado', '', true);
    perform privado.op_evento(v_familia, 'designacao', 'Titular registrada na importação',
      pg_catalog.jsonb_build_object('designacao_id', v_desig, 'papel', 'titular', 'motivo', 'importação'), false);
  end if;

  -- [0168] as visitas pelo caminho da alta (privado.aplicar_alta)
  if v_prim is not null then
    update public.acompanhamento a
       set inicio_efetivo = coalesce(a.inicio_efetivo, v_prim), periodo = coalesce(a.periodo, v_per)
     where a.id = v_acomp;
    perform pg_catalog.set_config('app.importacao_legado', 'on', true);
    v_visitas := privado.gerar_visitas(v_familia);
    perform pg_catalog.set_config('app.importacao_legado', '', true);
  end if;

  return pg_catalog.jsonb_build_object('familia_id', v_familia, 'oportunidade_id', v_oport,
                                       'contrato_id', v_contr, 'acompanhamento_id', v_acomp,
                                       'designacao_id', v_desig, 'visitas', v_visitas,
                                       'pacote_versao_id', v_pacote);
end;
$$;
comment on function api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita, integer, date, text, text, integer, uuid) is '[0161, 0164, 0168] Importa cliente que já assinou fora do sistema: família (automações de DPP desligadas; data_nascimento e data_alta quando a etapa pede), mãe, oportunidade no pipeline 2 direto na etapa (dono da tabela, sem privado.transicionar, ver 0161), contrato assinado com assinado_fora_do_sistema (vale como pago na chegada, 0164), com `enfermeira` acompanhamento e titular aceita e, com as colunas das visitas em atendimento_liberado, as visitas por privado.gerar_visitas (0168). [0169] Venda: p_valor_centavos e p_data_venda juntos (valor histórico; assinado_em ao meio-dia de São Paulo da data, convenção que não prova a assinatura jurídica; sem eles 0 e now()), p_forma_pagamento pix (1 parcela) ou cartao (p_parcelas 1 a 12), p_pacote pelo nome exato via privado.resolver_pacote_legado (mesma regra de api.previa_pacote_legado; sem nome, a escolha da 0168 sem sob_medida) e p_versao_esperada (a versão da prévia; diferente, recusa). Devolve também pacote_versao_id. Não cria cobrança, recebível, tarefa, mensagem nem chamada externa. Erros 22023 "importar_cliente_legado: <código>". Diretoria, AAL2.';
revoke execute on function api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita, integer, date, text, text, integer, uuid) from public, anon, service_role;
grant execute on function api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita, integer, date, text, text, integer, uuid) to authenticated;

commit;
