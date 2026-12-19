-- =============================================================================
-- 0161_importar_cliente_legado.sql · respostas da Camila 18/12, item 4
-- (aprovado pelo Gabriel em 18/12)
--
-- Clientes que já assinaram contrato antes do sistema entram sem disparar
-- nada para elas:
--   1. contrato.assinado_fora_do_sistema (boolean, padrão false): marca do
--      contrato assinado fora do sistema (sem Autentique, sem PDF).
--   2. familia.automacoes_dpp_ativas (boolean, padrão true): as famílias de
--      hoje seguem iguais; a importada nasce com false.
--   3. automacao.usa_dpp (boolean): marca as regras que nascem da DPP
--      (regua_nutricao, alerta_34s, checkin_dpp, dpp_sem_confirmacao,
--      dpp_sem_contato). Editável como dado, sem deploy.
--   4. privado.pode_executar (corpo da 0009, única definição) ganha uma
--      checagem: regra usa_dpp em família com automacoes_dpp_ativas = false
--      aborta com motivo_aborto 'automacoes_dpp_desligadas'. pode_executar é
--      a porta de toda automação (processar_automacoes, recalculo_* e
--      op_iniciar_automacao chamam ela), então o motor inteiro respeita a
--      flag sem recriar processar_automacoes.
--   5. api.importar_cliente_legado(nome, telefone_e164, dpp, etapa): só
--      diretoria em AAL2 (privado.autorizar). Valida a entrada, cria família,
--      mãe (contato principal), oportunidade no pipeline 2 já na etapa real e
--      contrato assinado com a marca. Linha do tempo com motivo "importação".
--
-- Desvio documentado da máquina de estados: a oportunidade nasce direto na
-- etapa, sem privado.transicionar. É seguro com privado.proteger_estado: o
-- gatilho só deixa o DONO da tabela inserir fora do estado inicial, e esta
-- função security definer roda como dono; o app (authenticated) continua
-- sem conseguir. Passar pelas transições oficiais dispararia os ganchos de
-- venda (venda_automacao_iniciar, tarefas, link do formulário, Autentique,
-- cobrança), que é o que a importação NÃO pode fazer. Nenhuma tarefa,
-- mensagem, cobrança, execução de automação ou chamada externa é criada.
--
-- Cobrança já paga: fora desta versão. Sem cobrança paga, a chegada da
-- enfermeira (0141) pede a liberação manual da coordenação ou diretoria.
-- Volta: supabase/voltas/0161_volta.sql.
-- =============================================================================
begin;

alter table public.contrato
  add column assinado_fora_do_sistema boolean not null default false;
comment on column public.contrato.assinado_fora_do_sistema is
  '[0161] Contrato assinado fora do sistema (cliente importada por api.importar_cliente_legado): sem Autentique e sem PDF.';

alter table public.familia
  add column automacoes_dpp_ativas boolean not null default true;
comment on column public.familia.automacoes_dpp_ativas is
  '[0161] false: privado.pode_executar recusa as automações com usa_dpp para esta família (cliente importada). Padrão true.';

alter table public.automacao
  add column usa_dpp boolean not null default false;
comment on column public.automacao.usa_dpp is
  '[0161] Regra que nasce da DPP. Família com automacoes_dpp_ativas = false não recebe.';
update public.automacao set usa_dpp = true
 where id in ('regua_nutricao', 'alerta_34s', 'checkin_dpp', 'dpp_sem_confirmacao', 'dpp_sem_contato');

-- --- pode_executar: corpo da 0009 + a flag de DPP ---------------------------
create or replace function privado.pode_executar(familia_id uuid, automacao_id text, execucao_id uuid default null)
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_categoria public.categoria_automacao;
  v_usa_dpp   boolean;
  v_dpp_ativa boolean;
  v_estado    public.estado_sensivel;
  v_vigente   uuid;
  v_exec      public.automacao_execucao;
  v_motivo    text;
begin
  if pode_executar.automacao_id is null then
    raise exception 'pode_executar: automacao_id é obrigatório'
      using errcode = '22023';
  end if;

  select a.categoria, a.usa_dpp into v_categoria, v_usa_dpp
  from public.automacao a
  where a.id = pode_executar.automacao_id;
  if not found then
    raise exception 'pode_executar: automação % não existe', pode_executar.automacao_id
      using errcode = 'P0002';
  end if;

  if pode_executar.execucao_id is not null then
    select e.* into v_exec
    from public.automacao_execucao e
    where e.id = pode_executar.execucao_id
    for update;
    if not found then
      raise exception 'pode_executar: execução % não existe', pode_executar.execucao_id
        using errcode = 'P0002';
    end if;
    if v_exec.automacao_id <> pode_executar.automacao_id
       or v_exec.familia_id is distinct from pode_executar.familia_id then
      raise exception 'pode_executar: a execução % não é desta automação e família', pode_executar.execucao_id
        using errcode = '22023';
    end if;
    if v_exec.status <> 'agendada' then
      return false;
    end if;
  end if;

  if pode_executar.familia_id is null then
    return true;
  end if;

  select f.estado_sensivel, f.automacoes_dpp_ativas into v_estado, v_dpp_ativa
  from public.familia f
  where f.id = pode_executar.familia_id
  for share;
  if not found then
    raise exception 'pode_executar: família % não existe', pode_executar.familia_id
      using errcode = 'P0002';
  end if;

  -- família mesclada: vale o estado mais restritivo entre ela e a que ficou
  v_vigente := privado.familia_vigente(pode_executar.familia_id);
  if v_vigente is distinct from pode_executar.familia_id then
    select greatest(v_estado, f.estado_sensivel), v_dpp_ativa and f.automacoes_dpp_ativas
      into v_estado, v_dpp_ativa
    from public.familia f
    where f.id = v_vigente
    for share;
  end if;

  if v_usa_dpp and not v_dpp_ativa then
    v_motivo := 'automacoes_dpp_desligadas';
  elsif privado.freio_permite(v_categoria, v_estado) then
    return true;
  else
    v_motivo := v_estado::text;
  end if;

  -- aborto: fica registrado, com o motivo (PRD 8.2)
  if pode_executar.execucao_id is not null then
    update public.automacao_execucao e
       set status = 'abortada_freio',
           motivo_aborto = v_motivo
     where e.id = pode_executar.execucao_id;
  else
    insert into public.automacao_execucao (automacao_id, familia_id, agendada_para, status, motivo_aborto)
    values (pode_executar.automacao_id, pode_executar.familia_id, pg_catalog.clock_timestamp(),
            'abortada_freio', v_motivo);
  end if;

  return false;
end;
$$;
comment on function privado.pode_executar(uuid, text, uuid) is 'Freio do motor (PRD 8.2, invariante 3): aplica privado.freio_permite à categoria da automação e ao estado da família (família mesclada: o mais restritivo entre ela e a que ficou). [0161] Automação usa_dpp em família com automacoes_dpp_ativas = false aborta com motivo automacoes_dpp_desligadas. No aborto grava automacao_execucao com status abortada_freio e o motivo (marca a execução passada em execucao_id, ou cria uma). Sem família: executa. Sem grant.';
revoke execute on function privado.pode_executar(uuid, text, uuid) from public, anon, authenticated, service_role;

-- --- api.importar_cliente_legado -------------------------------------------
create function api.importar_cliente_legado(nome text, telefone_e164 text, dpp date, etapa text)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_nome    text := nullif(pg_catalog.btrim(importar_cliente_legado.nome), '');
  v_tel     text := pg_catalog.btrim(importar_cliente_legado.telefone_e164);
  v_etapa   text := pg_catalog.btrim(importar_cliente_legado.etapa);
  v_uid     uuid := auth.uid();
  v_pacote  uuid;
  v_familia uuid;
  v_pessoa  uuid;
  v_oport   uuid;
  v_contr   uuid;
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
  if importar_cliente_legado.dpp is null
     or importar_cliente_legado.dpp not between current_date - 60 and current_date + 300 then
    raise exception 'importar_cliente_legado: dpp_invalida' using errcode = '22023';
  end if;
  -- só etapas depois da assinatura e antes do nascimento (as seguintes pedem
  -- data de nascimento e alta, que a planilha não traz)
  if v_etapa is null or v_etapa not in ('assinado', 'pagamento_confirmado', 'nota_fiscal_emitida',
       'aguardando_consulta_prenatal', 'consulta_prenatal_agendada', 'consulta_realizada',
       'enfermeira_designada', 'aguardando_nascimento') then
    raise exception 'importar_cliente_legado: etapa_invalida' using errcode = '22023';
  end if;
  if exists (select 1 from public.pessoa p join public.familia f on f.id = p.familia_id
              where p.telefone_e164 = v_tel and f.mesclada_em_id is null) then
    raise exception 'importar_cliente_legado: telefone_ja_cadastrado' using errcode = '22023';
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

  insert into public.familia (nome_exibicao, dpp, automacoes_dpp_ativas, criado_por)
  values (v_nome, importar_cliente_legado.dpp, false, v_uid)
  returning id into v_familia;

  insert into public.pessoa (familia_id, papel, nome, telefone_e164, contato_principal, criado_por)
  values (v_familia, 'mae', v_nome, v_tel, true, v_uid)
  returning id into v_pessoa;

  -- desvio documentado no cabeçalho: dono da tabela insere direto na etapa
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

  return pg_catalog.jsonb_build_object('familia_id', v_familia, 'oportunidade_id', v_oport,
                                       'contrato_id', v_contr);
end;
$$;
comment on function api.importar_cliente_legado(text, text, date, text) is '[0161] Importa cliente que já assinou fora do sistema: família (automações de DPP desligadas), mãe, oportunidade no pipeline 2 direto na etapa (assinado até aguardando_nascimento; dono da tabela, sem privado.transicionar, ver cabeçalho da 0161), contrato assinado com assinado_fora_do_sistema. Não cria tarefa, mensagem, cobrança, execução de automação nem chamada externa. Erros 22023 "importar_cliente_legado: <código>". Diretoria, AAL2.';
revoke execute on function api.importar_cliente_legado(text, text, date, text) from public, anon, service_role;
grant execute on function api.importar_cliente_legado(text, text, date, text) to authenticated;

commit;
