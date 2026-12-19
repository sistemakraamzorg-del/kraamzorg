-- =============================================================================
-- 0164_importar_cliente_nascida_enfermeira.sql · pedido da Camila, 19/12
--
-- A importação da 0161 deixou três buracos para as ~20 famílias antigas cujos
-- bebês estão nascendo agora:
--   1. Bebê já nascido: api.importar_cliente_legado passa a aceitar as etapas
--      depois do nascimento, com as datas que as regras pedem:
--        bebe_nasceu, aguardando_alta  -> data_nascimento obrigatória
--        atendimento_liberado          -> data_nascimento e data_alta
--        enfermeira_designada          -> data_nascimento opcional (com ela,
--                                         é a enfermeira_designada depois do
--                                         parto, PRD 7.2 [v4.8]; sem ela, a
--                                         de antes, como na 0161)
--      Mesmas regras de api.registrar_nascimento e api.registrar_alta:
--      nascimento e alta não ficam no futuro, alta não vem antes do
--      nascimento. Data numa etapa que não combina com ela (nascimento em
--      "Aguardando nascimento", alta antes de "Atendimento liberado") é
--      recusada, para não gravar uma família incoerente. As datas entram no
--      INSERT da família: o gatilho enfileirar_fato_operacao é só de UPDATE,
--      então nenhum fato de nascimento ou alta vai para a fila (nada de
--      aplicar_nascimento, aplicar_alta, avisos, tarefas ou visitas).
--   2. Enfermeira: parâmetro opcional `enfermeira` (nome ou e-mail). Casa com
--      UMA profissional ativa que não é da coordenação (nome da profissional,
--      nome ou e-mail do usuário ligado, sem acento e sem caixa). Nenhuma ou
--      mais de uma: a linha é recusada (enfermeira_desconhecida /
--      enfermeira_ambigua), nunca adivinha. Entra como a "Enfermeira
--      designada" normal: privado.garantir_acompanhamento (acompanhamento em
--      aguardando, o mesmo do fluxo) e public.designacao titular aceita,
--      direta, com motivo "importação de cliente antiga", como
--      api.atribuir_designacao, mas SEM o aviso à profissional, sem fechar
--      tarefa e sem privado.avancar_designacao (que anda o P2 e gera visitas).
--      Etapa "assinado" (antes do pagamento) não aceita enfermeira, como no
--      fluxo normal (atribuir_designacao recusa sem_contrato).
--      O gatilho parabens_ao_aceitar_titular (0107) abriria a tarefa dos
--      parabéns para família com nascimento: privado.ao_aceitar_titular passa
--      a pular quando a variável de transação app.importacao_legado = 'on',
--      ligada só pela importação em volta do insert da designação.
--   3. Chegada da enfermeira (0141): privado.chegada_liberada passa a aceitar
--      contrato assinado com assinado_fora_do_sistema = true no lugar da
--      cobrança paga. Seguro: a coluna não tem grant de insert nem de update
--      para o app (0161 não concedeu; 0007 concede por coluna) e só
--      api.importar_cliente_legado (diretoria, AAL2) grava true. Contrato do
--      fluxo normal continua pedindo a cobrança paga. Nenhuma cobrança falsa.
--
-- A função muda de assinatura (três parâmetros novos, com padrão nulo): a de
-- quatro sai e entra a de sete; chamada antiga com quatro argumentos
-- continua valendo. O corpo é o da 0161 mais o que está acima.
-- Volta: supabase/voltas/0164_volta.sql.
-- =============================================================================
begin;

-- --- 3. chegada: assinado fora do sistema vale como pago --------------------
create or replace function privado.chegada_liberada(p_acompanhamento uuid) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select exists (
           select 1
             from public.acompanhamento a
             join public.contrato k on k.id = a.contrato_id and k.familia_id = a.familia_id
            where a.id = p_acompanhamento
              and k.status = 'assinado'
              and (k.assinado_fora_do_sistema
                   or exists (select 1 from public.cobranca c where c.contrato_id = k.id and c.status = 'paga')))
      or exists (select 1 from privado.chegada_liberacao l where l.acompanhamento_id = p_acompanhamento)
$$;
revoke all on function privado.chegada_liberada(uuid) from public, anon, authenticated, service_role;
comment on function privado.chegada_liberada(uuid) is '[0141, 0164] Verdadeiro quando o contrato do acompanhamento (mesma família) está assinado e tem cobrança paga, ou está assinado fora do sistema (cliente importada, 0161/0164), ou quando há liberação manual. Sem grant.';

-- --- 2. parabéns: a importação não abre a tarefa ------------------------------
create or replace function privado.ao_aceitar_titular() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  -- [0164] designação vinda da importação de cliente antiga: nada de parabéns
  if pg_catalog.current_setting('app.importacao_legado', true) = 'on' then
    return null;
  end if;
  perform privado.parabens_nascimento_tarefa(
    (select a.familia_id from public.acompanhamento a where a.id = new.acompanhamento_id));
  return null;
end;
$$;
revoke execute on function privado.ao_aceitar_titular() from public, anon, authenticated, service_role;
comment on function privado.ao_aceitar_titular() is '[0107, 0164] Gatilho AFTER INSERT OR UPDATE de designacao: titular aceita chama privado.parabens_nascimento_tarefa (que só age com o nascimento registrado). Não fala com a família: só abre ou atualiza a tarefa interna. [0164] Pula quando app.importacao_legado = on (designação da importação de cliente antiga).';

-- --- 1 e 2. api.importar_cliente_legado com nascimento, alta e enfermeira -----
drop function api.importar_cliente_legado(text, text, date, text);

create function api.importar_cliente_legado(
  nome            text,
  telefone_e164   text,
  dpp             date,
  etapa           text,
  data_nascimento date default null,
  data_alta       date default null,
  enfermeira      text default null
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
  v_familia uuid;
  v_pessoa  uuid;
  v_oport   uuid;
  v_contr   uuid;
  v_acomp   uuid;
  v_desig   uuid;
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

  -- contrato pede uma versão de pacote: a vigente mais barata de um pacote
  -- ativo. Valor fica 0 (o valor real não vem na planilha; nenhuma cobrança).
  select pv.id into v_pacote
  from public.pacote_versao pv
  join public.pacote p on p.id = pv.pacote_id
  where p.ativo
    and pv.vigencia_inicio <= current_date
    and (pv.vigencia_fim is null or pv.vigencia_fim >= current_date)
  order by pv.valor_centavos, pv.id
  limit 1;
  if v_pacote is null then
    raise exception 'importar_cliente_legado: sem_pacote_vigente' using errcode = '22023';
  end if;

  -- datas no INSERT: o gatilho de fatos (nascimento, alta) é só de UPDATE
  insert into public.familia (nome_exibicao, dpp, data_nascimento, data_alta, automacoes_dpp_ativas, criado_por)
  values (v_nome, importar_cliente_legado.dpp, v_nasc, v_alta, false, v_uid)
  returning id into v_familia;

  insert into public.pessoa (familia_id, papel, nome, telefone_e164, contato_principal, criado_por)
  values (v_familia, 'mae', v_nome, v_tel, true, v_uid)
  returning id into v_pessoa;

  -- desvio documentado na 0161: dono da tabela insere direto na etapa
  insert into public.oportunidade (familia_id, pipeline, estagio_p1, estagio_p2, responsavel_id, criado_por)
  values (v_familia, 2, 'qualificado', v_etapa::public.estagio_p2, v_uid, v_uid)
  returning id into v_oport;

  insert into public.contrato (familia_id, pacote_versao_id, contratante_pessoa_id, valor_centavos,
                               template_versao, status, assinado_em, assinado_fora_do_sistema, criado_por)
  values (v_familia, v_pacote, v_pessoa, 0, 'legado', 'assinado', pg_catalog.now(), true, v_uid)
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

  return pg_catalog.jsonb_build_object('familia_id', v_familia, 'oportunidade_id', v_oport,
                                       'contrato_id', v_contr, 'acompanhamento_id', v_acomp,
                                       'designacao_id', v_desig);
end;
$$;
comment on function api.importar_cliente_legado(text, text, date, text, date, date, text) is '[0161, 0164] Importa cliente que já assinou fora do sistema: família (automações de DPP desligadas; data_nascimento e data_alta quando a etapa pede), mãe, oportunidade no pipeline 2 direto na etapa (assinado até atendimento_liberado; dono da tabela, sem privado.transicionar, ver cabeçalho da 0161), contrato assinado com assinado_fora_do_sistema (vale como pago na chegada, 0164) e, com `enfermeira` (nome ou e-mail de uma única profissional ativa), acompanhamento e titular aceita. Não cria tarefa, mensagem, cobrança, aviso, execução de automação nem chamada externa. Erros 22023 "importar_cliente_legado: <código>". Diretoria, AAL2.';
revoke execute on function api.importar_cliente_legado(text, text, date, text, date, date, text) from public, anon, service_role;
grant execute on function api.importar_cliente_legado(text, text, date, text, date, date, text) to authenticated;

commit;
