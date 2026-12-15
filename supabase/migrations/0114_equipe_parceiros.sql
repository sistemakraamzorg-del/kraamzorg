-- =============================================================================
-- 0114_equipe_parceiros.sql · PRD D-40 (coluna "Equipe e parceiros")
--
-- Depende da 0113 (valores enfermeira e prestador em classificacao_contato).
--
--   1. privado.agente_estado_conversa: os dois valores novos entram na lista
--      de não lead. Sem isso a conversa cairia no modo vendas e a Isadora
--      responderia a enfermeira como se fosse lead. Única linha que muda em
--      relação à 0053; o resto é a definição viva do banco.
--   2. Reconhecimento automático: conversa não classificada, sem família, com
--      o telefone de uma profissional ativa vira enfermeira (gatilho na
--      conversa e na profissional, mais a passada única nas que já existem).
--   3. privado.classificar_contato: o único lugar que troca a classificação
--      pelas funções novas. Recusa conversa de quem já contratou. Não envia
--      mensagem e não mexe em etapa de oportunidade.
--   4. api.marcar_equipe, api.voltar_para_leads e api.pipeline_equipe:
--      comercial, coordenação e diretoria.
-- =============================================================================

-- --- 1. modo nao_lead para os valores novos ---------------------------------------
CREATE OR REPLACE FUNCTION privado.agente_estado_conversa(conversa_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_c           public.conversa;
  v_tel         text;
  v_equipe      boolean := false;
  v_plantao     boolean := false;
  v_whitelist   boolean := false;
  v_agente_modo text;
  v_familia     uuid;
  v_estado      public.estado_sensivel;
  v_nao_contatar boolean := false;
  v_cliente     boolean := false;
  v_contratou   boolean := false;
  v_atendimento boolean := false;
  v_nao_lead    boolean;
  v_pausa       boolean;
  v_modo        text;
  v_motivo      text;
  v_handoff     boolean;
begin
  select c.* into v_c from public.conversa c where c.id = agente_estado_conversa.conversa_id;
  if not found then
    return null;
  end if;

  v_tel := privado.telefone_normalizado(v_c.telefone_e164);
  if v_tel is not null then
    v_equipe := exists (select 1 from public.perfil p
                        where p.ativo and privado.telefone_normalizado(p.telefone_e164) = v_tel)
             or exists (select 1 from public.profissional pr
                        where pr.ativa and privado.telefone_normalizado(pr.telefone_e164) = v_tel);
    v_plantao := exists (select 1 from privado.agente_lista_telefones('plantao_telefones') t(n) where t.n = v_tel);
    v_whitelist := exists (select 1 from privado.agente_lista_telefones('agente_whitelist') t(n) where t.n = v_tel);
  end if;

  v_agente_modo := privado.agente_parametro('agente_modo') #>> '{}';
  if v_agente_modo is null or v_agente_modo not in ('desligado', 'teste', 'producao') then
    v_agente_modo := 'desligado';
  end if;

  if v_c.familia_id is not null then
    v_familia := privado.familia_vigente(v_c.familia_id);
    select greatest(f.estado_sensivel, fv.estado_sensivel), f.nao_contatar or fv.nao_contatar
      into v_estado, v_nao_contatar
    from public.familia f
    join public.familia fv on fv.id = v_familia
    where f.id = v_c.familia_id;

    v_atendimento := exists (
      select 1 from public.acompanhamento a
      where a.familia_id in (v_c.familia_id, v_familia));
    v_cliente := v_atendimento
      or exists (
        select 1 from public.oportunidade o
        where o.familia_id in (v_c.familia_id, v_familia)
          and o.estagio_p2 in ('assinado', 'cobranca_gerada', 'pagamento_confirmado', 'nota_fiscal_emitida', 'aguardando_consulta_prenatal',
                               'consulta_prenatal_agendada', 'consulta_realizada', 'enfermeira_designada',
                               'aguardando_nascimento', 'bebe_nasceu', 'aguardando_alta', 'atendimento_liberado',
                               'intercorrencia', 'distrato'));
  end if;
  v_cliente := v_cliente or v_c.classificacao = 'cliente';
  v_contratou := v_cliente;
  v_cliente := v_cliente or v_estado = 'atencao';

  -- [0114, D-40] enfermeira e prestador também não são lead
  v_nao_lead := v_c.classificacao in ('candidata', 'fornecedor', 'consultorio', 'parceiro_medico', 'outro',
                                      'enfermeira', 'prestador');
  v_handoff := exists (select 1 from public.handoff h
                       where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido'));
  -- [0053] A pausa não vence enquanto a transferência estiver aberta ou
  -- assumida (A-01): só sai quando a equipe resolve ou devolve à Isadora
  -- (privado.retomar_agente limpa agente_pausado_ate).
  v_pausa := v_c.agente_pausado_ate is not null
             and (v_c.agente_pausado_ate > pg_catalog.now() or v_handoff);

  if v_equipe or v_plantao then
    v_modo := 'silencio';
    v_motivo := case when v_equipe then 'numero_equipe' else 'numero_plantao' end;
  elsif v_agente_modo = 'desligado' then
    v_modo := 'desligado';
    v_motivo := 'agente_desligado';
  elsif v_agente_modo = 'teste' and not v_whitelist then
    v_modo := 'teste';
    v_motivo := 'fora_da_lista_de_teste';
  elsif v_estado in ('bloqueio_total', 'encerrado_sensivel') then
    v_modo := 'humano_nominal';
    v_motivo := 'freio_' || v_estado::text;
  elsif v_c.agente_encerrado_em is not null then
    v_modo := 'humano_comercial';
    v_motivo := v_c.agente_encerrado_motivo;
  elsif v_nao_lead then
    v_modo := 'nao_lead';
    v_motivo := v_c.classificacao::text;
  elsif v_pausa then
    v_modo := 'pausado';
    v_motivo := v_c.agente_pausa_motivo;
  elsif v_cliente then
    v_modo := 'cliente';
    v_motivo := case when v_estado = 'atencao' then 'freio_atencao' else 'cliente' end;
  else
    v_modo := 'vendas';
    v_motivo := null;
  end if;

  return pg_catalog.jsonb_build_object(
    'conversa_id', v_c.id,
    'familia_id', v_familia,
    'familia_conversa_id', v_c.familia_id,
    'pessoa_id', v_c.pessoa_id,
    'modo', v_modo,
    'motivo', v_motivo,
    'agente_modo', v_agente_modo,
    'na_whitelist', v_whitelist,
    'numero_equipe', v_equipe,
    'numero_plantao', v_plantao,
    'pausa', v_pausa,
    'pausado_ate', v_c.agente_pausado_ate,
    'agente_pausa_motivo', v_c.agente_pausa_motivo,
    'humano_comercial', v_c.agente_encerrado_em is not null,
    'agente_encerrado_em', v_c.agente_encerrado_em,
    'agente_encerrado_motivo', v_c.agente_encerrado_motivo,
    'estado_sensivel', v_estado,
    'nao_contatar', coalesce(v_nao_contatar, false),
    'cliente', v_cliente,
    'contratou', v_contratou,
    'atendimento', v_atendimento,
    'nao_lead', v_nao_lead,
    'classificacao', v_c.classificacao,
    'iniciada_por', v_c.iniciada_por,
    'handoff_aberto', v_handoff,
    'telefone_e164', v_c.telefone_e164
  );
end;
$function$;
comment on function privado.agente_estado_conversa(uuid) is 'Estado da conversa para o agente (PRD 11.7): modo na precedência silêncio, desligado, teste fora da lista, humano_nominal, humano_comercial, nao_lead, pausado, cliente, vendas; mais família vigente, freio, pausa, lista de teste e transferência aberta. [0053] Pausa com transferência aberta ou assumida não vence por prazo. [0114, D-40] enfermeira e prestador também são não lead. Nulo se a conversa não existe. Sem grant.';

-- --- 2. reconhecimento automático pelo telefone da profissional -------------------
create function privado.telefone_de_profissional(telefone text) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select exists (
    select 1 from public.profissional pr
    where pr.ativa
      and privado.telefone_normalizado(pr.telefone_e164) = privado.telefone_normalizado(telefone_de_profissional.telefone));
$$;
comment on function privado.telefone_de_profissional(text) is '[0114, D-40] Verdadeiro quando o telefone, normalizado, é o de uma profissional ativa. Sem grant.';
revoke execute on function privado.telefone_de_profissional(text) from public, anon, authenticated, service_role;

create function privado.conversa_reconhecer_equipe() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  -- só a conversa que ninguém classificou e que não é de família nenhuma
  if new.classificacao = 'nao_classificado' and new.familia_id is null
     and privado.telefone_de_profissional(new.telefone_e164) then
    new.classificacao := 'enfermeira';
  end if;
  return new;
end;
$$;
comment on function privado.conversa_reconhecer_equipe() is '[0114, D-40] Gatilho da conversa: não classificada, sem família e com telefone de profissional ativa nasce (ou passa a ser) enfermeira. Sem grant.';
revoke execute on function privado.conversa_reconhecer_equipe() from public, anon, authenticated, service_role;

create trigger reconhecer_equipe before insert or update of telefone_e164 on public.conversa
  for each row execute function privado.conversa_reconhecer_equipe();

create function privado.profissional_reconhecer_conversas() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.ativa and new.telefone_e164 is not null then
    update public.conversa c
       set classificacao = 'enfermeira'
     where c.classificacao = 'nao_classificado'
       and c.familia_id is null
       and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(new.telefone_e164);
  end if;
  return null;
end;
$$;
comment on function privado.profissional_reconhecer_conversas() is '[0114, D-40] Gatilho da profissional: ao cadastrar, ativar ou trocar o telefone, as conversas não classificadas e sem família desse número viram enfermeira. Sem grant.';
revoke execute on function privado.profissional_reconhecer_conversas() from public, anon, authenticated, service_role;

create trigger reconhecer_conversas after insert or update of telefone_e164, ativa on public.profissional
  for each row execute function privado.profissional_reconhecer_conversas();

-- passada única nas conversas que já existem
update public.conversa c
   set classificacao = 'enfermeira'
 where c.classificacao = 'nao_classificado'
   and c.familia_id is null
   and privado.telefone_de_profissional(c.telefone_e164);

-- --- 3. troca de classificação pelas funções novas --------------------------------
create function privado.classificar_contato(conversa_id uuid, classificacao public.classificacao_contato)
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c public.conversa;
begin
  select c.* into v_c from public.conversa c where c.id = classificar_contato.conversa_id for update;
  if not found then
    raise exception 'equipe:conversa_nao_encontrada' using errcode = 'P0002';
  end if;
  if v_c.classificacao = classificar_contato.classificacao then
    return false;
  end if;
  -- quem já contratou nunca sai do atendimento por um toque no quadro
  if (privado.agente_estado_conversa(v_c.id) ->> 'contratou')::boolean then
    raise exception 'equipe:conversa_de_cliente' using errcode = 'P0001';
  end if;

  update public.conversa c set classificacao = classificar_contato.classificacao where c.id = v_c.id;

  -- como em agente.marcar_nao_lead: quem não é lead não recebe o follow-up já agendado
  if classificar_contato.classificacao not in ('nao_classificado', 'lead') then
    update public.automacao_execucao e
       set status = 'cancelada', motivo_aborto = 'nao_lead'
     where e.automacao_id = 'followup_d1' and e.status = 'agendada'
       and e.payload ->> 'conversa_id' = v_c.id::text;
  end if;

  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (auth.uid(), 'contato_classificado', 'conversa', v_c.id::text,
          pg_catalog.jsonb_build_object('classificacao', v_c.classificacao),
          pg_catalog.jsonb_build_object('classificacao', classificar_contato.classificacao),
          privado.origem_atual(), privado.ip_requisicao());
  return true;
end;
$$;
comment on function privado.classificar_contato(uuid, public.classificacao_contato) is '[0114, D-40] Troca a classificação de uma conversa, com log contato_classificado. Recusa conversa de quem já contratou (equipe:conversa_de_cliente). Saindo de lead, cancela o followup_d1 agendado. Não envia mensagem e não muda etapa de oportunidade. Devolve se mudou. Sem grant.';
revoke execute on function privado.classificar_contato(uuid, public.classificacao_contato) from public, anon, authenticated, service_role;

-- --- 4. funções da tela -------------------------------------------------------------
create function api.marcar_equipe(categoria text, conversa_id uuid default null, familia_id uuid default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_n  integer := 0;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if marcar_equipe.categoria is null
     or marcar_equipe.categoria not in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico') then
    raise exception 'equipe:categoria_invalida' using errcode = '22023';
  end if;
  if (marcar_equipe.conversa_id is null) = (marcar_equipe.familia_id is null) then
    raise exception 'equipe:informe_conversa_ou_familia' using errcode = '22023';
  end if;

  for v_id in
    select c.id from public.conversa c
    where c.id = marcar_equipe.conversa_id
       or (marcar_equipe.familia_id is not null and c.familia_id = marcar_equipe.familia_id)
    order by c.id
  loop
    perform privado.classificar_contato(v_id, marcar_equipe.categoria::public.classificacao_contato);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    raise exception 'equipe:sem_conversa' using errcode = 'P0002';
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'conversas', v_n);
end;
$$;
comment on function api.marcar_equipe(text, uuid, uuid) is '[0114, D-40] "É da equipe ou parceiro": classifica a conversa (ou as conversas da família do cartão) como enfermeira, prestador, fornecedor ou parceiro_medico. Comercial, coordenação ou diretoria, AAL pela regra do perfil. Recusa conversa de quem já contratou e família sem conversa. Não envia mensagem e não muda etapa.';
revoke execute on function api.marcar_equipe(text, uuid, uuid) from public, anon, service_role;
grant execute on function api.marcar_equipe(text, uuid, uuid) to authenticated;

create function api.voltar_para_leads(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c       public.conversa;
  v_destino public.classificacao_contato;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select c.* into v_c from public.conversa c where c.id = voltar_para_leads.conversa_id;
  if not found then
    raise exception 'equipe:conversa_nao_encontrada' using errcode = 'P0002';
  end if;
  if v_c.classificacao not in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio') then
    return pg_catalog.jsonb_build_object('ok', true, 'alterado', false, 'classificacao', v_c.classificacao);
  end if;
  -- número de profissional ativa: a Isadora fica em silêncio de qualquer jeito (11.7)
  if privado.telefone_de_profissional(v_c.telefone_e164) then
    raise exception 'equipe:numero_de_profissional' using errcode = 'P0001';
  end if;

  -- lead quando há oportunidade aberta (como em privado.agente_garantir_familia); senão, sem classificação
  v_destino := case when v_c.familia_id is not null
                         and (privado.agente_oportunidade_aberta(v_c.familia_id)).id is not null
                    then 'lead' else 'nao_classificado' end;
  perform privado.classificar_contato(v_c.id, v_destino);
  return pg_catalog.jsonb_build_object('ok', true, 'alterado', true, 'classificacao', v_destino);
end;
$$;
comment on function api.voltar_para_leads(uuid) is '[0114, D-40] "Voltar para leads": a conversa marcada como equipe ou parceiro volta a lead (família com oportunidade aberta) ou a não classificada. Comercial, coordenação ou diretoria. Recusa número de profissional ativa (equipe:numero_de_profissional): esse sai da coluna corrigindo o cadastro da profissional.';
revoke execute on function api.voltar_para_leads(uuid) from public, anon, service_role;
grant execute on function api.voltar_para_leads(uuid) to authenticated;

create function api.pipeline_equipe()
  returns table (conversa_id uuid, nome text, categoria text, familia_id uuid, ultima_atividade_em timestamptz, automatico boolean)
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return query
    select c.id,
           coalesce(pr.nome, nullif(pg_catalog.btrim(c.nome_contato_salvo), ''),
                    nullif(pg_catalog.btrim(c.nome_whatsapp), ''), c.telefone_e164),
           c.classificacao::text,
           c.familia_id,
           coalesce(greatest(c.ultima_entrada_em, c.ultima_saida_em), c.criado_em),
           pr.nome is not null
    from public.conversa c
    left join lateral (
      select p.nome from public.profissional p
      where p.ativa
        and privado.telefone_normalizado(p.telefone_e164) = privado.telefone_normalizado(c.telefone_e164)
      order by p.criado_em
      limit 1) pr on true
    where c.classificacao in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio')
    order by 5 desc;
end;
$$;
comment on function api.pipeline_equipe() is '[0114, D-40] Cartões da coluna "Equipe e parceiros" do quadro 1: conversas classificadas como enfermeira, prestador, fornecedor, parceiro_medico, candidata ou consultorio, com o nome (o do cadastro da profissional quando o telefone é dela), a categoria, a família ligada e a última atividade. automatico diz se o número é de profissional ativa. Comercial, coordenação ou diretoria.';
revoke execute on function api.pipeline_equipe() from public, anon, service_role;
grant execute on function api.pipeline_equipe() to authenticated;
