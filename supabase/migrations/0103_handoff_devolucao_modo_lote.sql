-- =============================================================================
-- 0103 · Revisão 2: transferências da Isadora, modo visível e lote de leads
--
-- Achados da revisão 2 (pacote 2, com migração):
--   2 e 8   "Devolver à Isadora" fecha a transferência da falha do motor
--           (IA fora do ar) com desfecho próprio; a ficha deixa de dizer
--           "transferência aberta" quando a Isadora conduz.
--   9       a tela lê o modo do banco (agente_modo, lista de teste, equipe e
--           plantão) em leitura barata, sem chamar a regra de modo em cada linha.
--   10 e 16 mídia, áudio não transcrito e falha do motor reaproveitam a
--           transferência aberta da conversa; sem pausa ou com prazo vencido,
--           reavisam a equipe com o prefixo de atualização.
--   14      desfecho neutro "atendida_pela_equipe" para transferências que não
--           são do funil comercial.
--   23      sem mudança de freio (só coordenação desce o freio, como antes); o
--           estado sensível passa a aparecer no modo da conversa para a tela.
--   37      tentativas esgotadas voltam à varredura para a equipe ser avisada
--           (alerta pendente ou sem transferência aberta), sem rodar o modelo.
--   48      leads do site reservam um lote por rodada; o resto fica "aguardando".
--
-- Cada função redefinida parte da última definição existente, copiada
-- da migração de origem (indicada no cabeçalho do bloco). Migração nova:
-- não editar a 0103 depois de aplicada.
-- =============================================================================

-- ---- 2 e 8 (base: 0053) -------------------------------------------------------
create or replace function privado.retomar_agente(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c public.conversa;
  v_falha public.handoff;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);

  select c.* into v_c from public.conversa c where c.id = retomar_agente.conversa_id for update;
  if not found then
    raise exception 'retomar_agente: conversa % não existe', retomar_agente.conversa_id using errcode = 'P0002';
  end if;
  -- [0053] pausa vencida com transferência aberta continua pausa (A-01).
  if v_c.agente_encerrado_em is null
     and (v_c.agente_pausado_ate is null
          or (v_c.agente_pausado_ate <= pg_catalog.now()
              and not exists (select 1 from public.handoff h
                              where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido')))) then
    raise exception 'retomar_agente: a conversa já está com a Isadora (nem humano_comercial nem pausada)' using errcode = '22023';
  end if;

  -- [0103] 2 e 8: "Devolver à Isadora" resolve só a transferência da falha do motor
  -- (IA fora do ar), com desfecho próprio. Pedido da família, saúde, perda e
  -- estado sensível seguem abertos na equipe.
  for v_falha in
    select h.* from public.handoff h
    where h.conversa_id = v_c.id
      and h.status in ('aberto', 'assumido')
      and h.motivo = 'outro'
      and (h.dados -> 'falha') is not null
    for update
  loop
    update public.handoff h
       set status = 'resolvido',
           resolvido_em = pg_catalog.now(),
           dados = h.dados || pg_catalog.jsonb_build_object('desfecho', 'devolvida_a_isadora')
     where h.id = v_falha.id;

    insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
    values (auth.uid(), 'transferencia_resolvida', 'handoff', v_falha.id::text,
            pg_catalog.jsonb_build_object('status', v_falha.status),
            pg_catalog.jsonb_build_object('status', 'resolvido', 'desfecho', 'devolvida_a_isadora'),
            privado.origem_atual(), privado.ip_requisicao());
  end loop;

  update public.conversa c
     set agente_pausado_ate = null,
         agente_pausa_motivo = null,
         agente_encerrado_em = null,
         agente_encerrado_motivo = null
   where c.id = v_c.id;

  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (auth.uid(), 'agente_retomado', 'conversa', v_c.id::text,
          pg_catalog.jsonb_build_object('agente_encerrado_em', v_c.agente_encerrado_em,
                                        'agente_encerrado_motivo', v_c.agente_encerrado_motivo,
                                        'agente_pausado_ate', v_c.agente_pausado_ate),
          pg_catalog.jsonb_build_object('agente_encerrado_em', null, 'agente_pausado_ate', null),
          privado.origem_atual(), privado.ip_requisicao());

  if v_c.familia_id is not null then
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
    values (privado.familia_vigente(v_c.familia_id), 'agente_retomado', 'agente_retomado',
            pg_catalog.jsonb_build_object('conversa_id', v_c.id, 'estava_em', case when v_c.agente_encerrado_em is not null
                                                                               then 'humano_comercial' else 'pausado' end),
            false, auth.uid());
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'conversa_id', v_c.id,
                                       'estava_em', case when v_c.agente_encerrado_em is not null then 'humano_comercial' else 'pausado' end);
end;
$$;
comment on function privado.retomar_agente(uuid) is 'Botão "Devolver à Isadora" (P22 item 4, PRD 11.7 [v4.2], D-17): comercial, coordenação ou diretoria (privado.autorizar). Limpa agente_pausado_ate, agente_encerrado_em e agente_encerrado_motivo, grava log_auditoria (agente_retomado) e evento na ficha. Única saída de humano_comercial. [0103] Resolve a transferência da falha do motor (IA fora do ar) com desfecho devolvida_a_isadora; as demais seguem abertas. Sem grant: o app chega por api.retomar_agente.';

-- ---- 2 (base: 0028) ----------------------------------------------------------
create or replace function agente.ficha_para_agente(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_estado   jsonb;
  v_c        public.conversa;
  v_f        public.familia;
  v_o        public.oportunidade;
  v_p        public.pessoa;
  v_planos   jsonb := privado.agente_planos();
  v_hoje     date := privado.agente_hoje();
  v_ni       constant text := 'não informado';
  v_cob      jsonb;
  v_taxa_vis boolean := privado.agente_parametro_ligado('taxa_visivel_agente');
  v_pdf      jsonb := privado.agente_parametro('pdf_apresentacao');
  v_linhas   text[] := '{}';
  v_sessao   text;
  v_handoff  public.handoff;
  v_plano_nome text;
  v_quer     boolean := false;
  v_taxas    jsonb := '[]'::jsonb;
  v_agenda   jsonb;
  v_sit      text;
  v_ofertas  text;
  v_notas    text;
  v_bloco    integer;
  v_valores  text;
  v_semanas  text;
begin
  perform privado.agente_contexto();
  v_estado := privado.agente_estado_conversa(ficha_para_agente.conversa_id);
  if v_estado is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  select c.* into v_c from public.conversa c where c.id = ficha_para_agente.conversa_id;
  if (v_estado ->> 'familia_id') is not null then
    select f.* into v_f from public.familia f where f.id = (v_estado ->> 'familia_id')::uuid;
    v_o := privado.agente_oportunidade_aberta(v_f.id);
  end if;
  select p.* into v_p from public.pessoa p where p.id = v_c.pessoa_id;
  select h.* into v_handoff from public.handoff h
  where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido')
  order by h.criado_em desc limit 1;

  if v_f.id is not null and (v_f.cidade_informada is not null or v_f.bairro is not null) then
    v_cob := privado.agente_cobertura(v_f.cidade_informada, v_f.bairro, null);
  end if;
  if v_f.dpp is not null then
    v_semanas := (public.ig(v_f.dpp, v_hoje)).texto;
  end if;
  select pc.nome into v_plano_nome from public.pacote pc where pc.id = v_o.plano_interesse_pacote_id;
  v_quer := v_o.qualificacao ? 'quer_contratar_em';

  -- [v4.3] situação da agenda (PRD 19.4 nó 25): o que a Isadora pode dizer sobre a reunião
  v_agenda := privado.agenda_estado(v_c.id);
  v_sit := case v_agenda ->> 'estado'
             when 'agendada' then case when (v_agenda ->> 'remarcada')::boolean then 'remarcada' else 'agendada' end
             when 'aguardando_email' then 'aguardando e-mail'
             when 'horarios_enviados' then 'horários enviados'
             when 'faltou' then 'faltou'
             else 'sem reunião'
           end;
  v_ofertas := coalesce((select pg_catalog.string_agg((o ->> 'texto') || ' (id_opcao ' || (o ->> 'id_opcao') || ')', ' · ' order by ord)
                         from pg_catalog.jsonb_array_elements(coalesce(v_agenda -> 'opcoes', '[]'::jsonb)) with ordinality as x(o, ord)),
                        'nenhum');
  v_sessao := case when v_agenda ->> 'estado' = 'agendada'
                   then (v_agenda #>> '{reuniao,texto}') || ' · agendada em ' || (v_agenda #>> '{reuniao,agendada_em}')
                        || case when (v_agenda #>> '{reuniao,lembrete_enviado}')::boolean
                                then ' · lembrete enviado em ' || (v_agenda #>> '{reuniao,lembrete_em}') else '' end
                   else 'nenhuma'
              end;
  v_notas := (select pg_catalog.string_agg(n ->> 'texto', '; ' order by i)
              from pg_catalog.jsonb_array_elements(coalesce(v_o.qualificacao -> 'anotacoes_comerciais', '[]'::jsonb))
                     with ordinality as e(n, i));
  v_bloco := privado.agenda_bloco();

  v_linhas := array[
    'Nome: ' || coalesce(privado.campo_livre(v_p.nome), privado.campo_livre(v_c.nome_whatsapp), v_ni),
    'Para quem é o cuidado: ' || coalesce(case v_o.para_quem when 'propria' then 'ela mesma'
                                                             when 'presente' then 'presente para outra pessoa'
                                                             when 'outro' then 'outra pessoa' end, v_ni),
    'Semanas hoje: ' || case when v_f.data_nascimento is not null then 'bebê já nasceu'
                             when v_semanas is not null then v_semanas || ' · DPP ' || privado.formatar_data(v_f.dpp)
                                                              || ' (estimativa informada pela família)'
                             else v_ni end,
    'Bebê já nasceu: ' || case when v_f.data_nascimento is not null then 'sim' else 'não' end,
    'Cidade e bairro: ' || coalesce(nullif(pg_catalog.concat_ws(', ', privado.campo_livre(v_f.cidade_informada),
                                                                 privado.campo_livre(v_f.bairro)), ''), v_ni)
      || ' · cobertura: ' || coalesce(v_cob ->> 'status', v_ni)
      || case when v_cob is null then ''
              when coalesce((v_cob ->> 'tem_taxa')::boolean, false)
                then ', com taxa' || case when v_taxa_vis then ' de ' || privado.formatar_reais((v_cob ->> 'taxa_centavos')::bigint) else '' end
              else ', sem taxa' end,
    'Primeiro bebê: ' || case v_f.primeira_gestacao when true then 'sim' when false then 'não' else v_ni end
      || ' · Gemelar: ' || case when v_f.id is null then v_ni when v_f.gemelar then 'sim' else 'não' end,
    'Rede de apoio: ' || coalesce(privado.campo_livre(v_o.qualificacao ->> 'rede_apoio'), v_ni),
    'Principal preocupação: ' || coalesce(privado.campo_livre(v_o.qualificacao ->> 'principal_preocupacao'), v_ni),
    'Histórico sensível informado: ' || case when coalesce(v_f.historico_sensivel, false) then 'sim' else 'não' end,
    'Etapa: ' || coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text, 'novo')
      || ' · apresentação: ' || case when v_o.pdf_enviado_em is not null
                                      then 'enviada em ' || pg_catalog.to_char(v_o.pdf_enviado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
                                      else 'ainda não enviada' end,
    'Plano de interesse: ' || coalesce(v_plano_nome, v_ni)
      || ' · pagamento preferido: ' || coalesce(privado.campo_livre(v_o.pagamento_preferido), v_ni),
    'Anotações para o Leonardo: ' || coalesce(v_notas, 'nenhuma'),
    'Retorno combinado: ' || coalesce(privado.formatar_data(v_o.proximo_contato_em), 'nenhum'),
    -- [0103] 2: com a Isadora conduzindo, a transferência que ainda está na equipe
    -- não é "aberta" para o agente: a equipe já devolveu a conversa a ele
    case when v_handoff.id is null then 'Transferência aberta: não'
         when v_estado ->> 'modo' in ('vendas', 'cliente')
           then 'Transferência pendente na equipe: sim (' || v_handoff.motivo::text || '), a conversa foi devolvida à Isadora'
         else 'Transferência aberta: sim (' || v_handoff.motivo::text || ')' end,
    -- [v4.3] as quatro linhas da agenda (formato do prompt, PRD 19.4 nó 25)
    'Reunião inicial: online, com a Edilaine' || coalesce(', ' || v_bloco::text || ' minutos', '') || ', sem compromisso',
    'Situação da reunião: ' || v_sit,
    'Horários oferecidos hoje: ' || v_ofertas,
    'Reunião marcada: ' || v_sessao
  ];

  if v_taxa_vis then
    select coalesce(pg_catalog.jsonb_agg(distinct t.taxa), '[]'::jsonb) into v_taxas
    from (select coalesce(nullif(c.taxa_deslocamento_centavos, 0), r.taxa_deslocamento_centavos) as taxa
          from public.cidade c left join public.regiao r on r.id = c.regiao_id
          where c.atendida) t
    where t.taxa > 0;
  end if;

  select pg_catalog.string_agg(x.p ->> 'nome' || ': ' || (x.p ->> 'valor') || ' ou ' || (x.p ->> 'parcela_texto'), E'\n'
                               order by x.i)
    into v_valores
  from pg_catalog.jsonb_array_elements(v_planos) with ordinality as x(p, i);
  if v_taxa_vis and pg_catalog.jsonb_array_length(v_taxas) > 0 then
    select v_valores || E'\n' || pg_catalog.string_agg('Taxa de deslocamento: ' || privado.formatar_reais(t::bigint), E'\n')
      into v_valores
    from pg_catalog.jsonb_array_elements_text(v_taxas) t;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'ficha', pg_catalog.array_to_string(v_linhas, E'\n'),
    'modo', v_estado ->> 'modo',
    'data_hora', privado.formatar_data_hora(pg_catalog.now()),
    'semanas', v_semanas,
    'historico_sensivel', coalesce(v_f.historico_sensivel, false),
    'cobertura', v_cob ->> 'status',
    'estagio', coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text),
    'planos', (select pg_catalog.string_agg(
                        (p ->> 'nome') || ' · ' || coalesce(p ->> 'linha', '') || ' · ' || (p ->> 'dias') || ' dias · '
                        || pg_catalog.replace(p ->> 'horas_por_visita', '.', ',') || ' h por visita · '
                        || pg_catalog.replace(p ->> 'horas_totais', '.', ',') || ' h no total · '
                        || (p ->> 'valor') || ' · ' || (p ->> 'parcela_texto')
                        || coalesce(' · ' || (p ->> 'destaque'), '')
                        || coalesce(' · página ' || (p ->> 'pagina'), ''),
                        E'\n' order by x.i)
               from pg_catalog.jsonb_array_elements(v_planos) with ordinality as x(p, i)),
    'valores_permitidos', v_valores,
    'pdf_status', case when v_o.pdf_enviado_em is not null
                       then 'enviado em ' || pg_catalog.to_char(v_o.pdf_enviado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
                       else 'ainda não enviado' end,
    'agenda_estado', v_agenda ->> 'estado',
    'agenda_opcoes', v_agenda -> 'opcoes',
    'agenda_reuniao', v_agenda -> 'reuniao',
    'agenda_remarcada', coalesce((v_agenda ->> 'remarcada')::boolean, false),
    'valor', (select coalesce(pg_catalog.jsonb_object_agg(p ->> 'chave', p ->> 'valor'), '{}'::jsonb)
              from pg_catalog.jsonb_array_elements(v_planos) p)
             || pg_catalog.jsonb_build_object('minimo',
                  (select privado.formatar_reais(min((p ->> 'valor_centavos')::bigint))
                   from pg_catalog.jsonb_array_elements(v_planos) p where not (p ->> 'gemelar')::boolean)),
    'parcela', (select coalesce(pg_catalog.jsonb_object_agg(p ->> 'chave', p ->> 'parcela_texto'), '{}'::jsonb)
                from pg_catalog.jsonb_array_elements(v_planos) p),
    'pagina', pg_catalog.jsonb_build_object(
                'filho_unico', (select min((p ->> 'pagina')::integer) from pg_catalog.jsonb_array_elements(v_planos) p
                                where not (p ->> 'gemelar')::boolean),
                'gemelar', (select min((p ->> 'pagina')::integer) from pg_catalog.jsonb_array_elements(v_planos) p
                            where (p ->> 'gemelar')::boolean)),
    'validador', pg_catalog.jsonb_build_object(
                   'planos', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                       'nome', p ->> 'nome', 'apelidos', '[]'::jsonb,
                                       'valor_centavos', (p ->> 'valor_centavos')::bigint,
                                       'parcelas', (p ->> 'parcelas')::integer,
                                       'parcela_centavos', (p ->> 'valor_parcela_centavos')::bigint)), '[]'::jsonb)
                              from pg_catalog.jsonb_array_elements(v_planos) p),
                   'taxas_centavos', v_taxas,
                   'valor_minimo_centavos', (select min((p ->> 'valor_centavos')::bigint)
                                             from pg_catalog.jsonb_array_elements(v_planos) p
                                             where not (p ->> 'gemelar')::boolean),
                   'listas', privado.agente_parametro('validador_listas'),
                   'motivo_em_curso', v_handoff.motivo,
                   'quer_contratar', v_quer),
    'pdf', pg_catalog.jsonb_build_object(
             'url', coalesce(v_pdf ->> 'url', v_pdf ->> 'path'),
             'nome_arquivo', v_pdf ->> 'nome',
             'reenvio_janela_horas', coalesce(privado.agente_parametro_numero('pdf_reenvio_janela_horas'), 0),
             'enviado_em', v_o.pdf_enviado_em));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;

-- ---- 14 (base: 0017) ---------------------------------------------------------
-- [0103] 14: aceita o desfecho neutro atendida_pela_equipe (transferência que não é do funil)
create or replace function api.resolver_transferencia(handoff_id uuid, desfecho text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_h public.handoff;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if resolver_transferencia.desfecho is null
     or resolver_transferencia.desfecho not in ('formulario_enviado', 'sessao_marcada', 'condicao_negociada', 'sem_retorno', 'atendida_pela_equipe') then
    raise exception 'api.resolver_transferencia: desfecho deve ser formulario_enviado, sessao_marcada, condicao_negociada, sem_retorno ou atendida_pela_equipe'
      using errcode = '22023';
  end if;

  select h.* into v_h from public.handoff h where h.id = resolver_transferencia.handoff_id for update;
  if not found then
    raise exception 'api.resolver_transferencia: transferência % não existe', resolver_transferencia.handoff_id
      using errcode = 'P0002';
  end if;
  if v_h.status not in ('aberto', 'assumido') then
    raise exception 'api.resolver_transferencia: a transferência já está %', v_h.status
      using errcode = '22023';
  end if;

  update public.handoff h
     set status = 'resolvido',
         resolvido_em = pg_catalog.now(),
         dados = h.dados || pg_catalog.jsonb_build_object('desfecho', resolver_transferencia.desfecho)
   where h.id = v_h.id;

  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (auth.uid(), 'transferencia_resolvida', 'handoff', v_h.id::text,
          pg_catalog.jsonb_build_object('status', v_h.status),
          pg_catalog.jsonb_build_object('status', 'resolvido', 'desfecho', resolver_transferencia.desfecho),
          privado.origem_atual(), privado.ip_requisicao());

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'handoff_id', v_h.id,
    'desfecho', resolver_transferencia.desfecho,
    'conversa_id', v_h.conversa_id);
end;
$$;

-- ---- 10 e 16 (base: 0060) ----------------------------------------------------
create or replace function agente.registrar_handoff(
  conversa_id   uuid,
  motivo        text,
  resumo        text,
  solicitacao   text,
  dados         jsonb,
  origem        text,
  texto_familia text
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c           public.conversa;
  v_motivo      public.handoff_motivo;
  v_motivo_final public.handoff_motivo;
  v_avisos      text[] := '{}';
  v_dados       jsonb := registrar_handoff.dados;
  v_fluxo2      jsonb;
  v_fluxo3      jsonb;
  v_resumo      text := coalesce(nullif(pg_catalog.btrim(privado.mascarar_documentos(registrar_handoff.resumo)), ''), '');
  v_solic       text := nullif(pg_catalog.btrim(privado.mascarar_documentos(registrar_handoff.solicitacao)), '');
  v_texto       text := nullif(pg_catalog.btrim(privado.mascarar_documentos(registrar_handoff.texto_familia)), '');
  v_origem      text := coalesce(nullif(pg_catalog.btrim(registrar_handoff.origem), ''), 'agente');
  v_alerta      boolean;
  v_comercial   boolean;
  v_estado      jsonb;
  v_fam         uuid;
  v_matriz      jsonb;
  v_entrada     jsonb;
  v_em_curso    boolean := false;
  v_contratou   boolean;
  v_destino     public.handoff_destino;
  v_prioridade  public.prioridade;
  v_sla         timestamptz;
  v_janela      numeric;
  v_hash        text;
  v_h           public.handoff;
  v_reuso       boolean := false;
  v_atual       public.estado_sensivel;
  v_alvo        public.estado_sensivel;
  v_freio       text;
  v_o           public.oportunidade;
  v_humano_comercial boolean := false;
  v_encerrado_em timestamptz;   -- [v4.3] sempre nulo: quem grava agente_encerrado_em é a api de desfecho
  v_pausa_horas numeric;
  v_pausa_ate   timestamptz;
  v_nova_pausa  timestamptz;
  v_textos      jsonb;
  v_chave_grupo text;
  v_modelo      text;
  v_aprovado    boolean;
  v_opcoes      text;
  v_nome        text;
  v_resumo_int  text;
  v_link        text;
  v_rodape      text;
  v_prefixo     text;
  v_mensagem    text;
  v_grupo_jid   text;
  v_plantao     jsonb := '[]'::jsonb;
  v_instr_chave text;
  v_instr       text;
  v_legivel     text;
  v_nao_enviada text;
begin
  perform privado.agente_contexto();

  select c.* into v_c from public.conversa c where c.id = registrar_handoff.conversa_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;

  -- 0. entrada normalizada. Motivo fora do enum vira outro (19.3 nó 2).
  begin
    v_motivo := coalesce(nullif(pg_catalog.btrim(registrar_handoff.motivo), ''), 'outro')::public.handoff_motivo;
  exception
    when invalid_text_representation then
      v_motivo := 'outro';
      v_avisos := v_avisos || 'motivo_desconhecido'::text;
  end;
  if pg_catalog.jsonb_typeof(v_dados) = 'string' then
    begin
      v_dados := (v_dados #>> '{}')::jsonb;
    exception
      when others then
        v_dados := null;
    end;
  end if;
  if v_dados is null or pg_catalog.jsonb_typeof(v_dados) <> 'object' then
    v_dados := '{}'::jsonb;
  end if;
  v_fluxo2 := case when pg_catalog.jsonb_typeof(v_dados -> '_fluxo2') = 'object' then v_dados -> '_fluxo2' else '{}'::jsonb end;
  v_fluxo3 := case when pg_catalog.jsonb_typeof(v_dados -> '_fluxo3') = 'object' then v_dados -> '_fluxo3' else '{}'::jsonb end;
  v_dados := v_dados - '_fluxo3';

  v_alerta := v_motivo in ('saude', 'perda', 'estado_sensivel_escreveu');
  v_comercial := v_motivo in ('contratar', 'reuniao', 'condicao_comercial', 'cobertura_taxa', 'reembolso_fiscal',
                              'parceiro_medico', 'duvida_sem_resposta', 'outro', 'reuniao_realizada');

  -- 1. humano_comercial (11.7): o texto novo vai para a transferência
  --    aberta, sem novo aviso ao grupo
  if coalesce(privado.agente_booleano(v_fluxo3 -> 'acrescentar_ao_aberto'), false) and not v_alerta then
    select h.* into v_h
    from public.handoff h
    where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido')
    order by h.criado_em desc
    limit 1
    for update;
    if v_h.id is not null then
      update public.handoff h
         set dados = h.dados || pg_catalog.jsonb_build_object(
               'acrescimos', coalesce(h.dados -> 'acrescimos', '[]'::jsonb)
                             || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
                                  'em', pg_catalog.now(), 'texto', coalesce(v_solic, v_texto))))
       where h.id = v_h.id;
    end if;
    -- [v4.3] humano_comercial sem transferência aberta (a equipe já resolveu a anterior): a
    -- mensagem nova abre uma transferência reuniao_realizada, para o Leonardo ver que a
    -- família escreveu, e segue o caminho normal abaixo. Fora do humano_comercial não abre nada.
    if v_h.id is not null or v_c.agente_encerrado_em is null then
      return pg_catalog.jsonb_build_object(
        'ok', true, 'handoff_id', v_h.id, 'duplicado', true, 'acrescentado', v_h.id is not null,
        'atualizacao', false, 'mensagem_grupo', null, 'grupo_jid', null, 'plantao', '[]'::jsonb,
        'instrucao_agente', null, 'instrucao_chave', null, 'pausa_horas', null,
        'humano_comercial', v_c.agente_encerrado_em is not null);
    end if;
    -- [0060] conversa que a equipe assumiu (A-01), e não passada ao Leonardo pela
    -- reunião realizada: a mensagem nova abre uma transferência genérica, sem o
    -- aviso de "reunião realizada" ao grupo.
    v_motivo := case when v_c.agente_encerrado_motivo = 'assumida_pela_equipe'
                     then 'outro'::public.handoff_motivo
                     else 'reuniao_realizada'::public.handoff_motivo end;
  end if;

  -- 2. família mínima (o freio precisa de onde ficar, 19.3 nó 12)
  v_estado := privado.agente_estado_conversa(v_c.id);
  v_fam := (v_estado ->> 'familia_id')::uuid;
  if v_fam is null
     and (v_alerta or v_motivo = 'audio_nao_transcrito'
          or v_c.classificacao in ('nao_classificado', 'lead', 'cliente')) then
    -- falha aqui nunca impede o registro da transferência (um alerta sem
    -- família ainda chega ao grupo); vira aviso
    begin
      v_fam := privado.agente_garantir_familia(
                 v_c.id,
                 v_comercial and v_motivo <> 'parceiro_medico' and v_c.classificacao in ('nao_classificado', 'lead'),
                 null);
    exception
      when others then
        v_fam := null;
        v_avisos := v_avisos || 'familia_minima_nao_criada'::text;
    end;
    v_estado := privado.agente_estado_conversa(v_c.id);
  end if;

  -- 3. matriz (parametro.handoff_matriz, PRD 11.4)
  v_matriz := privado.agente_parametro('handoff_matriz');
  if pg_catalog.jsonb_typeof(v_matriz) = 'array' then
    select e into v_entrada
    from pg_catalog.jsonb_array_elements(v_matriz) e
    where e ->> 'motivo' = v_motivo::text
    limit 1;
  end if;
  if v_entrada is null then
    if v_motivo in ('saude', 'perda') then
      -- saúde e perda nunca ficam sem registro: máxima, imediato,
      -- coordenação clínica (PRD 11.4, regra de segurança, não ajuste)
      v_entrada := pg_catalog.jsonb_build_object('motivo', v_motivo, 'destino', 'coordenacao_clinica',
                                                 'prioridade', 'maxima', 'sla', 'imediato');
      v_avisos := v_avisos || 'matriz_sem_motivo'::text;
    else
      raise exception 'registrar_handoff: parametro handoff_matriz sem o motivo %', v_motivo using errcode = '22023';
    end if;
  end if;

  -- variantes da 11.4 (midia_recebida, audio_nao_transcrito)
  if v_fam is not null then
    v_em_curso := exists (select 1 from public.acompanhamento a
                          where a.familia_id = v_fam
                            and a.estado in ('ativo', 'em_execucao', 'ultima_visita_realizada', 'pendencias',
                                             'suspenso', 'intercorrencia'));
  end if;
  v_contratou := coalesce((v_estado ->> 'contratou')::boolean, false);
  if v_em_curso and pg_catalog.jsonb_typeof(v_entrada -> 'se_atendimento') = 'object' then
    v_entrada := v_entrada || (v_entrada -> 'se_atendimento');
  elsif v_contratou and pg_catalog.jsonb_typeof(v_entrada -> 'se_cliente') = 'object' then
    v_entrada := v_entrada || (v_entrada -> 'se_cliente');
  elsif not v_contratou and pg_catalog.jsonb_typeof(v_entrada -> 'se_nao_cliente') = 'object' then
    v_entrada := v_entrada || (v_entrada -> 'se_nao_cliente');
  end if;

  v_destino := (v_entrada ->> 'destino')::public.handoff_destino;
  v_prioridade := (v_entrada ->> 'prioridade')::public.prioridade;
  if v_fluxo2 ->> 'prioridade_minima' in ('normal', 'alta', 'maxima') then
    v_prioridade := greatest(v_prioridade, (v_fluxo2 ->> 'prioridade_minima')::public.prioridade);
  end if;
  v_sla := privado.agente_sla(v_entrada, v_prioridade, pg_catalog.now());

  v_instr_chave := case v_motivo
                     when 'reuniao' then 'instrucao_reuniao'
                     when 'contratar' then 'instrucao_contratar'
                     when 'condicao_comercial' then 'instrucao_condicao'
                     when 'bebe_nasceu' then 'instrucao_bebe_nasceu'
                     when 'saude' then 'instrucao_saude'
                     when 'perda' then 'instrucao_saude'
                     else 'instrucao_generica'
                   end;

  -- 4. deduplicação (só comercial) e reaproveitamento (saúde, perda, estado
  --    sensível: nunca deduplicados, sempre reavisados)
  v_janela := privado.agente_parametro_numero('handoff_dedup_minutos');
  v_hash := pg_catalog.md5(coalesce(privado.normalizar_local(v_solic), ''));
  -- [0103] 10 e 16: falha do motor (IA fora do ar), mídia e áudio não transcrito
  -- reaproveitam a transferência aberta da conversa sem janela de tempo. Se a
  -- pausa ainda vale e o prazo não venceu, a mensagem nova entra como acréscimo,
  -- sem aviso ao grupo; senão reavisa com o prefixo de atualização e repausa.
  if v_motivo in ('midia_recebida', 'audio_nao_transcrito') or (v_motivo = 'outro' and (v_dados -> 'falha') is not null) then
    select h.* into v_h
    from public.handoff h
    where h.conversa_id = v_c.id
      and h.motivo = v_motivo
      and h.status in ('aberto', 'assumido')
      and (v_motivo in ('midia_recebida', 'audio_nao_transcrito') or (v_motivo = 'outro' and (h.dados -> 'falha') is not null))
    order by h.criado_em desc
    limit 1
    for update;
    if v_h.id is not null then
      if v_c.agente_encerrado_em is not null
         or (coalesce(v_c.agente_pausado_ate > pg_catalog.now(), false)
             and v_h.sla_vence_em > pg_catalog.now()) then
        update public.handoff h
           set dados = h.dados || pg_catalog.jsonb_build_object(
                 'acrescimos', coalesce(h.dados -> 'acrescimos', '[]'::jsonb)
                               || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
                                    'em', pg_catalog.now(), 'texto', coalesce(v_solic, v_texto))))
         where h.id = v_h.id;
        return pg_catalog.jsonb_build_object(
          'ok', true, 'handoff_id', v_h.id, 'duplicado', true, 'acrescentado', true, 'atualizacao', false,
          'mensagem_grupo', null, 'mensagem_grupo_aprovada', null, 'grupo_jid', null, 'plantao', '[]'::jsonb,
          'instrucao_agente', privado.agente_texto(v_instr_chave, true), 'instrucao_chave', v_instr_chave,
          'pausa_horas', null, 'humano_comercial', v_c.agente_encerrado_em is not null,
          'destino', v_h.destino, 'prioridade', v_h.prioridade, 'sla_vence_em', v_h.sla_vence_em,
          'familia_id', v_h.familia_id, 'avisos', pg_catalog.to_jsonb(v_avisos));
      end if;
      -- reaviso: segue o caminho de reaproveitamento abaixo (pausa, grupo com prefixo)
      v_reuso := true;
    end if;
  end if;

  if v_janela > 0 and not v_reuso then
    if v_comercial then
      select h.* into v_h
      from public.handoff h
      where h.conversa_id = v_c.id
        and h.motivo = v_motivo
        and h.status in ('aberto', 'assumido')
        and h.dados ->> '_hash_solicitacao' = v_hash
        and ((h.dados -> 'falha') is not null) = ((v_dados -> 'falha') is not null)
        and h.criado_em >= pg_catalog.now() - pg_catalog.make_interval(secs => (v_janela * 60)::double precision)
      order by h.criado_em desc
      limit 1;
      if v_h.id is not null then
        return pg_catalog.jsonb_build_object(
          'ok', true, 'handoff_id', v_h.id, 'duplicado', true, 'atualizacao', false,
          'mensagem_grupo', null, 'mensagem_grupo_aprovada', null, 'grupo_jid', null, 'plantao', '[]'::jsonb,
          'instrucao_agente', privado.agente_texto(v_instr_chave, true), 'instrucao_chave', v_instr_chave,
          'pausa_horas', null, 'humano_comercial', v_c.agente_encerrado_em is not null,
          'destino', v_h.destino, 'prioridade', v_h.prioridade, 'sla_vence_em', v_h.sla_vence_em,
          'familia_id', v_h.familia_id, 'avisos', pg_catalog.to_jsonb(v_avisos));
      end if;
    elsif v_alerta then
      select h.* into v_h
      from public.handoff h
      where h.conversa_id = v_c.id
        and h.motivo in ('saude', 'perda', 'estado_sensivel_escreveu')
        and h.status in ('aberto', 'assumido')
        and h.atualizado_em >= pg_catalog.now() - pg_catalog.make_interval(secs => (v_janela * 60)::double precision)
      order by h.atualizado_em desc
      limit 1
      for update;
      v_reuso := v_h.id is not null;
    end if;
  end if;

  -- motivo final: no reaproveitamento vale o mais urgente (perda, saúde,
  -- estado sensível), com o destino e a prioridade mais altos
  v_motivo_final := v_motivo;
  if v_reuso then
    v_motivo_final := case
                        when 'perda' in (v_motivo, v_h.motivo) then 'perda'
                        when 'saude' in (v_motivo, v_h.motivo) then 'saude'
                        else v_motivo
                      end;
    v_prioridade := greatest(v_prioridade, v_h.prioridade);
    if v_motivo_final <> v_motivo then
      v_destino := v_h.destino;
    end if;
    v_sla := least(v_sla, v_h.sla_vence_em);
  end if;

  -- 5. freio: o agente só sobe (8.3). Perda para bloqueio_total, saúde para
  --    atencao (19.3 nó 12, K-13).
  if v_fam is not null and v_motivo in ('saude', 'perda') then
    v_alvo := case v_motivo when 'perda' then 'bloqueio_total'::public.estado_sensivel else 'atencao'::public.estado_sensivel end;
    select f.estado_sensivel into v_atual from public.familia f where f.id = privado.familia_vigente(v_fam);
    if v_alvo > v_atual then
      -- falha do freio nunca impede o registro nem o aviso (vira aviso no
      -- retorno e na transferência, para a coordenação acionar à mão)
      begin
        perform privado.acionar_freio(v_fam, v_alvo, 'agente_handoff_' || v_motivo::text);
        v_freio := v_alvo::text;
      exception
        when others then
          v_freio := 'falhou';
          v_avisos := v_avisos || 'freio_nao_acionado'::text;
      end;
      perform privado.agente_contexto();
    end if;
  end if;

  -- 6. pausa com prazo. [v4.3] A transferência comercial já não põe a conversa
  --    em humano_comercial (D-20): só a reunião realizada faz isso, por
  --    api.registrar_desfecho_sessao_venda. Conversa que já está nesse modo
  --    (a família escreveu depois da reunião) não ganha pausa nova: o modo a
  --    segura, e o texto vai para a transferência aberta ou abre uma
  --    reuniao_realizada.
  if v_fam is not null then
    v_o := privado.agente_oportunidade_aberta(v_fam);
  end if;
  if not v_alerta and v_c.agente_encerrado_em is not null then
    v_humano_comercial := true;
  else
    v_pausa_horas := privado.agente_parametro_numero('agente_pausa_handoff_horas');
    if v_pausa_horas > 0 then
      v_nova_pausa := pg_catalog.now() + pg_catalog.make_interval(secs => (v_pausa_horas * 3600)::double precision);
      if v_c.agente_pausado_ate is null or v_nova_pausa > v_c.agente_pausado_ate then
        update public.conversa c
           set agente_pausado_ate = v_nova_pausa,
               agente_pausa_motivo = 'handoff:' || v_motivo_final::text
         where c.id = v_c.id;
        v_pausa_ate := v_nova_pausa;
      end if;
    else
      v_pausa_horas := null;
      v_avisos := v_avisos || 'pausa_sem_parametro'::text;
    end if;
  end if;

  -- 7. texto do grupo (template pelo motivo final; equipe: rascunho sai
  --    marcado, ver cabeçalho)
  v_chave_grupo := case v_motivo_final
                     when 'saude' then 'grupo_saude'
                     when 'perda' then 'grupo_perda'
                     when 'contratar' then 'grupo_contratar'
                     when 'reuniao' then 'grupo_reuniao'
                     when 'condicao_comercial' then 'grupo_condicao'
                     when 'reuniao_realizada' then 'grupo_reuniao_realizada'
                     when 'bebe_nasceu' then 'grupo_bebe_nasceu'
                     when 'estado_sensivel_escreveu' then 'grupo_estado_sensivel'
                     else 'grupo_generico'
                   end;
  v_modelo := privado.agente_texto(v_chave_grupo, true);
  v_aprovado := v_modelo is not null;
  if v_modelo is null then
    v_modelo := privado.agente_texto(v_chave_grupo, false);
  end if;

  -- 8. grava a transferência
  v_textos := case when v_texto is null then '[]'::jsonb
                   else pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('em', pg_catalog.now(), 'texto', v_texto)) end;
  if v_reuso then
    update public.handoff h
       set motivo = v_motivo_final,
           destino = v_destino,
           prioridade = v_prioridade,
           sla_vence_em = v_sla,
           resumo = case when v_resumo <> '' and pg_catalog.strpos(h.resumo, v_resumo) = 0
                         then pg_catalog.concat_ws(E'\n', nullif(h.resumo, ''), v_resumo) else h.resumo end,
           dados = h.dados || (v_dados - '_fluxo2' - 'textos_familia' - '_agente' - '_hash_solicitacao')
                   || pg_catalog.jsonb_build_object(
                        '_fluxo2', v_fluxo2,
                        'textos_familia', coalesce(h.dados -> 'textos_familia', '[]'::jsonb) || v_textos,
                        'atualizacoes', coalesce((h.dados ->> 'atualizacoes')::integer, 0) + 1,
                        '_agente', coalesce(h.dados -> '_agente', '{}'::jsonb)
                                   || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                                        'origem', v_origem, 'pausa_ate', v_pausa_ate, 'freio', v_freio,
                                        'texto_grupo_aprovado', v_aprovado)))
     where h.id = v_h.id
    returning * into v_h;
  else
    insert into public.handoff (conversa_id, familia_id, motivo, destino, prioridade, resumo, solicitacao, dados, sla_vence_em)
    values (v_c.id, v_fam, v_motivo_final, v_destino, v_prioridade, v_resumo, v_solic,
            (v_dados - 'textos_familia' - '_agente' - '_hash_solicitacao')
            || pg_catalog.jsonb_build_object(
                 '_hash_solicitacao', v_hash,
                 'textos_familia', v_textos,
                 '_agente', pg_catalog.jsonb_build_object(
                              'origem', v_origem, 'pausa_ate', v_pausa_ate, 'encerrado_em', v_encerrado_em,
                              'freio', v_freio, 'texto_grupo_aprovado', v_aprovado)),
            v_sla)
    returning * into v_h;
  end if;

  if v_fam is not null then
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
    values (v_fam, 'handoff', v_motivo_final::text,
            pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
              'handoff_id', v_h.id, 'motivo', v_motivo_final, 'destino', v_destino, 'prioridade', v_prioridade,
              'atualizacao', v_reuso, 'humano_comercial', v_humano_comercial, 'freio', v_freio, 'origem', v_origem)),
            v_alerta);
  end if;

  -- 9. mensagem ao grupo (23.3)
  if v_modelo is not null then
    v_opcoes := case pg_catalog.jsonb_typeof(v_dados -> 'opcoes')
                  when 'array' then (select pg_catalog.string_agg(o, ' ou ') from pg_catalog.jsonb_array_elements_text(v_dados -> 'opcoes') o)
                  when 'string' then v_dados ->> 'opcoes'
                end;
    v_opcoes := privado.campo_livre(v_opcoes);
    v_resumo_int := privado.agente_resumo_interno(v_c.id, v_h.resumo, v_h.dados);
    if coalesce(privado.agente_booleano(v_fluxo2 -> 'manter_opcoes'), false)
       and v_opcoes is not null and pg_catalog.strpos(v_modelo, '{opcoes}') = 0 then
      v_resumo_int := v_resumo_int || ' / opções que a família passou: ' || v_opcoes;
    end if;
    v_link := case when v_fam is not null
                   then pg_catalog.replace(coalesce(privado.agente_parametro('link_ficha_modelo') #>> '{}', ''), '{familia_id}', v_fam::text)
                   else '' end;
    v_nao_enviada := privado.agente_texto('grupo_mensagem_nao_enviada', false);
    v_legivel := coalesce(privado.agente_parametro('handoff_motivos_legiveis') ->> v_motivo_final::text,
                          pg_catalog.upper(pg_catalog.replace(v_motivo_final::text, '_', ' ')));
    select coalesce(privado.campo_livre(p.nome), privado.campo_livre(v_c.nome_whatsapp)) into v_nome
    from (select 1) x left join public.pessoa p on p.id = v_c.pessoa_id;

    v_mensagem := privado.aplicar_texto(v_modelo, v_nome, pg_catalog.jsonb_build_object(
      'telefone', coalesce(v_c.telefone_e164, ''),
      'texto_familia', coalesce(v_texto, ''),
      'estagio', coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text, ''),
      'semanas', coalesce((public.ig((select f.dpp from public.familia f where f.id = v_fam), privado.agente_hoje())).texto, ''),
      'mensagem_enviada', coalesce(nullif(pg_catalog.btrim(v_fluxo2 ->> 'mensagem_enviada'), ''), v_nao_enviada, ''),
      'observacao', case when coalesce(v_dados ->> 'perda_temporalidade', v_fluxo2 ->> 'perda_temporalidade') = 'anterior'
                         then coalesce(privado.agente_texto('grupo_observacao_perda_anterior', false), '') else '' end,
      'resumo_interno', v_resumo_int,
      'opcoes', coalesce(v_opcoes, ''),
      'solicitacao', coalesce(v_solic, ''),
      'enfermeira', coalesce(privado.agente_enfermeira(v_fam), ''),
      'motivo_legivel', v_legivel,
      'link_ficha', v_link));

    if v_humano_comercial then
      v_rodape := privado.agente_texto('grupo_rodape_humano_comercial', false);
    elsif v_pausa_horas is not null then
      v_rodape := privado.aplicar_texto(privado.agente_texto('grupo_rodape_pausa', false), null,
                                        pg_catalog.jsonb_build_object('pausa_horas',
                                          pg_catalog.replace(pg_catalog.trim_scale(v_pausa_horas)::text, '.', ',')));
    end if;
    if v_rodape is not null then
      v_mensagem := v_mensagem || ' / ' || v_rodape;
    end if;
    if v_reuso then
      v_prefixo := privado.agente_texto('grupo_prefixo_atualizacao', false);
      v_mensagem := coalesce(v_prefixo, '') || v_mensagem;
    end if;
    v_mensagem := pg_catalog.replace(v_mensagem, ' / ', E'\n');
  end if;

  v_grupo_jid := privado.agente_parametro('grupo_whatsapp_por_destino') ->> v_destino::text;
  if v_prioridade = 'maxima' and pg_catalog.jsonb_typeof(privado.agente_parametro('plantao_telefones')) = 'array' then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.regexp_replace(t, '[^0-9]', '', 'g')), '[]'::jsonb) into v_plantao
    from pg_catalog.jsonb_array_elements_text(privado.agente_parametro('plantao_telefones')) t
    where pg_catalog.regexp_replace(t, '[^0-9]', '', 'g') <> '';
  end if;

  v_instr_chave := case v_motivo_final
                     when 'saude' then 'instrucao_saude'
                     when 'perda' then 'instrucao_saude'
                     else v_instr_chave
                   end;
  v_instr := privado.agente_texto(v_instr_chave, true);

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'handoff_id', v_h.id,
    'duplicado', false,
    'atualizacao', v_reuso,
    'mensagem_grupo', v_mensagem,
    'mensagem_grupo_aprovada', v_aprovado,
    'grupo_jid', v_grupo_jid,
    'plantao', v_plantao,
    'instrucao_agente', v_instr,
    'instrucao_chave', v_instr_chave,
    'pausa_horas', case when v_humano_comercial then null else v_pausa_horas end,
    'humano_comercial', v_humano_comercial,
    'motivo', v_motivo_final,
    'destino', v_destino,
    'prioridade', v_prioridade,
    'sla_vence_em', v_sla,
    'familia_id', v_fam,
    'freio', v_freio,
    'avisos', pg_catalog.to_jsonb(v_avisos));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;

-- ---- 37 (base: 0092) ---------------------------------------------------------
-- [0103] 37: a flag esgotada indica tentativas esgotadas que precisam de aviso à equipe
create or replace function agente.conversas_sem_resposta() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg      jsonb := coalesce(privado.agente_parametro('agente_varredura'), '{}'::jsonb);
  v_min      numeric := coalesce((v_cfg ->> 'minutos_sem_resposta')::numeric, 5);
  v_janela   numeric := coalesce((v_cfg ->> 'janela_horas')::numeric, 24);
  v_tentat   integer := coalesce((v_cfg ->> 'tentativas_max')::integer, 3);
  v_lote     integer := least(greatest(coalesce((v_cfg ->> 'lote')::integer, 20), 1), 100);
  v_itens    jsonb;
begin
  perform privado.agente_contexto();

  with candidatas as (
    select distinct on (m.conversa_id)
           m.conversa_id, m.id as mensagem_id, m.tipo, m.wa_message_id, m.enviada_em,
           (m.tipo = 'audio' and nullif(pg_catalog.btrim(m.transcricao), '') is null) as audio_falhou
    from public.mensagem m
    where m.direcao = 'entrada'
      and m.enviada_em <= pg_catalog.clock_timestamp() - pg_catalog.make_interval(mins => v_min::integer)
      and m.enviada_em >= pg_catalog.clock_timestamp() - pg_catalog.make_interval(hours => v_janela::integer)
      and (m.tipo in ('texto', 'imagem', 'video', 'documento', 'audio')
           or (m.tipo = 'outro' and nullif(pg_catalog.btrim(m.conteudo), '') is not null))
      and not exists (select 1 from agente.entrada_processada p where p.mensagem_id = m.id and p.estado = 'processada')
    order by m.conversa_id, m.enviada_em desc, m.id desc
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'conversa_id', k.conversa_id, 'mensagem_id', k.mensagem_id, 'tipo', k.tipo,
           'wa_message_id', k.wa_message_id, 'audio_falhou', k.audio_falhou, 'esgotada', k.esgotada,
           'wa_jid', k.wa_jid, 'telefone', k.telefone, 'alerta_pendente', k.alerta_pendente) order by k.enviada_em), '[]'::jsonb)
    into v_itens
  from (
    select c.*,
           exists (select 1 from agente.execucao_conversa e
                   where e.conversa_id = c.conversa_id and e.tentativa_mensagem_id = c.mensagem_id and e.tentativas >= v_tentat) as esgotada,
           -- [0103] o aviso à equipe (avisarEsgotada) precisa do jid e do telefone da conversa
           (select cv.wa_jid from public.conversa cv where cv.id = c.conversa_id) as wa_jid,
           (select cv.telefone_e164 from public.conversa cv where cv.id = c.conversa_id) as telefone,
           exists (select 1 from agente.execucao_conversa e
                   where e.conversa_id = c.conversa_id and e.alerta_pendente) as alerta_pendente
    from candidatas c
    where (not exists (select 1 from public.mensagem s
                       where s.conversa_id = c.conversa_id and s.direcao = 'saida' and s.enviada_em > c.enviada_em)
           -- alerta de saúde sem aviso confirmado: a saída depois da entrada é o texto de
           -- alerta à família, e a equipe ainda precisa ser avisada
           or exists (select 1 from agente.execucao_conversa e
                      where e.conversa_id = c.conversa_id and e.alerta_pendente))
      and not exists (select 1 from agente.execucao_conversa e
                      where e.conversa_id = c.conversa_id and e.expira_em is not null and e.expira_em > pg_catalog.clock_timestamp())
      -- [0103] 37: tentativas esgotadas saem da varredura do modelo, mas voltam
      -- para a equipe ser avisada: com alerta pendente ou sem transferência aberta
      and (not exists (select 1 from agente.execucao_conversa e
                       where e.conversa_id = c.conversa_id and e.tentativa_mensagem_id = c.mensagem_id and e.tentativas >= v_tentat)
           or exists (select 1 from agente.execucao_conversa e
                      where e.conversa_id = c.conversa_id and e.alerta_pendente)
           or not exists (select 1 from public.handoff h
                          where h.conversa_id = c.conversa_id and h.status in ('aberto', 'assumido')))
    order by c.enviada_em
    limit v_lote
  ) k;

  return pg_catalog.jsonb_build_object('ok', true, 'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;

-- ---- 37b (nova) -------------------------------------------------------------
-- [0103] Encerra uma entrada esgotada depois que a equipe foi avisada. liberar_execucao não
-- serve aqui: a trava não é desta mensagem (mensagem_id nulo), então ela devolve liberada=false
-- sem marcar nada, e a entrada volta à lista a cada varredura. Marca como processadas todas as
-- entradas até esta, para a varredura não pegar uma mensagem mais antiga do mesmo lote.
create or replace function agente.encerrar_esgotada(conversa_id uuid, mensagem_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_enviada  timestamptz;
  v_marcadas integer;
begin
  perform privado.agente_contexto();

  select m.enviada_em into v_enviada
    from public.mensagem m
   where m.id = encerrar_esgotada.mensagem_id
     and m.conversa_id = encerrar_esgotada.conversa_id
     and m.direcao = 'entrada';
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'mensagem_nao_encontrada');
  end if;

  with marcadas as (
    insert into agente.entrada_processada (mensagem_id, conversa_id, estado)
    select m.id, encerrar_esgotada.conversa_id, 'processada'
      from public.mensagem m
     where m.conversa_id = encerrar_esgotada.conversa_id
       and m.direcao = 'entrada'
       and m.enviada_em <= v_enviada
       and not exists (select 1 from agente.entrada_processada p
                       where p.mensagem_id = m.id and p.estado = 'processada')
    on conflict (mensagem_id) do update set estado = 'processada', atualizada_em = pg_catalog.clock_timestamp()
    returning 1
  )
  select count(*) into v_marcadas from marcadas;

  -- a equipe já foi avisada (a chamada só acontece depois do aviso): o alerta deixa de pendurar a entrada
  -- Só desliga o alerta se a execução ainda é a da mensagem esgotada, ninguém segura a
  -- trava e não há entrada mais nova (um alerta marcado depois do aviso fica pendente).
  update agente.execucao_conversa e
     set alerta_pendente = false,
         tentativas = 0,
         atualizada_em = pg_catalog.clock_timestamp()
   where e.conversa_id = encerrar_esgotada.conversa_id
     and e.tentativa_mensagem_id = encerrar_esgotada.mensagem_id
     and (e.expira_em is null or e.expira_em <= pg_catalog.clock_timestamp())
     and not exists (select 1 from public.mensagem m
                      where m.conversa_id = encerrar_esgotada.conversa_id
                        and m.direcao = 'entrada'
                        and m.enviada_em > v_enviada);

  return pg_catalog.jsonb_build_object('ok', true, 'marcadas', v_marcadas);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
revoke execute on function agente.encerrar_esgotada(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function agente.encerrar_esgotada(uuid, uuid) to n8n_agente;

-- ---- 48 (base: 0101) ---------------------------------------------------------
create or replace function agente.leads_site_devidos() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg     jsonb := privado.venda_parametro('site_lead');
  v_espera  integer := coalesce((v_cfg ->> 'minutos_espera')::integer, 30);
  v_dias    integer := coalesce((v_cfg ->> 'dias_sem_repetir')::integer, 30);
  v_teto    integer := coalesce((v_cfg ->> 'teto_diario')::integer, 0);
  v_reserva integer := coalesce((v_cfg ->> 'reserva_minutos')::integer, 15);
  v_lote    integer := least(greatest(coalesce((v_cfg ->> 'lote')::integer, 10), 1), 50);
  v_modelo  public.mensagem_modelo;
  v_usados  integer;
  v_l       privado.site_lead;
  v_c       public.conversa;
  v_f       public.familia;
  v_nome    text;
  v_itens   jsonb := '[]'::jsonb;
begin
  perform privado.agente_contexto();

  -- envio que parou no meio: nunca reenvia, vira tarefa
  for v_l in
    select l.* from privado.site_lead l
    where l.estado = 'enviando' and l.reservada_em < pg_catalog.now() - pg_catalog.make_interval(mins => v_reserva)
    for update skip locked
  loop
    perform privado.site_lead_tarefa(v_l.id, 'envio_sem_registro');
  end loop;

  -- a família escreveu depois do formulário: a conversa segue com a Isadora
  update privado.site_lead l
     set estado = 'respondeu', fechada_em = pg_catalog.now(), motivo = 'familia_escreveu'
    from public.conversa c
   where c.id = l.conversa_id and l.estado = 'aguardando' and c.ultima_entrada_em is not null;

  select m.* into v_modelo from public.mensagem_modelo m where m.chave = 'isadora_lead_site';
  select pg_catalog.count(*) into v_usados
  from privado.site_lead l
  where l.estado in ('enviando', 'enviada')
    and (l.reservada_em at time zone 'America/Sao_Paulo')::date = privado.agente_hoje();

  for v_l in
    select l.* from privado.site_lead l
    where l.estado = 'aguardando' and l.criado_em <= pg_catalog.now() - pg_catalog.make_interval(mins => v_espera)
    order by l.criado_em
    for update skip locked
  loop
    -- [0103] 48: reserva só um lote por rodada; o que sobra fica 'aguardando' para a próxima
    exit when pg_catalog.jsonb_array_length(v_itens) >= v_lote;
    select c.* into v_c from public.conversa c where c.id = v_l.conversa_id;
    select f.* into v_f from public.familia f where f.id = coalesce(v_c.familia_id, v_l.familia_id);

    if v_f.id is null or v_f.nao_contatar or v_c.wa_jid is null then
      update privado.site_lead l set estado = 'descartado', fechada_em = pg_catalog.now(), motivo = 'sem_contato'
       where l.id = v_l.id;
    elsif exists (select 1 from privado.site_lead o
                  where o.conversa_id = v_l.conversa_id and o.id <> v_l.id and o.estado in ('enviando', 'enviada')
                    and o.reservada_em > pg_catalog.now() - pg_catalog.make_interval(days => v_dias)) then
      update privado.site_lead l set estado = 'descartado', fechada_em = pg_catalog.now(), motivo = 'ja_chamada'
       where l.id = v_l.id;
    elsif v_modelo.status is distinct from 'aprovado' then
      perform privado.site_lead_tarefa(v_l.id, 'texto_nao_aprovado');
    elsif v_usados >= v_teto then
      perform privado.site_lead_tarefa(v_l.id, 'teto_diario');
    else
      select privado.venda_primeiro_nome(p.nome) into v_nome from public.pessoa p where p.id = v_c.pessoa_id;
      -- [0101] o nome veio de formulário público: só entra no texto se for nome
      -- (letras, apóstrofo ou hífen); link, número ou e-mail somem e a saudação
      -- sai sem nome
      if v_nome is not null and v_nome !~ '^[[:alpha:]''-]{2,30}$' then
        v_nome := null;
      end if;
      update privado.site_lead l set estado = 'enviando', reservada_em = pg_catalog.now() where l.id = v_l.id;
      v_usados := v_usados + 1;
      v_itens := v_itens || pg_catalog.jsonb_build_object(
        'site_lead_id', v_l.id,
        'conversa_id', v_c.id,
        'wa_jid', v_c.wa_jid,
        'telefone', v_c.telefone_e164,
        'texto', privado.aplicar_texto(v_modelo.texto, v_nome, '{}'::jsonb));
    end if;
  end loop;

  return pg_catalog.jsonb_build_object('ok', true, 'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;

-- ---- 9 e 23: leitura do modo para a tela (funções novas) ---------------------

-- [0103] 9: modo da lista de conversas em um passe só, sem chamar a regra de
-- modo em cada linha. Mesma precedência de privado.agente_estado_conversa:
-- número da equipe ou plantão (silêncio) antes de agente_modo desligado e da
-- lista de teste. Devolve só ids e marcas, nunca telefone.
create or replace function api.modo_agente_lista(conversa_ids uuid[]) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_modo  text;
  v_itens jsonb;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if coalesce(pg_catalog.cardinality(modo_agente_lista.conversa_ids), 0) > 200 then
    raise exception 'api.modo_agente_lista: no máximo 200 conversas por chamada' using errcode = '22023';
  end if;

  v_modo := privado.agente_parametro('agente_modo') #>> '{}';
  if v_modo is null or v_modo not in ('desligado', 'teste', 'producao') then
    v_modo := 'desligado';
  end if;

  with alvo as (
    select c.id, privado.telefone_normalizado(c.telefone_e164) as tel
    from public.conversa c
    where c.id = any(modo_agente_lista.conversa_ids)
  ),
  classificada as (
    select a.id,
           (exists (select 1 from public.perfil p
                    where p.ativo and privado.telefone_normalizado(p.telefone_e164) = a.tel)
            or exists (select 1 from public.profissional pr
                       where pr.ativa and privado.telefone_normalizado(pr.telefone_e164) = a.tel)
            or exists (select 1 from privado.agente_lista_telefones('plantao_telefones') t(n)
                       where t.n = a.tel)) as silencio,
           exists (select 1 from privado.agente_lista_telefones('agente_whitelist') t(n)
                   where t.n = a.tel) as na_lista
    from alvo a
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'conversa_id', k.id,
           'silencio', k.silencio,
           'desligada', (not k.silencio and v_modo = 'desligado'),
           'fora_da_lista', (not k.silencio and v_modo = 'teste' and not k.na_lista))), '[]'::jsonb)
    into v_itens
  from classificada k;

  return pg_catalog.jsonb_build_object('ok', true, 'agente_modo', v_modo, 'itens', v_itens);
end;
$$;
comment on function api.modo_agente_lista(uuid[]) is '[0103] Item 9 (tela de conversas): para cada conversa pedida, se a Isadora fica em silêncio (número da equipe ou plantão), se está desligada ou se está fora da lista de teste. Um passe só, sem telefone. Comercial, coordenação ou diretoria.';
revoke execute on function api.modo_agente_lista(uuid[]) from public, anon, service_role;
grant execute on function api.modo_agente_lista(uuid[]) to authenticated;

-- [0103] 9 e 23: estado de uma conversa para a tela (modo, motivo, pausa, freio
-- e transferência), pela mesma regra que a Isadora usa.
create or replace function api.modo_agente_conversa(conversa_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_estado jsonb;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);

  v_estado := privado.agente_estado_conversa(modo_agente_conversa.conversa_id);
  if v_estado is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'conversa_id', modo_agente_conversa.conversa_id,
    'modo', v_estado -> 'modo',
    'motivo', v_estado -> 'motivo',
    'agente_modo', v_estado -> 'agente_modo',
    'pausado_ate', v_estado -> 'pausado_ate',
    'handoff_aberto', v_estado -> 'handoff_aberto',
    'estado_sensivel', v_estado -> 'estado_sensivel');
end;
$$;
comment on function api.modo_agente_conversa(uuid) is '[0103] Itens 9 e 23 (painel da conversa): modo e motivo de privado.agente_estado_conversa, pausa, transferência aberta e estado sensível (freio). Só leitura; comercial, coordenação ou diretoria.';
revoke execute on function api.modo_agente_conversa(uuid) from public, anon, service_role;
grant execute on function api.modo_agente_conversa(uuid) to authenticated;
