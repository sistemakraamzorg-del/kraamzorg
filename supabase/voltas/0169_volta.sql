-- =============================================================================
-- supabase/voltas/0169_volta.sql · desfaz a 0169. Ordem: parar importações,
-- app antigo primeiro (o app novo manda os parâmetros da venda e chama a
-- prévia), banco depois. Contratos já importados com valor, data e pacote
-- ficam como estão: SQL de estrutura não desfaz dados.
-- Restaura api.importar_cliente_legado da 0168 (corpo, comentário e
-- permissões copiados de supabase/migrations/0168_importar_visitas_alta.sql).
-- =============================================================================
begin;

drop function if exists api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita, integer, date, text, text, integer, uuid);
drop function if exists api.previa_pacote_legado(text, integer, date);
drop function if exists privado.resolver_pacote_legado(text, integer, date);

-- a função da 0168, igual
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
  periodo_visitas public.periodo_visita default null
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
  v_prim    date := importar_cliente_legado.primeira_visita;
  v_dias    integer := importar_cliente_legado.dias_atendimento;
  v_per     public.periodo_visita := importar_cliente_legado.periodo_visitas;
  v_visitas integer;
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
  -- ativo ([0168] com os dias da planilha, quando vierem). Valor fica 0 (o valor real não vem na planilha; nenhuma cobrança).
  select pv.id into v_pacote
  from public.pacote_versao pv
  join public.pacote p on p.id = pv.pacote_id
  where p.ativo
    and pv.vigencia_inicio <= current_date
    and (pv.vigencia_fim is null or pv.vigencia_fim >= current_date)
    and (v_dias is null or p.dias = v_dias)
  order by pv.valor_centavos, pv.id
  limit 1;
  if v_pacote is null and v_dias is not null then
    raise exception 'importar_cliente_legado: dias_sem_pacote' using errcode = '22023';
  end if;
  if v_pacote is null then
    raise exception 'importar_cliente_legado: sem_pacote_vigente' using errcode = '22023';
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

  -- [0168] as visitas pelo caminho da alta (privado.aplicar_alta): D1 e
  -- período no acompanhamento e privado.gerar_visitas, que tem a regra (D1 a
  -- Dn, hora do período, titular, automação alta e freio). Com
  -- app.importacao_legado = on, gerar_visitas não abre a tarefa que avisa a
  -- família (a importação não fala com ela); a titular é avisada, como na alta.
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
                                       'designacao_id', v_desig, 'visitas', v_visitas);
end;
$$;
comment on function api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita) is '[0161, 0164] Importa cliente que já assinou fora do sistema: família (automações de DPP desligadas; data_nascimento e data_alta quando a etapa pede), mãe, oportunidade no pipeline 2 direto na etapa (assinado até atendimento_liberado; dono da tabela, sem privado.transicionar, ver cabeçalho da 0161), contrato assinado com assinado_fora_do_sistema (vale como pago na chegada, 0164) e, com `enfermeira` (nome ou e-mail de uma única profissional ativa), acompanhamento e titular aceita. [0168] Com primeira_visita, dias_atendimento e periodo_visitas (os três; só em atendimento_liberado, com enfermeira; fora dessa etapa são ignorados), o pacote é o de mesmos dias e as visitas saem por privado.gerar_visitas, como na alta: visitas, acompanhamento ativo, execução da automação alta e aviso à titular, sem a tarefa que avisa a família. Sem as colunas: não cria tarefa, mensagem, cobrança, aviso, execução de automação nem chamada externa. Erros 22023 "importar_cliente_legado: <código>". Diretoria, AAL2.';
revoke execute on function api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita) from public, anon, service_role;
grant execute on function api.importar_cliente_legado(text, text, date, text, date, date, text, date, integer, public.periodo_visita) to authenticated;

commit;
