-- 0134: cadências B (decisão do casal), G (20 semanas) e H (presente), decisão
-- Gabriel 17/12 (docs/sessoes/r12-cadencias-b-g-h.md). B ou H substitui a A no
-- silêncio da família, nunca as duas; resposta da família para a cadência; a janela
-- e o "uma mensagem de conteúdo por dia" de hoje continuam (pode_enviar_mensagem).
-- Corpos: registrar_marco da 0079, atualizar_lead e agendar_followup_d1 da 0075,
-- followups_devidos da 0094, com as mudanças marcadas [0134].
-- Volta: supabase/voltas/0134_cadencias_b_g_h.volta.sql
begin;

-- -----------------------------------------------------------------------------
-- 1. Qual cadência vale para a conversa (decisão Gabriel 17/12)
-- -----------------------------------------------------------------------------
create or replace function privado.agente_cadencia_tipo(familia_id uuid, ultima_entrada_em timestamptz) returns text
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_o public.oportunidade;
begin
  if agente_cadencia_tipo.familia_id is null then
    return 'a';
  end if;
  v_o := privado.agente_oportunidade_aberta(agente_cadencia_tipo.familia_id);
  if v_o.para_quem = 'presente' then
    return 'h';
  end if;
  -- o marco vale só para o silêncio em que foi gravado: resposta nova da família desliga a B
  if (v_o.qualificacao ->> 'decisao_casal_em')::timestamptz >= agente_cadencia_tipo.ultima_entrada_em then
    return 'b';
  end if;
  return 'a';
end;
$$;
comment on function privado.agente_cadencia_tipo(uuid, timestamptz) is '[0134, decisão Gabriel 17/12] Cadência antes da reunião para este silêncio: h (oportunidade.para_quem = presente), b (marco decisao_casal gravado depois da última mensagem da família) ou a. H vence B. Nunca duas. Sem grant.';

create or replace function privado.agente_cadencia_conversa(familia_id uuid, ultima_entrada_em timestamptz) returns numeric[]
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_base numeric[] := privado.agente_cadencia();
  v_max  integer := coalesce(privado.agente_parametro_numero('agente_cadencia_max_toques'), 4)::integer;
  v_dias numeric[];
begin
  -- sem cadência A configurada, nenhuma sai (o mesmo interruptor de hoje)
  if pg_catalog.cardinality(v_base) = 0 then
    return v_base;
  end if;
  v_dias := case privado.agente_cadencia_tipo(agente_cadencia_conversa.familia_id, agente_cadencia_conversa.ultima_entrada_em)
              when 'h' then array[2, 5]::numeric[]
              when 'b' then array[1, 3, 7]::numeric[]
              else v_base end;
  if v_max >= 1 and pg_catalog.cardinality(v_dias) > v_max then
    v_dias := v_dias[1:v_max];
  end if;
  return v_dias;
end;
$$;
comment on function privado.agente_cadencia_conversa(uuid, timestamptz) is '[0134, decisão Gabriel 17/12] Dias sem resposta até cada retorno, por conversa: H (presente) 2 e 5, B (decisão do casal) 1, 3 e 7, senão privado.agente_cadencia(). Nunca mais que agente_cadencia_max_toques; vazio quando a cadência A não está configurada. Sem grant.';

-- -----------------------------------------------------------------------------
-- 2. Marco, ficha e motor
-- -----------------------------------------------------------------------------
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
                                      'fechou_com_outro', 'decisao_casal') then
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

    when 'decisao_casal' then
      -- [0134, decisão Gabriel 17/12] a família vai conversar com o parceiro: a cadência B
      -- substitui a A neste silêncio (privado.agente_cadencia_tipo). O nome do parceiro é
      -- dado comercial da oportunidade, nunca da ficha clínica.
      v_texto := pg_catalog.left(privado.campo_livre(privado.mascarar_documentos(registrar_marco.valor)), 60);
      update public.oportunidade o
         set qualificacao = o.qualificacao || pg_catalog.jsonb_build_object('decisao_casal_em', pg_catalog.now())
                            || case when v_texto is null then '{}'::jsonb
                                    else pg_catalog.jsonb_build_object('parceiro_nome', v_texto) end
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
comment on function agente.registrar_marco(uuid, text, text) is 'Apêndice A [v4.3]: pdf_enviado, sessao_interesse, quer_contratar (qualificacao.quer_contratar_em), proximo_contato (data ou semanas-alvo pela DPP), nao_contatar (cancela conteúdo e marketing agendados), nutricao (P1 para nutricao, sem cancelar a cadência), anotacao_comercial (texto curto, mascarado, guardado em qualificacao.anotacoes_comerciais, as 10 últimas, para o resumo do Leonardo) [0134] decisao_casal (qualificacao.decisao_casal_em e, se veio o nome, parceiro_nome: liga a cadência B), e, [0075, D-23], sem_interesse (P1 para nutricao, cancela follow-ups e retorno combinado; antes ia para perdido) e fechou_com_outro (a pessoa informou que fechou com outra empresa ou outra solução: P1 para perdido com motivo optou_outro_servico, de qualquer estágio do P1, inclusive nutricao, direto e sem passar por em_conversa_ia [0079]; cancela follow-ups, retorno e régua). Os dois gravam qualificacao.retornos_parados_em, que impede o motor de agendar cadência nova enquanto o P1 estiver em nutricao ou perdido. Nenhum marco leva a nao_qualificado. Grava evento na linha do tempo.';

create or replace function agente.atualizar_lead(conversa_id uuid, dados jsonb) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_dados       jsonb := atualizar_lead.dados;
  v_c           public.conversa;
  v_fam         uuid;
  v_f           public.familia;
  v_o           public.oportunidade;
  v_p           public.pessoa;
  v_gravados    text[] := '{}';
  v_ignorados   text[] := '{}';
  v_avisos      text[] := '{}';
  v_chave       text;
  v_valor       jsonb;
  v_texto       text;
  v_nome        text;
  v_dpp         date;
  v_semanas     integer;
  v_dias        integer;
  v_bool        boolean;
  v_cob         jsonb;
  v_cidade      text;
  v_bairro      text;
  v_uf          text;
  v_plano       uuid;
  v_origem      public.origem_lead;
  v_qualif      jsonb := '{}'::jsonb;
  v_terminou    boolean;
  v_limiar      integer;
  v_ref_antiga  date;
  v_nova        uuid;
  v_pessoa_nova uuid;
  v_nova_familia boolean := false;
  v_aviso       text;
  v_hoje        date := privado.agente_hoje();
  v_aceitas     constant text[] := array['nome', 'para_quem', 'dpp', 'semanas', 'cidade', 'bairro', 'uf',
                                         'primeira_gestacao', 'primeiro_bebe', 'gemelar', 'gemeos', 'rede_apoio',
                                         'principal_preocupacao', 'parceiro_participa', 'plano_interesse', 'plano',
                                         'pagamento_preferido', 'pagamento', 'origem', 'historico_sensivel',
                                         'quer_contratar', 'sem_interesse', 'fechou_com_outro', 'nutricao',
                                         'decisao_casal', 'nome_parceiro', 'nome_gestante'];
begin
  perform privado.agente_contexto();

  -- 0. dados: objeto jsonb (um texto JSON com o objeto dentro também vale)
  if pg_catalog.jsonb_typeof(v_dados) = 'string' then
    begin
      v_dados := (v_dados #>> '{}')::jsonb;
    exception
      when others then
        v_dados := null;
    end;
  end if;
  if v_dados is null or pg_catalog.jsonb_typeof(v_dados) <> 'object' then
    raise exception 'atualizar_lead: dados precisa ser um objeto' using errcode = '22023';
  end if;

  select c.* into v_c from public.conversa c where c.id = atualizar_lead.conversa_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  if v_c.classificacao not in ('nao_classificado', 'lead', 'cliente') then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_e_lead');
  end if;

  select pg_catalog.array_agg(k) into v_ignorados
  from pg_catalog.jsonb_object_keys(v_dados) k
  where k <> all (v_aceitas);
  v_ignorados := coalesce(v_ignorados, '{}');

  -- 1. família, pessoa e oportunidade
  v_nome := privado.campo_livre(v_dados ->> 'nome');
  v_fam := privado.agente_garantir_familia(v_c.id, true, v_nome);
  select c.* into v_c from public.conversa c where c.id = v_c.id;

  -- 2. DPP (a DPP escrita vale mais que as semanas)
  if v_dados ? 'dpp' then
    v_dpp := privado.agente_data(v_dados ->> 'dpp');
    if v_dpp is null then
      v_avisos := v_avisos || 'dpp_invalida'::text;
    end if;
  end if;
  if v_dpp is null and v_dados ? 'semanas' then
    v_texto := v_dados ->> 'semanas';
    v_semanas := nullif(pg_catalog.substring(v_texto, '([0-9]+)'), '')::integer;
    v_dias := coalesce(nullif(pg_catalog.substring(v_texto, '[0-9]+[^0-9]+([0-9]+)'), '')::integer, 0);
    if v_semanas is null or v_dias > 6 then
      v_avisos := v_avisos || 'semanas_invalidas'::text;
    else
      -- ig(dpp, data) = data − (dpp − 280 dias) (PRD 6.10 regra 7)
      v_dpp := v_hoje + (280 - (v_semanas * 7 + v_dias));
    end if;
  end if;

  -- 3. regra 12: gestação nova de família que já terminou um atendimento
  select f.* into v_f from public.familia f where f.id = v_fam;
  if v_dpp is not null and v_dpp > v_hoje then
    v_terminou := v_f.data_nascimento is not null
               or exists (select 1 from public.acompanhamento a
                          where a.familia_id = v_fam
                            and a.estado in ('encerrado', 'interrompido_familia', 'interrompido_clinico'));
    v_ref_antiga := coalesce(v_f.data_nascimento, v_f.dpp);
    begin
      select d.nova_gestacao_dias into v_limiar from privado.config_deduplicacao() d;
    exception
      when others then
        v_limiar := 0;
    end;
    if v_terminou and (v_ref_antiga is null or v_dpp - v_ref_antiga > coalesce(v_limiar, 0)) then
      insert into public.familia (nome_exibicao, cidade_id, regiao_id, bairro, cidade_informada, municipio_codigo_ibge, origem)
      values (v_f.nome_exibicao, v_f.cidade_id, v_f.regiao_id, v_f.bairro, v_f.cidade_informada, v_f.municipio_codigo_ibge,
              v_f.origem)
      returning id into v_nova;
      insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
      values (v_nova, 'lead_entrou', 'lead_entrou',
              pg_catalog.jsonb_build_object('origem', 'agente', 'conversa_id', v_c.id, 'nova_gestacao', true), false);
      select p.* into v_p from public.pessoa p where p.id = v_c.pessoa_id;
      if v_p.id is not null then
        insert into public.pessoa (familia_id, papel, nome, telefone_e164, email, contato_principal)
        values (v_nova, v_p.papel, v_p.nome, v_p.telefone_e164, v_p.email, true)
        returning id into v_pessoa_nova;
      end if;
      update public.conversa c set familia_id = v_nova, pessoa_id = v_pessoa_nova where c.id = v_c.id;
      perform privado.agente_garantir_familia(v_c.id, true, v_nome);
      update public.familia f set dpp = v_dpp where f.id = v_nova;
      perform privado.vincular_nova_gestacao(v_nova, v_fam);
      v_fam := v_nova;
      v_nova_familia := true;
    end if;
  end if;

  select f.* into v_f from public.familia f where f.id = v_fam;
  select c.* into v_c from public.conversa c where c.id = v_c.id;
  v_o := privado.agente_oportunidade_aberta(v_fam);

  -- 4. campos da família
  if v_dpp is not null then
    update public.familia f set dpp = v_dpp where f.id = v_fam and f.dpp is distinct from v_dpp;
    v_gravados := v_gravados || 'dpp'::text;
  end if;

  v_bool := privado.agente_booleano(coalesce(v_dados -> 'primeira_gestacao', v_dados -> 'primeiro_bebe'));
  if v_bool is not null then
    update public.familia f set primeira_gestacao = v_bool where f.id = v_fam;
    v_gravados := v_gravados || 'primeira_gestacao'::text;
  end if;

  v_bool := privado.agente_booleano(coalesce(v_dados -> 'gemelar', v_dados -> 'gemeos'));
  if v_bool is not null then
    update public.familia f set gemelar = v_bool where f.id = v_fam;
    v_gravados := v_gravados || 'gemelar'::text;
  end if;

  -- historico_sensivel: só verdadeiro ou falso, nunca detalhe (11.11, K-21)
  if v_dados ? 'historico_sensivel' then
    v_bool := privado.agente_booleano(v_dados -> 'historico_sensivel');
    if v_bool is null and pg_catalog.jsonb_typeof(v_dados -> 'historico_sensivel') = 'string'
       and privado.normalizar_local(v_dados ->> 'historico_sensivel') is not null then
      v_bool := true;   -- veio texto: marca só o sim, o detalhe é descartado
    end if;
    if v_bool is not null then
      update public.familia f set historico_sensivel = v_bool where f.id = v_fam;
      v_gravados := v_gravados || 'historico_sensivel'::text;
    end if;
  end if;

  if v_dados ? 'cidade' or v_dados ? 'bairro' then
    v_cidade := coalesce(privado.campo_livre(v_dados ->> 'cidade'), v_f.cidade_informada);
    v_bairro := coalesce(privado.campo_livre(v_dados ->> 'bairro'), v_f.bairro);
    v_uf := v_dados ->> 'uf';
    v_cob := privado.agente_cobertura(v_cidade, v_bairro, v_uf);
    update public.familia f
       set cidade_informada = v_cidade,
           bairro = v_bairro,
           cidade_id = (v_cob ->> 'cidade_id')::uuid,
           municipio_codigo_ibge = (v_cob ->> 'municipio_codigo_ibge')::integer,
           regiao_id = (v_cob ->> 'regiao_id')::uuid
     where f.id = v_fam;
    v_gravados := v_gravados || 'cidade'::text;
  end if;

  if v_dados ? 'origem' then
    begin
      v_origem := pg_catalog.replace(privado.normalizar_local(v_dados ->> 'origem'), ' ', '_')::public.origem_lead;
      update public.familia f set origem = v_origem where f.id = v_fam and f.origem = 'desconhecida';
      v_gravados := v_gravados || 'origem'::text;
    exception
      when invalid_text_representation then
        v_avisos := v_avisos || 'origem_desconhecida'::text;
    end;
  end if;

  -- 5. pessoa e nome de exibição
  if v_nome is not null then
    if v_c.pessoa_id is not null then
      update public.pessoa p set nome = v_nome where p.id = v_c.pessoa_id;
    end if;
    update public.familia f
       set nome_exibicao = v_nome
     where f.id = v_fam
       and f.nome_exibicao in (coalesce(privado.campo_livre(v_c.nome_whatsapp), ''), coalesce(v_c.telefone_e164, ''), v_c.id::text);
    v_gravados := v_gravados || 'nome'::text;
  end if;

  -- 6. oportunidade
  if v_o.id is not null then
    if v_dados ? 'para_quem' then
      v_texto := privado.normalizar_local(v_dados ->> 'para_quem');
      v_texto := case
                   when v_texto in ('propria', 'ela mesma', 'eu', 'para mim', 'mim') then 'propria'
                   when v_texto like '%presente%' then 'presente'
                   when v_texto is not null then 'outro'
                 end;
      if v_texto is not null then
        update public.oportunidade o set para_quem = v_texto where o.id = v_o.id;
        if v_texto = 'propria' and v_c.pessoa_id is not null then
          update public.pessoa p set papel = 'mae' where p.id = v_c.pessoa_id and p.papel = 'responsavel';
        elsif v_texto = 'presente' and v_c.pessoa_id is not null then
          update public.pessoa p set papel = 'presenteador' where p.id = v_c.pessoa_id and p.papel = 'responsavel';
        end if;
        v_gravados := v_gravados || 'para_quem'::text;
      end if;
    end if;

    if v_dados ? 'plano_interesse' or v_dados ? 'plano' then
      v_texto := privado.normalizar_local(coalesce(v_dados ->> 'plano_interesse', v_dados ->> 'plano'));
      select pc.id into v_plano from public.pacote pc
      where pc.ativo and privado.normalizar_local(pc.nome) = v_texto
      limit 1;
      if v_plano is not null then
        update public.oportunidade o set plano_interesse_pacote_id = v_plano where o.id = v_o.id;
        v_gravados := v_gravados || 'plano_interesse'::text;
      else
        v_avisos := v_avisos || 'plano_desconhecido'::text;
      end if;
    end if;

    v_texto := privado.campo_livre(coalesce(v_dados ->> 'pagamento_preferido', v_dados ->> 'pagamento'));
    if v_texto is not null then
      update public.oportunidade o set pagamento_preferido = v_texto where o.id = v_o.id;
      v_gravados := v_gravados || 'pagamento_preferido'::text;
    end if;

    -- qualificacao: rede_apoio, principal_preocupacao (só o tema),
    -- parceiro_participa
    if privado.campo_livre(v_dados ->> 'rede_apoio') is not null then
      v_qualif := v_qualif || pg_catalog.jsonb_build_object('rede_apoio', privado.campo_livre(v_dados ->> 'rede_apoio'));
    end if;
    if privado.campo_livre(v_dados ->> 'principal_preocupacao') is not null then
      v_qualif := v_qualif || pg_catalog.jsonb_build_object('principal_preocupacao',
                                                           privado.campo_livre(v_dados ->> 'principal_preocupacao'));
    end if;
    v_bool := privado.agente_booleano(v_dados -> 'parceiro_participa');
    if v_bool is not null then
      v_qualif := v_qualif || pg_catalog.jsonb_build_object('parceiro_participa', v_bool);
    end if;
    -- [0134, decisão Gabriel 17/12] nomes para os textos das cadências B ({parceiro}) e H
    -- ({gestante}): dado comercial da oportunidade, nunca da ficha clínica
    v_texto := pg_catalog.left(privado.campo_livre(privado.mascarar_documentos(v_dados ->> 'nome_parceiro')), 60);
    if v_texto is not null then
      v_qualif := v_qualif || pg_catalog.jsonb_build_object('parceiro_nome', v_texto);
    end if;
    v_texto := pg_catalog.left(privado.campo_livre(privado.mascarar_documentos(v_dados ->> 'nome_gestante')), 60);
    if v_texto is not null then
      v_qualif := v_qualif || pg_catalog.jsonb_build_object('gestante_nome', v_texto);
    end if;
    if v_qualif <> '{}'::jsonb then
      update public.oportunidade o set qualificacao = o.qualificacao || v_qualif where o.id = v_o.id;
      v_gravados := v_gravados || array(select pg_catalog.jsonb_object_keys(v_qualif));
    end if;

    -- 7. pipeline pela máquina de estado (só o pipeline 1)
    v_o := privado.agente_oportunidade_aberta(v_fam);
    select f.* into v_f from public.familia f where f.id = v_fam;
    if v_o.pipeline = 1 and v_o.estagio_p2 is null then
      -- [0075, D-23] nutricao também reabre: é para lá que vai quem recusou ou sumiu
      if v_o.estagio_p1 in ('perdido', 'nao_qualificado', 'fora_de_cobertura', 'nutricao')
         and (v_dpp is not null or v_dados ? 'cidade' or v_dados ? 'bairro')
         and not coalesce(privado.agente_booleano(v_dados -> 'sem_interesse'), false)
         and not coalesce(privado.agente_booleano(v_dados -> 'fechou_com_outro'), false)
         and not coalesce(privado.agente_booleano(v_dados -> 'nutricao'), false) then
        v_aviso := privado.agente_transicionar(v_o.id, 'em_conversa_ia', 'agente: família voltou a escrever');
        if v_aviso is not null then
          v_avisos := v_avisos || v_aviso;
        else
          -- voltou a conversar: a cadência da Isadora volta a valer
          update public.oportunidade o set qualificacao = o.qualificacao - 'retornos_parados_em' where o.id = v_o.id;
        end if;
        v_o := privado.agente_oportunidade_aberta(v_fam);
      end if;
      if v_f.cidade_informada is not null or v_f.bairro is not null then
        v_cob := privado.agente_cobertura(v_f.cidade_informada, v_f.bairro, null);
      end if;
      if v_cob ->> 'status' = 'nao_atendida' and v_o.estagio_p1 in ('em_conversa_ia', 'qualificado') then
        v_aviso := privado.agente_transicionar(v_o.id, 'fora_de_cobertura', 'agente: cidade fora da cobertura');
        if v_aviso is not null then v_avisos := v_avisos || v_aviso; end if;
      elsif v_o.estagio_p1 = 'em_conversa_ia'
            and (v_f.dpp is not null or v_f.data_nascimento is not null)
            and v_cob ->> 'status' in ('atendida', 'confirmar') then
        v_aviso := privado.agente_transicionar(v_o.id, 'qualificado', 'agente: DPP e cobertura informadas');
        if v_aviso is not null then v_avisos := v_avisos || v_aviso; end if;
      end if;
    end if;
  end if;

  -- 8. marcos
  if coalesce(privado.agente_booleano(v_dados -> 'quer_contratar'), false) then
    perform agente.registrar_marco(v_c.id, 'quer_contratar', null);
    v_gravados := v_gravados || 'quer_contratar'::text;
  end if;
  if coalesce(privado.agente_booleano(v_dados -> 'sem_interesse'), false) then
    v_texto := (agente.registrar_marco(v_c.id, 'sem_interesse', null)) ->> 'erro';
    if v_texto is not null then v_avisos := v_avisos || v_texto; end if;
    v_gravados := v_gravados || 'sem_interesse'::text;
  end if;
  -- [0075, D-23] fechou com outra empresa ou outra solução: o único caminho para perdido
  if coalesce(privado.agente_booleano(v_dados -> 'fechou_com_outro'), false) then
    v_texto := (agente.registrar_marco(v_c.id, 'fechou_com_outro', null)) ->> 'erro';
    if v_texto is not null then v_avisos := v_avisos || v_texto; end if;
    v_gravados := v_gravados || 'fechou_com_outro'::text;
  end if;
  -- [0075, D-23] vai pensar, achou caro, deixou para depois: nutrição, e a cadência continua
  if coalesce(privado.agente_booleano(v_dados -> 'nutricao'), false) then
    v_texto := (agente.registrar_marco(v_c.id, 'nutricao', null)) ->> 'erro';
    if v_texto is not null then v_avisos := v_avisos || v_texto; end if;
    v_gravados := v_gravados || 'nutricao'::text;
  end if;

  -- [0134] vai conversar com o parceiro: marco que liga a cadência B
  if coalesce(privado.agente_booleano(v_dados -> 'decisao_casal'), false) then
    v_texto := (agente.registrar_marco(v_c.id, 'decisao_casal', v_dados ->> 'nome_parceiro')) ->> 'erro';
    if v_texto is not null then v_avisos := v_avisos || v_texto; end if;
    v_gravados := v_gravados || 'decisao_casal'::text;
  end if;

  -- 9. score (os gatilhos do P17 já recalculam; a chamada direta deixa o
  --    resultado pronto nesta mesma resposta e nunca derruba a gravação)
  begin
    perform privado.calcular_score(v_fam);
  exception
    when others then
      v_avisos := v_avisos || 'score_nao_calculado'::text;
  end;
  perform privado.agente_contexto();

  v_o := privado.agente_oportunidade_aberta(v_fam);
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'familia_id', v_fam,
    'nova_familia', v_nova_familia,
    'estagio', coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text),
    'cobertura', v_cob ->> 'status',
    'campos_gravados', pg_catalog.to_jsonb(v_gravados),
    'campos_ignorados', pg_catalog.to_jsonb(v_ignorados),
    'avisos', pg_catalog.to_jsonb(v_avisos));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.atualizar_lead(uuid, jsonb) is 'Apêndice A [v4.2]: cria família, pessoa e oportunidade quando faltam (deduplica pelo telefone), grava nome, para quem, DPP ou semanas (converte em DPP pela data de hoje), cidade e bairro (texto sempre em cidade_informada; cidade_id ou municipio_codigo_ibge conforme a cobertura), historico_sensivel só como verdadeiro ou falso, primeiro bebê, gemelar, rede de apoio, principal preocupação (só o tema), parceiro, plano de interesse, pagamento preferido, origem; quer_contratar, sem_interesse e, [0075, D-23], fechou_com_outro e nutricao viram marcos (sem_interesse e nutricao levam a nutricao; só fechou_com_outro leva a perdido); regra 12 do 6.10; move o pipeline 1 pela máquina de estado ([0075] reabre também quem está em nutricao e volta a informar DPP ou cidade); [0134] decisao_casal vira marco (cadência B) e nome_parceiro e nome_gestante vão para qualificacao.parceiro_nome e gestante_nome (dado comercial); recalcula o score. Devolve campos gravados, ignorados e avisos.';

create or replace function privado.agendar_followup_d1() returns integer
  language plpgsql
  volatile
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cad   numeric[] := privado.agente_cadencia();
  v_etapa integer;
  v_auto  text;
  v_n     integer := 0;
  v_i     integer;
  v_op    uuid;
begin
  if pg_catalog.cardinality(v_cad) = 0 then
    return 0;
  end if;

  -- família respondeu de novo depois do agendamento: a execução velha (baseada
  -- na resposta anterior) deixa de valer e a cadência recomeça
  update public.automacao_execucao e
     set status = 'cancelada'
    from public.conversa c
   where e.automacao_id in ('followup_d1', 'followup_d3_d14')
     and e.status = 'agendada'
     and c.id = (e.payload ->> 'conversa_id')::uuid
     and c.ultima_entrada_em > (e.payload ->> 'ultima_entrada_em')::timestamptz;

  -- [0134] B (3 etapas) e H (2 etapas) trocam os dias por conversa: o laço cobre a maior
  for v_etapa in 1 .. greatest(pg_catalog.cardinality(v_cad), 3) loop
    v_auto := case when v_etapa = 1 then 'followup_d1' else 'followup_d3_d14' end;
    if not coalesce((select a.ativa from public.automacao a where a.id = v_auto), false) then
      continue;
    end if;

    insert into public.automacao_execucao (automacao_id, familia_id, agendada_para, payload, status)
    select v_auto, c.familia_id, pg_catalog.clock_timestamp(),
           pg_catalog.jsonb_build_object('conversa_id', c.id, 'ultima_entrada_em', c.ultima_entrada_em, 'etapa', v_etapa),
           'agendada'
    from public.conversa c
    join public.familia f on f.id = c.familia_id
    where c.familia_id is not null
      and c.classificacao = 'lead'
      and c.agente_encerrado_em is null
      and c.ultima_entrada_em is not null
      and v_etapa <= pg_catalog.cardinality(privado.agente_cadencia_conversa(c.familia_id, c.ultima_entrada_em))
      and c.ultima_entrada_em <= pg_catalog.clock_timestamp() - pg_catalog.make_interval(secs => ((privado.agente_cadencia_conversa(c.familia_id, c.ultima_entrada_em))[v_etapa] * 86400)::double precision)
      and f.mesclada_em_id is null
      -- [0075, D-23] a família disse que não quer ou que fechou com outra empresa: nenhum
      -- retorno novo enquanto a marca existir e ela continuar em nutricao ou perdido. A marca
      -- sai na reabertura (atualizar_lead); se o estágio andou por outra porta (reunião
      -- marcada, equipe), a marca deixa de valer sozinha.
      and not exists (select 1 from privado.agente_oportunidade_aberta(c.familia_id) o
                      where o.qualificacao ? 'retornos_parados_em'
                        and o.estagio_p2 is null and o.estagio_p1 in ('nutricao', 'perdido'))
      and not exists (select 1 from public.handoff h where h.conversa_id = c.id and h.status in ('aberto', 'assumido'))
      -- reunião marcada ou feita: a cadência antes da reunião acabou
      and not exists (select 1 from public.sessao_venda s
                      where s.familia_id = privado.familia_vigente(c.familia_id) and s.status in ('agendada', 'realizada'))
      -- só a etapa seguinte à última enviada neste silêncio
      and (select pg_catalog.count(*) from public.automacao_execucao e
           where e.automacao_id in ('followup_d1', 'followup_d3_d14') and e.status = 'executada'
             and e.payload ->> 'conversa_id' = c.id::text
             and (e.payload ->> 'ultima_entrada_em')::timestamptz = c.ultima_entrada_em) = v_etapa - 1
      -- quem nunca respondeu à abertura recebe no máximo dois contatos
      and (v_etapa <= 2 or (select pg_catalog.count(*) from public.mensagem m
                            where m.conversa_id = c.id and m.direcao = 'entrada') > 1)
      and not exists (
        select 1 from public.automacao_execucao e
        where e.automacao_id in ('followup_d1', 'followup_d3_d14')
          and e.payload ->> 'conversa_id' = c.id::text
          and (e.payload ->> 'ultima_entrada_em')::timestamptz >= c.ultima_entrada_em
          and coalesce((e.payload ->> 'etapa')::integer, 1) = v_etapa
      );
    get diagnostics v_i = row_count;
    v_n := v_n + v_i;
  end loop;

  -- [0075, D-23] recebeu a cadência inteira neste silêncio (duas etapas para quem nunca
  -- respondeu à abertura) e não respondeu: nutrição, o destino padrão de quem não avança.
  -- A resposta da família depois disso reabre a conversa em agente.atualizar_lead.
  if privado.agente_parametro_ligado('agente_nutricao_apos_cadencia') then
    for v_op in
      select distinct o.id
      from public.conversa c
      join public.familia f on f.id = c.familia_id
      cross join lateral privado.agente_oportunidade_aberta(c.familia_id) o
      where c.classificacao = 'lead'
        and c.ultima_entrada_em is not null
        and f.mesclada_em_id is null
        and o.pipeline = 1 and o.estagio_p2 is null
        and o.estagio_p1 in ('novo', 'em_conversa_ia', 'qualificado')
        and not exists (select 1 from public.handoff h where h.conversa_id = c.id and h.status in ('aberto', 'assumido'))
        and (select pg_catalog.count(*) from public.automacao_execucao e
             where e.automacao_id in ('followup_d1', 'followup_d3_d14') and e.status = 'executada'
               and e.payload ->> 'conversa_id' = c.id::text
               and (e.payload ->> 'ultima_entrada_em')::timestamptz = c.ultima_entrada_em)
            >= case when (select pg_catalog.count(*) from public.mensagem m
                          where m.conversa_id = c.id and m.direcao = 'entrada') > 1
                    then pg_catalog.cardinality(privado.agente_cadencia_conversa(c.familia_id, c.ultima_entrada_em))
                    else least(2, pg_catalog.cardinality(privado.agente_cadencia_conversa(c.familia_id, c.ultima_entrada_em))) end
    loop
      perform privado.agente_transicionar(v_op, 'nutricao', 'motor: cadência sem resposta');
    end loop;
  end if;
  return v_n;
end;
$$;
comment on function privado.agendar_followup_d1() is 'Agenda a cadência da Isadora antes da reunião (PRD 10.1, D-21): uma execução por etapa (1 em followup_d1; 2 e 3 em followup_d3_d14) para a conversa de lead sem resposta há os dias de agente_cadencia_dias, sem transferência aberta, sem reunião agendada ou realizada, fora de humano_comercial, só a etapa seguinte à última enviada neste silêncio e no máximo 2 etapas para quem nunca respondeu à abertura. [0075, D-23] Nunca agenda para a família com qualificacao.retornos_parados_em (disse sem_interesse ou fechou_com_outro) enquanto o P1 estiver em nutricao ou perdido e, com parametro.agente_nutricao_apos_cadencia ligado, leva o P1 de novo, em_conversa_ia ou qualificado para nutricao quando a cadência inteira saiu neste silêncio sem resposta. [0134] Os dias e o número de etapas vêm de privado.agente_cadencia_conversa: presente (H) 2 e 5, decisão do casal (B) 1, 3 e 7, senão a cadência A. Nunca executa: agente.followups_devidos consome. O nome ficou por compatibilidade. Resposta nova da família cancela o agendamento velho. Sem grant.';

create or replace function agente.followups_devidos() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cad       numeric[] := privado.agente_cadencia();
  v_n_ctx     integer := coalesce(privado.agente_parametro_numero('agente_followup_contexto_mensagens'), 0)::integer;
  v_lim       numeric := privado.agente_parametro_numero('agente_followup_similaridade');
  v_rec       public.automacao_execucao;
  v_conv      public.conversa;
  v_estado    jsonb;
  v_pode      jsonb;
  v_cancelar  text;
  v_o         public.oportunidade;
  v_chave     text;
  v_texto     text;
  v_nome      text;
  v_horas_sem integer;
  v_etapa     integer;
  v_dias      numeric;
  v_motivo    text;
  v_nunca     boolean;
  v_reoferecer boolean := false;
  v_itens     jsonb := '[]'::jsonb;
  v_ctx       jsonb;
  v_reservadas integer := 0;
  v_canceladas integer := 0;
  v_abortadas  integer := 0;
  v_aguardando integer := 0;
  v_enviados   jsonb;
  v_hoje       date := privado.agente_hoje();
  v_total      integer;
  v_max        integer := coalesce(privado.agente_parametro_numero('agente_cadencia_max_toques'), 4)::integer;
  v_retorno    integer := privado.agente_parametro_numero('agente_retorno_longo_prazo_semanas')::integer;
  v_lote       integer := coalesce(privado.agente_parametro_numero('agente_proativos_lote_max'), 0)::integer;
  v_sem_ig     integer;
  v_promete    boolean;
  v_dpp        date;
  v_cidade     text;
  v_depos      text[];
  v_depo       text;
  v_unica      text;
  v_legado     text;
  v_vars       jsonb;
  v_tipo       text;
  v_cadc       numeric[];
  v_meses      text[] := array['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
                               'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
begin
  perform privado.agente_contexto();
  perform privado.liberar_reservas_proativos();
  if pg_catalog.cardinality(v_cad) = 0 then
    return pg_catalog.jsonb_build_object('ok', true, 'itens', '[]'::jsonb, 'aviso', 'parametro_agente_cadencia_dias_ausente',
                                         'validador', pg_catalog.jsonb_build_object('listas', privado.agente_parametro('validador_listas')),
                                         'enviados_hoje', '[]'::jsonb, 'limite_similaridade', v_lim);
  end if;

  for v_rec in
    select e.*
    from public.automacao_execucao e
    where e.automacao_id in ('followup_d1', 'followup_d3_d14')
      and e.status = 'agendada'
      and e.agendada_para <= pg_catalog.clock_timestamp()
      and not (coalesce(e.payload, '{}'::jsonb) ? 'reservada_em')
    order by e.agendada_para
    for update of e skip locked
  loop
    -- lote: o resto fica para a próxima rodada (nada reservado, nada preso)
    exit when v_lote > 0 and v_reservadas >= v_lote;
    v_cancelar := null;
    v_conv := null;
    v_etapa := coalesce((v_rec.payload ->> 'etapa')::integer, 1);
    -- [0134] cadência da conversa: A, B (decisão do casal) ou H (presente), nunca duas
    v_tipo := privado.agente_cadencia_tipo(v_rec.familia_id, (v_rec.payload ->> 'ultima_entrada_em')::timestamptz);
    v_cadc := privado.agente_cadencia_conversa(v_rec.familia_id, (v_rec.payload ->> 'ultima_entrada_em')::timestamptz);
    v_dias := v_cadc[least(v_etapa, pg_catalog.cardinality(v_cadc))];
    select c.* into v_conv from public.conversa c where c.id = (v_rec.payload ->> 'conversa_id')::uuid;

    if v_conv.id is null then
      v_cancelar := 'conversa_inexistente';
    else
      -- freio primeiro: pode_executar grava abortada_freio com o estado
      if v_rec.familia_id is not null and not privado.pode_executar(v_rec.familia_id, v_rec.automacao_id, v_rec.id) then
        v_abortadas := v_abortadas + 1;
        continue;
      end if;

      v_estado := privado.agente_estado_conversa(v_conv.id);
      v_cancelar := case
        when v_estado ->> 'modo' = 'silencio' then 'numero_equipe'
        when v_estado ->> 'agente_modo' = 'desligado' then 'agente_desligado'
        when v_estado ->> 'agente_modo' = 'teste' and not (v_estado ->> 'na_whitelist')::boolean then 'fora_da_lista_de_teste'
        when (v_estado ->> 'humano_comercial')::boolean then 'humano_comercial'
        when v_estado ->> 'modo' = 'humano_nominal' then 'humano_nominal'
        when (v_estado ->> 'nao_lead')::boolean or v_conv.classificacao <> 'lead' then 'nao_e_lead'
        when (v_estado ->> 'cliente')::boolean then 'cliente'
        -- [v4.3] reunião marcada ou feita: a cadência antes da reunião acabou
        when exists (select 1 from public.sessao_venda s
                     where s.familia_id = privado.familia_vigente(v_rec.familia_id) and s.status in ('agendada', 'realizada'))
          then 'reuniao_agendada_ou_realizada'
        when (v_estado ->> 'handoff_aberto')::boolean then 'transferencia_aberta'
        when (v_estado ->> 'pausa')::boolean then 'pausado'
        when (v_estado ->> 'nao_contatar')::boolean then 'nao_contatar'
        when v_conv.wa_jid is null then 'sem_jid'
        when v_conv.ultima_entrada_em is null
             or v_conv.ultima_entrada_em is distinct from (v_rec.payload ->> 'ultima_entrada_em')::timestamptz
             or v_conv.ultima_entrada_em > pg_catalog.now() - pg_catalog.make_interval(secs => (v_dias * 86400)::double precision)
          then 'familia_respondeu'
        when v_conv.ultima_saida_em is null or v_conv.ultima_saida_em < v_conv.ultima_entrada_em
          then 'sem_resposta_da_kraamzorg'
      end;

      if v_cancelar is null then
        v_pode := privado.pode_enviar_mensagem(v_rec.familia_id, 'conteudo');
        if not coalesce((v_pode ->> 'pode')::boolean, false) then
          if v_pode ->> 'motivo' in ('fora_da_janela', 'janela_nao_configurada', 'conteudo_ja_enviado_hoje') then
            v_aguardando := v_aguardando + 1;
            continue;
          end if;
          v_cancelar := coalesce(v_pode ->> 'motivo', 'pode_enviar_recusou');
        end if;
      end if;

      if v_cancelar is null then
        v_o := privado.agente_oportunidade_aberta(v_rec.familia_id);
        v_nunca := (select pg_catalog.count(*) from public.mensagem m
                    where m.conversa_id = v_conv.id and m.direcao = 'entrada') <= 1;
        v_total := pg_catalog.cardinality(v_cadc);
        select f.dpp, f.cidade_informada into v_dpp, v_cidade from public.familia f where f.id = v_rec.familia_id;
        v_vars := '{}'::jsonb;
        v_legado := null;
        v_unica := null;

        -- [0094, D-34] depoimento aprovado (parametro.agente_depoimentos_aprovados, lista vazia no
        -- repositório): um por família, sempre o mesmo, escolhido pelo id da conversa. Sem
        -- nenhum aprovado, o D+3 usa o outro motivo (a reunião de 30 minutos).
        select coalesce(pg_catalog.array_agg(pg_catalog.btrim(x.d) order by x.ord), '{}'::text[]) into v_depos
        from pg_catalog.jsonb_array_elements_text(
               case when pg_catalog.jsonb_typeof(privado.agente_parametro('agente_depoimentos_aprovados')) = 'array'
                    then privado.agente_parametro('agente_depoimentos_aprovados') else '[]'::jsonb end) with ordinality as x(d, ord)
        where pg_catalog.btrim(x.d) <> '';
        if pg_catalog.cardinality(v_depos) > 0 then
          v_depo := v_depos[((pg_catalog.hashtext(v_conv.id::text)::bigint & 2147483647) % pg_catalog.cardinality(v_depos))::integer + 1];
        else
          v_depo := null;
        end if;

        -- [0094, D-34] fora da área e DPP que já passou: mensagem única, sem insistir. A
        -- DPP só escolhe o texto; o retorno continua nascendo do silêncio da família
        -- (PRD 6.10, regra das quatro datas).
        if v_o.estagio_p2 is null and v_o.estagio_p1 = 'fora_de_cobertura' then
          v_unica := 'cadencia_j_fora_area';
        elsif v_dpp is not null and v_dpp < v_hoje then
          v_unica := 'cadencia_i_dpp_passou';
        end if;

        if v_unica is not null then
          if v_etapa > 1 then
            v_cancelar := 'mensagem_unica_ja_enviada';
          else
            v_chave := v_unica;
            v_motivo := case v_unica when 'cadencia_j_fora_area' then 'fora_da_area' else 'dpp_passou' end;
            v_vars := pg_catalog.jsonb_build_object('cidade', coalesce(v_cidade, ''));
          end if;
        elsif v_etapa > v_total then
          -- [0134] etapa agendada por uma cadência mais longa que a de agora
          v_cancelar := 'etapa_fora_da_cadencia';
        elsif v_tipo = 'h' then
          -- [0134, decisão Gabriel 17/12] H, presente: D+2 e D+5. Sem o nome da gestante,
          -- o texto sem o nome (nunca buraco)
          if v_etapa = 1 then
            v_motivo := 'presente';
            if v_o.qualificacao ->> 'gestante_nome' is not null then
              v_chave := 'cadencia_h_followup';
              v_vars := pg_catalog.jsonb_build_object('gestante', v_o.qualificacao ->> 'gestante_nome');
            else
              v_chave := 'cadencia_h_followup_sem_gestante';
            end if;
          else
            -- H não tem segundo texto: o encerramento da A sem promessa de data, só ele (o
            -- legado followup_d14 fala da "sua DPP" e quem lê não é a gestante). Sem ele
            -- aprovado, o D+5 não sai.
            v_chave := 'cadencia_a_d14_sem_data';
            v_motivo := 'respeitar_o_tempo';
          end if;
        elsif v_tipo = 'b' then
          -- [0134, decisão Gabriel 17/12] B, decisão do casal: D+1, D+3 e D+7
          v_motivo := 'decisao_casal';
          if v_etapa = 1 then
            if v_o.qualificacao ->> 'parceiro_nome' is not null then
              v_chave := 'cadencia_b_d1';
              v_vars := pg_catalog.jsonb_build_object('parceiro', v_o.qualificacao ->> 'parceiro_nome');
            else
              v_chave := 'cadencia_b_d1_sem_parceiro';
            end if;
          elsif v_etapa = 2 then
            v_chave := 'cadencia_b_d3';
          else
            v_chave := 'cadencia_b_d7';
          end if;
        elsif v_etapa = 1 then
          if v_o.pdf_enviado_em is not null then
            v_chave := 'cadencia_a_d1';
            v_legado := 'followup_d1_pos_pdf';
            v_motivo := 'esclarecer_apresentacao';
          elsif v_nunca then
            v_chave := 'followup_d1_pos_abertura';
            v_motivo := 'retomar_abertura';
          else
            -- cadência E: respondeu, mas nunca recebeu o preço
            v_chave := 'cadencia_e_toque_1';
            v_legado := 'followup_d1_pos_abertura';
            v_motivo := 'retomar_abertura';
          end if;
        elsif v_etapa = v_total and v_total >= 3 then
          -- a última etapa é sempre o encerramento (D+14): respeita o tempo e combina o retorno
          v_motivo := 'respeitar_o_tempo';
          -- a promessa de voltar na semana do retorno só vale com DPP e antes dessa semana; sem
          -- DPP ou já além dela o banco recusaria a data (registrar_marco), então o texto não promete
          v_sem_ig := case when v_dpp is null then null else (public.ig(v_dpp, v_hoje)).semanas end;
          v_promete := coalesce(v_retorno, 0) > 0 and v_sem_ig is not null and v_sem_ig < v_retorno;
          if v_promete then
            v_chave := 'cadencia_a_d14';
            v_vars := pg_catalog.jsonb_build_object('semanas', v_retorno::text);
          else
            v_chave := 'cadencia_a_d14_sem_data';
          end if;
          v_legado := 'followup_d14';
        elsif v_etapa = v_total - 1 and v_total >= 4 then
          -- D+7: disponibilidade real, sem número de vagas
          v_chave := case when v_dpp is not null then 'cadencia_a_d7' else 'cadencia_a_d7_sem_dpp' end;
          v_motivo := 'disponibilidade';
          if v_dpp is not null then
            v_vars := pg_catalog.jsonb_build_object('mes_dpp', v_meses[pg_catalog.date_part('month', v_dpp)::integer]);
          end if;
        elsif v_nunca then
          v_chave := 'sem_resposta_abertura_2';
          v_motivo := 'retomar_abertura';
        elsif v_o.pdf_enviado_em is null then
          v_chave := 'cadencia_e_d3';
          v_legado := 'followup_d3';
          v_motivo := 'apresentar_planos';
        elsif v_depo is not null then
          v_chave := 'cadencia_a_d3_prova_social';
          v_legado := 'followup_d3';
          v_motivo := 'prova_social';
          v_vars := pg_catalog.jsonb_build_object('depoimento', v_depo);
        else
          v_chave := 'followup_d3';
          v_motivo := 'oferecer_reuniao';
        end if;

        -- opções de horário oferecidas e vencidas sem escolha: nas etapas 1 e 2 o retorno retoma
        -- com opções atualizadas (o fluxo 3 consulta a agenda pelo fluxo 4 e preenche as
        -- variáveis opcao_1 e opcao_2; as etapas seguintes só respeitam o tempo da família)
        v_reoferecer := v_unica is null and v_etapa < 3
          and exists (select 1 from public.sessao_venda_opcao op
                      where op.conversa_id = v_conv.id and op.escolhida_em is null and op.descartada_em is null
                        and op.valida_ate <= pg_catalog.now())
          and not exists (select 1 from public.sessao_venda_opcao op
                          where op.conversa_id = v_conv.id and op.escolhida_em is null and op.descartada_em is null
                            and op.valida_ate > pg_catalog.now());
        if v_reoferecer then
          v_chave := 'opcoes_vencidas';
          v_legado := null;
          v_motivo := 'opcoes_vencidas';
          v_vars := '{}'::jsonb;
        end if;

        -- o texto do v4 vale quando aprovado; sem ele, o texto de antes (enquanto o Leonardo aprova)
        if v_cancelar is null then
          v_texto := privado.agente_texto(v_chave, true);
          if v_texto is null and v_legado is not null then
            v_texto := privado.agente_texto(v_legado, true);
            if v_texto is not null then
              v_chave := v_legado;
              v_vars := '{}'::jsonb;
              if v_motivo = 'prova_social' then
                v_motivo := 'oferecer_reuniao';
              end if;
            end if;
          end if;
          if v_texto is null then
            if v_unica is not null then
              -- I e J: sem o texto aprovado nada sai, mas a execução espera (não é cancelada): quando
              -- o Leonardo aprovar, a família ainda sem resposta recebe a mensagem única
              v_aguardando := v_aguardando + 1;
              continue;
            end if;
            v_cancelar := 'texto_nao_aprovado';
          end if;
        end if;
      end if;
    end if;

    if v_cancelar is not null then
      update public.automacao_execucao e
         set status = 'cancelada', motivo_aborto = v_cancelar
       where e.id = v_rec.id;
      v_canceladas := v_canceladas + 1;
      continue;
    end if;

    -- reserva: a próxima chamada não devolve esta execução de novo
    update public.automacao_execucao e
       set payload = coalesce(e.payload, '{}'::jsonb)
                     || pg_catalog.jsonb_build_object('reservada_em', pg_catalog.now(), 'chave_texto', v_chave)
     where e.id = v_rec.id;
    v_reservadas := v_reservadas + 1;

    v_nome := privado.agente_primeiro_nome(v_conv.id);
    v_horas_sem := pg_catalog.floor(pg_catalog.date_part('epoch', pg_catalog.now() - v_conv.ultima_entrada_em) / 3600)::integer;

    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('de', u.de, 'texto', u.texto) order by u.enviada_em, u.criado_em), '[]'::jsonb)
      into v_ctx
    from (
      select case when m.direcao = 'entrada' then 'familia'
                  when m.enviado_por = 'ia' then 'isadora'
                  when m.enviado_por = 'humano' then 'equipe'
                  else 'sistema' end as de,
             coalesce(nullif(pg_catalog.btrim(m.conteudo), ''), m.transcricao) as texto,
             m.enviada_em, m.criado_em
      from public.mensagem m
      where m.conversa_id = v_conv.id
      order by m.enviada_em desc, m.criado_em desc
      limit v_n_ctx
    ) u;

    v_itens := v_itens || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'execucao_id', v_rec.id,
      'conversa_id', v_conv.id,
      'wa_jid', v_conv.wa_jid,
      'nome', coalesce(v_nome, ''),
      'etapa', v_etapa,
      'etapas_total', v_total,
      'motivo', v_motivo,
      'chave_texto', v_chave,
      'precisa_agenda', v_chave = 'opcoes_vencidas',
      'prova_social', v_chave = 'cadencia_a_d3_prova_social',
      'depoimento', case when v_chave = 'cadencia_a_d3_prova_social' then v_depo end,
      'retorno_semanas', case when v_etapa = v_total and v_total >= 3 and v_chave = 'cadencia_a_d14' then v_retorno end,
      'texto_base', privado.aplicar_texto(v_texto, v_nome, v_vars),
      'tempo_sem_resposta', case when v_horas_sem >= 24
                                 then (v_horas_sem / 24)::text || case when v_horas_sem / 24 = 1 then ' dia' else ' dias' end
                                 else v_horas_sem::text || case when v_horas_sem = 1 then ' hora' else ' horas' end end,
      'data_hora', privado.formatar_data_hora(pg_catalog.now()),
      'ultimas_mensagens', v_ctx));
  end loop;

  -- mensagens proativas que saíram hoje, para a comparação por hash e semelhança
  -- no código (11.11 item 7); nunca vão para o modelo
  select coalesce(pg_catalog.jsonb_agg(m.conteudo), '[]'::jsonb) into v_enviados
  from public.automacao_execucao e
  join public.mensagem m on m.id = (e.payload ->> 'mensagem_id')::uuid
  where e.automacao_id in ('followup_d1', 'followup_d3_d14', 'reuniao_falta_remarcar', 'lembrete_sessao')
    and e.status = 'executada'
    and (e.executada_em at time zone 'America/Sao_Paulo')::date = privado.agente_hoje();

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'itens', v_itens,
    'validador', pg_catalog.jsonb_build_object('listas', privado.agente_parametro('validador_listas')),
    'enviados_hoje', v_enviados,
    'limite_similaridade', v_lim,
    'max_toques', v_max,
    'reservadas', v_reservadas,
    'canceladas', v_canceladas,
    'abortadas_freio', v_abortadas,
    'aguardando', v_aguardando);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.followups_devidos() is 'Apêndice A [0094, D-34] e PRD 19.4 nó 37: lista reservada dos retornos devidos da cadência de até quatro etapas (D+1, D+3, D+7 e D+14; followup_d1 e followup_d3_d14 agendados pelo motor), com freio, nao_contatar, pausa, transferência aberta, modo (nunca humano_comercial), reunião agendada ou realizada, lista de teste, conversa iniciada pela família, janela, uma mensagem de conteúdo por dia e os dias da etapa sem resposta. O texto é escolhido pela posição na cadência: a última etapa é o encerramento, a penúltima de uma cadência de quatro é a disponibilidade, a segunda é a prova social (só com depoimento aprovado em parametro.agente_depoimentos_aprovados, um por família) ou a reunião de 30 minutos; quem respondeu mas nunca recebeu o preço segue a cadência E; DPP que já passou (I) e fora da área (J) recebem uma mensagem única (sem o texto aprovado esperam, nada sai). Reserva no máximo parametro.agente_proativos_lote_max itens por chamada e libera antes a reserva presa há mais de parametro.agente_reserva_expira_minutos. O encerramento só promete o retorno às semanas do parâmetro com DPP e antes dessa semana; senão usa o texto sem data. O texto do v4 vale quando aprovado; senão o de antes. Nas etapas 1 e 2, com opções de horário vencidas sem escolha, o motivo é opcoes_vencidas e precisa_agenda vem verdadeiro. [0134] Presente (H: D+2 com cadencia_h_followup, D+5 só com cadencia_a_d14_sem_data aprovado, sem o legado) e decisão do casal (B: cadencia_b_d1, _d3, _d7) substituem a A; sem o nome, o texto sem o nome; etapa além da cadência da conversa é cancelada. Devolve {ok, itens: [{execucao_id, conversa_id, wa_jid, nome, etapa, etapas_total, motivo, chave_texto, precisa_agenda, prova_social, depoimento, retorno_semanas, texto_base, tempo_sem_resposta, data_hora, ultimas_mensagens}], validador, enviados_hoje, limite_similaridade, max_toques}.';

-- -----------------------------------------------------------------------------
-- 3. Textos (decisão Gabriel 17/12)
-- -----------------------------------------------------------------------------
-- B e H: aprovados. cadencia_b_na_hora e cadencia_h_abertura são resposta na conversa
-- (prompt), nunca retorno. As versões sem nome são o texto aprovado sem o nome.
update public.mensagem_modelo m
   set status = 'aprovado', aprovado_em = now(), atualizado_em = now()
 where m.chave in ('cadencia_b_na_hora', 'cadencia_b_d1', 'cadencia_b_d3', 'cadencia_b_d7', 'cadencia_h_abertura')
   and m.status = 'rascunho';

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status, aprovado_em) values
  ('cadencia_b_d1_sem_parceiro', 'whatsapp', 'familia',
   '{nome}, posso te mandar um resumo curto para você compartilhar? O que a enfermeira faz em casa e quantos dias. Assim fica fácil conversarem.',
   array['nome'], 'aprovado', now()),
  ('cadencia_h_followup_sem_gestante', 'whatsapp', 'familia',
   'Oi, {nome}! Conseguiu ver a data? Assim que tiver, me manda que eu já confiro a disponibilidade 🤍',
   array['nome'], 'aprovado', now()),
  -- G: a chave antiga (_26_semanas, rascunho) fica como está; a de 20 semanas é a que vale.
  -- Sem automação: o retorno às 20 semanas é a tarefa humana retorno_combinado.
  ('cadencia_g_20_semanas', 'whatsapp', 'familia',
   '{nome}, você está chegando às 20 semanas, quando a agenda para contratação abre. Nós trabalhamos com vagas limitadas. A Edilaine tem {opcao_1} para uma conversa com vocês. Fica bom?',
   array['nome', 'opcao_1'], 'aprovado', now())
on conflict (chave) do nothing;
-- cadencia_g_toque_1 continua rascunho: oferece garantir a data antes das 20 semanas,
-- o que a ata (nunca vender antes da 20ª) proíbe.

revoke execute on function privado.agente_cadencia_tipo(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function privado.agente_cadencia_conversa(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function privado.agendar_followup_d1() from public, anon, authenticated, service_role;

commit;
