-- Volta da 0164_importar_cliente_nascida_enfermeira.sql:
--   * privado.chegada_liberada volta ao corpo da 0141 (só cobrança paga ou
--     liberação manual). ATENÇÃO: famílias importadas sem cobrança voltam a
--     precisar da liberação manual da chegada.
--   * privado.ao_aceitar_titular volta ao corpo da 0107.
--   * api.importar_cliente_legado volta à assinatura e ao corpo da 0161
--     (quatro parâmetros, só até aguardando_nascimento, sem enfermeira).
-- Nada é apagado: famílias, acompanhamentos e designações já importados
-- ficam no banco.
begin;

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
              and exists (select 1 from public.cobranca c where c.contrato_id = k.id and c.status = 'paga'))
      or exists (select 1 from privado.chegada_liberacao l where l.acompanhamento_id = p_acompanhamento)
$$;
revoke all on function privado.chegada_liberada(uuid) from public, anon, authenticated, service_role;
comment on function privado.chegada_liberada(uuid) is '[0141] Verdadeiro quando o contrato do acompanhamento (mesma família) está assinado e tem cobrança paga, ou quando há liberação manual. Sem grant.';

create or replace function privado.ao_aceitar_titular() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  perform privado.parabens_nascimento_tarefa(
    (select a.familia_id from public.acompanhamento a where a.id = new.acompanhamento_id));
  return null;
end;
$$;
comment on function privado.ao_aceitar_titular() is '[0107] Gatilho AFTER INSERT OR UPDATE de designacao: titular aceita chama privado.parabens_nascimento_tarefa (que só age com o nascimento registrado). Não fala com a família: só abre ou atualiza a tarefa interna.';
revoke execute on function privado.ao_aceitar_titular() from public, anon, authenticated, service_role;

drop function if exists api.importar_cliente_legado(text, text, date, text, date, date, text);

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
