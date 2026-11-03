-- =============================================================================
-- 0060_isadora_alertas.sql
--
-- Auditoria 2 (Camila, 02/11), itens decididos na reunião de 15/10:
--
-- 1. Item 40 / A-01 (crítico): assumiu, a Isadora não volta. Quando alguém da
--    equipe assume a conversa, a Isadora sai de vez, como já acontece na
--    reunião realizada: conversa.agente_encerrado_em com
--    agente_encerrado_motivo = 'assumida_pela_equipe' (modo humano_comercial,
--    PRD 11.7). Não vence por prazo nem volta quando a transferência é
--    resolvida; só o botão "Devolver à Isadora" (privado.retomar_agente).
--      * gatilho em public.handoff: transferência que passa a 'assumido';
--      * api.assumir_conversa: "Assumir conversa" sem transferência aberta
--        (antes era uma pausa de agente_pausa_humano_horas);
--      * as conversas com transferência assumida hoje entram na regra;
--      * agente.registrar_handoff: mensagem nova numa conversa assumida, sem
--        transferência aberta, abre um 'outro' e não um 'reuniao_realizada'
--        (o aviso ao grupo dizia "reunião realizada, agora é do Leonardo").
--    "Pausar a Isadora" continua sendo pausa com prazo.
-- 2. O-02: privado.escalonar_pendencias também sobe o alerta clínico imediato
--    com acionamento registrado e sem conduta depois de
--    parametro.alerta_clinico_conduta_escalonar_horas (4 h, [confirmar:
--    Edilaine]). Uma vez por alerta, sem nome de família.
-- 3. Item 32: a ficha de visita liga para a coordenação clínica
--    (coordenacao_clinica_telefone), não para a supervisão médica.
-- 4. Item 21: base de conhecimento da Isadora com 4x sem juros e Pix, a
--    taxa de deslocamento a cada 6 dias (sem valor, C-17) e a capacidade sem
--    número. Os itens voltam a 'rascunho': quem aprova é o Leonardo. O
--    desconto do Pix fica fora do texto: o PRD (C-04) diz que a Isadora não
--    o menciona e o validador (11.11 item 5) barra percentual perto de Pix.
-- 5. Item 36: o aviso das 34 semanas sai também pelo WhatsApp interno (canal
--    whatsapp_interno da notificação, como os demais avisos internos) e
--    deixa de levar o nome da família no texto.
--
-- O banco de homologação não recebe o seed: os textos e parâmetros novos
-- entram aqui. Escrita, não aplicada.
-- =============================================================================

-- --- 1. Assumiu, a Isadora não volta (item 40, A-01) ---------------------------

create function privado.agente_encerrar_assumida(conversa_id uuid) returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c public.conversa;
begin
  select c.* into v_c from public.conversa c where c.id = agente_encerrar_assumida.conversa_id for update;
  if not found or v_c.agente_encerrado_em is not null then
    return false;
  end if;

  update public.conversa c
     set agente_encerrado_em = pg_catalog.clock_timestamp(),
         agente_encerrado_motivo = 'assumida_pela_equipe'
   where c.id = v_c.id;

  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (auth.uid(), 'agente_encerrado', 'conversa', v_c.id::text,
          pg_catalog.jsonb_build_object('agente_encerrado_em', null, 'agente_pausado_ate', v_c.agente_pausado_ate),
          pg_catalog.jsonb_build_object('agente_encerrado_motivo', 'assumida_pela_equipe'),
          privado.origem_atual(), privado.ip_requisicao());

  -- a cadência e a agenda da Isadora deixam de valer, como na reunião realizada
  if v_c.familia_id is not null then
    perform privado.agenda_cancelar_execucoes(privado.familia_vigente(v_c.familia_id),
      array['followup_d1', 'followup_d3_d14', 'reuniao_falta_remarcar', 'consulta_horario_retomada'],
      'assumida_pela_equipe');
  end if;
  return true;
end;
$$;
comment on function privado.agente_encerrar_assumida(uuid) is '[0060] Item 40 / A-01: a equipe assumiu a conversa e a Isadora sai de vez (humano_comercial, agente_encerrado_motivo = assumida_pela_equipe). Log agente_encerrado; cadência e retomadas da agenda canceladas. Conversa já encerrada: nada muda (devolve falso). Só "Devolver à Isadora" (privado.retomar_agente) desfaz. Sem grant.';
revoke execute on function privado.agente_encerrar_assumida(uuid) from public, anon, authenticated, service_role;

create function privado.handoff_assumido_encerra_agente() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.conversa_id is not null then
    perform privado.agente_encerrar_assumida(new.conversa_id);
  end if;
  return null;
end;
$$;
comment on function privado.handoff_assumido_encerra_agente() is '[0060] Gatilho: transferência que passa a assumido encerra a Isadora na conversa (privado.agente_encerrar_assumida). Resolver sem assumir não encerra. Sem grant.';
revoke execute on function privado.handoff_assumido_encerra_agente() from public, anon, authenticated, service_role;

create trigger handoff_assumido_encerra_agente
  after insert or update of status on public.handoff
  for each row
  when (new.status = 'assumido')
  execute function privado.handoff_assumido_encerra_agente();

create function api.assumir_conversa(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if not exists (select 1 from public.conversa c where c.id = assumir_conversa.conversa_id) then
    raise exception 'api.assumir_conversa: conversa % não existe', assumir_conversa.conversa_id
      using errcode = 'P0002';
  end if;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'conversa_id', assumir_conversa.conversa_id,
    'encerrada', privado.agente_encerrar_assumida(assumir_conversa.conversa_id));
end;
$$;
comment on function api.assumir_conversa(uuid) is '[0060] "Assumir conversa" sem transferência aberta (item 40, A-01): comercial, coordenação ou diretoria, AAL pela regra do perfil. A Isadora sai da conversa de vez (privado.agente_encerrar_assumida); só "Devolver à Isadora" (api.retomar_agente) a traz de volta. encerrada falso: já estava fora.';
revoke execute on function api.assumir_conversa(uuid) from public, anon, service_role;
grant execute on function api.assumir_conversa(uuid) to authenticated;

-- conversas com transferência assumida hoje (Pimentel e Urquiza na auditoria)
select privado.agente_encerrar_assumida(h.conversa_id)
from (select distinct h.conversa_id from public.handoff h
      where h.status = 'assumido' and h.conversa_id is not null
        -- quem já foi devolvida à Isadora depois de assumir fica como está
        and not exists (select 1 from public.log_auditoria l
                        where l.acao = 'agente_retomado' and l.entidade = 'conversa'
                          and l.entidade_id = h.conversa_id::text
                          and l.criado_em >= coalesce(h.assumido_em, h.criado_em))) h;

-- agente.registrar_handoff (0028) com uma linha nova no passo 1: mensagem numa
-- conversa assumida pela equipe, sem transferência aberta, abre um 'outro'.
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
  if v_janela > 0 then
    if v_comercial then
      select h.* into v_h
      from public.handoff h
      where h.conversa_id = v_c.id
        and h.motivo = v_motivo
        and h.status in ('aberto', 'assumido')
        and h.dados ->> '_hash_solicitacao' = v_hash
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

-- --- 2. Alerta imediato acionado e sem conduta (O-02) ---------------------------

insert into public.parametro (chave, valor, descricao) values
  ('alerta_clinico_conduta_escalonar_horas', '4',
   '[0060] Horas que um alerta clínico imediato pode ficar com acionamento registrado e sem conduta adotada antes de subir para coordenação e diretoria com prioridade máxima (O-02). [confirmar: Edilaine]')
on conflict (chave) do nothing;

create or replace function privado.escalonar_pendencias() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_min       numeric := privado.venda_numero('alerta_clinico_escalonar_minutos');
  v_horas     numeric := privado.venda_numero('alerta_clinico_conduta_escalonar_horas');
  v_rec       record;
  v_link      text;
  v_alertas   integer := 0;
  v_sem_conduta integer := 0;
  v_evolucoes integer := 0;
  c_tit_alerta  constant text := 'Alerta clínico imediato sem acionamento registrado';
  c_tit_conduta constant text := 'Alerta clínico imediato sem conduta registrada';
  c_tit_evol    constant text := 'Uma evolução não foi enviada';
begin
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'cron', true);
  end if;

  if v_min is not null then
    for v_rec in
      select a.id, a.criado_em
      from public.alerta_clinico a
      where a.severidade = 'imediato'
        and a.fechado_em is null
        and a.acionado_em is null
        and a.criado_em <= pg_catalog.now() - pg_catalog.make_interval(mins => v_min::integer)
    loop
      v_link := '/alertas-clinicos?alerta=' || v_rec.id::text;
      continue when exists (select 1 from public.notificacao n
                            where n.link = v_link and n.titulo = c_tit_alerta);
      insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
      select p.papel, 'maxima', c_tit_alerta,
             'Aberto desde ' || pg_catalog.to_char(v_rec.criado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
               || '. Registre o acionamento ou feche o alerta com a conduta adotada.',
             v_link, array['app', 'push', 'whatsapp_interno']
      from (values ('coordenacao'::public.papel_usuario), ('diretoria'::public.papel_usuario)) p(papel);
      v_alertas := v_alertas + 1;
    end loop;
  end if;

  -- [0060] O-02: acionou e a conduta não foi registrada
  if v_horas is not null then
    for v_rec in
      select a.id, a.acionado_em
      from public.alerta_clinico a
      where a.severidade = 'imediato'
        and a.fechado_em is null
        and a.acionado_em is not null
        and nullif(pg_catalog.btrim(a.conduta_adotada), '') is null
        and a.acionado_em <= pg_catalog.now() - pg_catalog.make_interval(secs => (v_horas * 3600)::double precision)
    loop
      v_link := '/alertas-clinicos?alerta=' || v_rec.id::text;
      continue when exists (select 1 from public.notificacao n
                            where n.link = v_link and n.titulo = c_tit_conduta);
      insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
      select p.papel, 'maxima', c_tit_conduta,
             'Acionamento registrado em ' || pg_catalog.to_char(v_rec.acionado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
               || '. Registre a orientação e a conduta adotada ou feche o alerta.',
             v_link, array['app', 'push', 'whatsapp_interno']
      from (values ('coordenacao'::public.papel_usuario), ('diretoria'::public.papel_usuario)) p(papel);
      v_sem_conduta := v_sem_conduta + 1;
    end loop;
  end if;

  for v_rec in
    select r.id, r.acompanhamento_id, r.atualizado_em
    from public.relatorio_medico r
    where r.status = 'erro_envio'
  loop
    v_link := '/evolucoes/' || v_rec.acompanhamento_id::text;
    continue when exists (select 1 from public.notificacao n
                          where n.link = v_link and n.titulo = c_tit_evol and n.criado_em >= v_rec.atualizado_em);
    perform privado.op_notificar('coordenacao', null, 'alta', c_tit_evol,
      'O envio deu erro. Abra a evolução e tente de novo.', v_link);
    v_evolucoes := v_evolucoes + 1;
  end loop;

  return pg_catalog.jsonb_build_object('alertas_escalonados', v_alertas, 'alertas_sem_conduta', v_sem_conduta,
                                       'evolucoes_com_erro', v_evolucoes);
end;
$$;
comment on function privado.escalonar_pendencias() is '[0053, 0060] pg_cron de hora em hora (O-02, O-08): alerta clínico imediato aberto sem acionamento depois de parametro.alerta_clinico_escalonar_minutos, ou com acionamento e sem conduta adotada depois de parametro.alerta_clinico_conduta_escalonar_horas, vira aviso de prioridade máxima à coordenação e à diretoria (app, push, whatsapp_interno), uma vez por alerta e por situação; evolução em erro_envio vira aviso à coordenação, uma vez por falha. Sem nome de família. Sem o parâmetro, a situação dele não escalona. Sem grant: só o cron (postgres) chama.';

-- --- 3. Ficha de visita liga para a coordenação (item 32) -----------------------
-- api.checklist_visita (0023) com coordenacao_clinica_telefone no lugar de
-- supervisao_medica_telefone na lista de parâmetros.
create or replace function api.checklist_visita(visita_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_v        public.visita;
  v_a        public.acompanhamento;
  v_f        public.familia;
  v_pr       public.profissional;
  v_def      jsonb;
  v_ver      text;
  v_def4     jsonb;
  v_reg      public.registro_atendimento;
  v_reg_json jsonb := null;
  v_bebes    jsonb;
  v_medicos  jsonb;
  v_regras   jsonb;
  v_ant      jsonb;
  v_alertas  jsonb;
  v_audios   jsonb;
  v_params   jsonb;
begin
  perform privado.autorizar(array['enfermeira', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select v.* into v_v from public.visita v where v.id = checklist_visita.visita_id;
  if not found then
    raise exception 'api.checklist_visita: visita % não existe', checklist_visita.visita_id using errcode = 'P0002';
  end if;
  select a.* into v_a from public.acompanhamento a where a.id = v_v.acompanhamento_id;
  select f.* into v_f from public.familia f where f.id = v_a.familia_id;
  select pr.* into v_pr from public.profissional pr where pr.id = v_v.profissional_id;

  if not (privado.tem_papel('coordenacao') or privado.tem_papel('diretoria')) then
    if v_pr.usuario_id is distinct from auth.uid() or not v_pr.ativa
       or v_a.familia_id not in (select fa.id from privado.familias_atribuidas() as fa(id)) then
      raise exception 'api.checklist_visita: visita de outra profissional ou família não atribuída (PRD 13)'
        using errcode = '42501';
    end if;
  end if;

  perform privado.registrar_leitura('familia', v_f.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.checklist_visita', 'visita_id', v_v.id));

  select i.definicao, i.versao into v_def, v_ver
  from public.instrumento i
  where i.codigo = 'DOC2_CHECKLIST' and i.vigente
  order by i.aprovado_em desc nulls last, i.criado_em desc limit 1;
  select i.definicao into v_def4
  from public.instrumento i
  where i.codigo = 'DOC4_MAMADA' and i.vigente
  order by i.aprovado_em desc nulls last, i.criado_em desc limit 1;

  select * into v_reg from assistencial.ler_registro_atendimento(v_v.id);
  if v_reg.id is not null then
    v_ver := coalesce(v_ver, v_reg.instrumento_versao);
    v_reg_json := pg_catalog.jsonb_build_object(
      'id', v_reg.id, 'profissional_id', v_reg.profissional_id, 'instrumento_versao', v_reg.instrumento_versao,
      'dados', v_reg.dados, 'resumo_descritivo', v_reg.resumo_descritivo, 'assinado_em', v_reg.assinado_em,
      'assinatura', v_reg.assinatura,
      'adendos', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'id', ad.id, 'motivo', ad.motivo, 'conteudo', ad.conteudo, 'criado_em', ad.criado_em,
                 'autor', p.nome) order by ad.criado_em, ad.id)
        from assistencial.ler_adendos(v_reg.id) ad
        left join public.perfil p on p.id = ad.autor_id), '[]'::jsonb));
    -- registro já assinado com versão que não é a vigente: mostra a definição daquela versão
    if not exists (select 1 from public.instrumento i where i.codigo = 'DOC2_CHECKLIST' and i.versao = v_reg.instrumento_versao and i.vigente) then
      select i.definicao into v_def from public.instrumento i
       where i.codigo = 'DOC2_CHECKLIST' and i.versao = v_reg.instrumento_versao;
      v_ver := v_reg.instrumento_versao;
    end if;
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', b.id, 'ordem', b.ordem, 'nome', b.nome, 'data_nascimento', b.data_nascimento,
           'peso_nascimento_g', b.peso_nascimento_g, 'peso_alta_g', b.peso_alta_g) order by b.ordem, b.id), '[]'::jsonb)
    into v_bebes from public.bebe b where b.familia_id = v_f.id;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', m.id, 'especialidade', m.especialidade, 'nome', m.nome,
           'telefone_e164', m.telefone_e164, 'email', m.email) order by m.especialidade, m.criado_em), '[]'::jsonb)
    into v_medicos from public.medico m where m.familia_id = v_f.id;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', r.id, 'grupo', r.grupo, 'descricao', r.descricao, 'severidade', r.severidade,
           'conduta', r.conduta, 'campo', r.campo, 'condicao', r.condicao,
           'instrumento_versao', r.instrumento_versao, 'ativa', r.ativa) order by r.id), '[]'::jsonb)
    into v_regras from public.regra_alerta r where r.instrumento_versao = v_ver;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'visita_id', x.visita_id, 'dia_numero', x.dia_numero, 'data', x.data,
           'dados', x.dados, 'resumo_descritivo', x.resumo_descritivo) order by x.dia_numero desc), '[]'::jsonb)
    into v_ant from assistencial.ler_registros_anteriores(v_v.id) x;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', al.id, 'regra_id', al.regra_id, 'bebe_id', al.bebe_id, 'severidade', al.severidade,
           'campo', al.campo, 'valor_observado', al.valor_observado, 'conduta', al.conduta,
           'reconhecido_em', al.reconhecido_em, 'sinal_identificado', al.sinal_identificado,
           'acionado_em', al.acionado_em, 'orientacao_medica', al.orientacao_medica,
           'conduta_adotada', al.conduta_adotada, 'fechado_em', al.fechado_em, 'versao', al.versao)
           order by al.criado_em, al.id), '[]'::jsonb)
    into v_alertas from assistencial.ler_alertas_visita(v_v.id) al;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', au.id, 'duracao_seg', au.duracao_seg, 'status', au.status, 'criado_em', au.criado_em,
           'transcricao', au.transcricao) order by au.criado_em, au.id), '[]'::jsonb)
    into v_audios from assistencial.ler_anexos_audio(v_v.id) au;

  select coalesce(pg_catalog.jsonb_object_agg(p.chave, p.valor), '{}'::jsonb)
    into v_params
  from public.parametro p
  where p.chave in ('transcricao_audio_ativa', 'audio_url_assinada_segundos', 'audio_visita',
                    'seletor_sinais_doc3_ativo',
                    'coordenacao_clinica_telefone');  -- [0060] item 32: liga para a coordenação, não para a supervisão

  return pg_catalog.jsonb_build_object(
    'visita', pg_catalog.jsonb_build_object(
      'id', v_v.id, 'acompanhamento_id', v_v.acompanhamento_id, 'profissional_id', v_v.profissional_id,
      'dia_numero', v_v.dia_numero, 'data', v_v.data, 'hora_prevista', v_v.hora_prevista,
      'estado', v_v.estado, 'checkin_em', v_v.checkin_em, 'checkout_em', v_v.checkout_em, 'versao', v_v.versao),
    'familia', pg_catalog.jsonb_build_object(
      'id', v_f.id, 'nome_exibicao', v_f.nome_exibicao, 'bairro', v_f.bairro, 'estado_sensivel', v_f.estado_sensivel,
      'dpp', v_f.dpp, 'data_nascimento', v_f.data_nascimento, 'data_alta', v_f.data_alta,
      'data_inicio_efetivo', v_f.data_inicio_efetivo, 'gemelar', v_f.gemelar),
    'acompanhamento', pg_catalog.jsonb_build_object(
      'id', v_a.id, 'dias_contratados', v_a.dias_contratados, 'ultimo_dia', v_v.dia_numero = v_a.dias_contratados),
    'profissional', pg_catalog.jsonb_build_object(
      'id', v_pr.id, 'nome', v_pr.nome, 'conselho', v_pr.conselho, 'conselho_uf', v_pr.conselho_uf,
      'conselho_numero', v_pr.conselho_numero),
    'instrumento', case when v_def is null then null else pg_catalog.jsonb_build_object(
      'codigo', 'DOC2_CHECKLIST', 'versao', v_ver, 'definicao', v_def) end,
    'instrumento_doc4', v_def4,
    'bebes', v_bebes,
    'medicos', v_medicos,
    'regras', v_regras,
    'registro', v_reg_json,
    'anteriores', v_ant,
    'alertas', v_alertas,
    'audios', v_audios,
    'parametros', v_params);
end;
$$;

-- --- 4. Base de conhecimento da Isadora (item 21) -----------------------------
-- Mesmo texto de supabase/dados/base_conhecimento_seed.sql. Voltam a rascunho:
-- texto mudado não fica aprovado sem o Leonardo.

update agente.base_conhecimento b
   set texto = 'A reserva é feita antes do parto, pela data provável do parto, a DPP. A janela ideal para reservar fica entre 28 e 36 semanas de gestação, e a contratação abre a partir de 20 semanas. Se o bebê chegar antes ou depois da DPP, a equipe organiza a agenda a partir da reserva já feita e acompanha a família nesse ajuste.

A Kraamzorg atende um número limitado de famílias por semana em cada região, para manter presença total e o mesmo padrão técnico em cada visita. Depois da reserva confirmada, o pré-natal online é agendado e a enfermeira responsável pelo acompanhamento é designada.',
       status = 'rascunho', aprovado_por = null, aprovado_em = null
 where b.tipo = 'faq' and b.titulo = 'Como funciona a reserva';

update agente.base_conhecimento b
   set texto = 'A Kraamzorg atende famílias em São Paulo capital e região, incluindo Alphaville, e em Londrina e região, incluindo Apucarana e Arapongas. Algumas cidades fora da capital têm taxa de deslocamento, proporcional aos dias de cuidado: o valor da tabela cobre 6 dias, e num pacote de 12 dias ela conta duas vezes. O valor, a equipe confirma com a família caso a caso. Fora dessas praças, ainda não há atendimento, embora a Kraamzorg esteja de olho em outras regiões para o futuro.

A confirmação da cobertura para o endereço exato da família sempre passa pela equipe, nunca pelo DDD do telefone.',
       status = 'rascunho', aprovado_por = null, aprovado_em = null
 where b.tipo = 'cobertura' and b.titulo = 'Atendem a minha região?';

update agente.base_conhecimento b
   set texto = 'Sim. Todos os pacotes podem ser parcelados em até 4 vezes sem juros no cartão ou pagos à vista no Pix. Pode haver taxa de deslocamento conforme a localização da família, cobrada a cada 6 dias de cuidado, e qualquer condição diferente da tabela, como mais parcelas ou desconto, o Leonardo apresenta depois da reunião online inicial com a Edilaine.',
       status = 'rascunho', aprovado_por = null, aprovado_em = null
 where b.tipo = 'faq' and b.titulo = 'Posso parcelar o pagamento?';

update agente.base_conhecimento b
   set texto = 'Depois da reunião, a Edilaine registra no sistema que ela aconteceu, e a conversa passa para o Leonardo, cofundador, que segue com a família a partir dali: tira as dúvidas que ficaram, apresenta as condições de pagamento, envia um formulário seguro para os dados do contrato, o contrato para assinatura eletrônica e o link de pagamento. A Isadora não volta a escrever para essa família.

Antes da reunião, pedidos de desconto, parcelamento diferente, cupom, indicação de médico e dúvidas de contrato ficam anotados pela Isadora para o Leonardo tratar depois da reunião.',
       status = 'rascunho', aprovado_por = null, aprovado_em = null
 where b.tipo = 'faq' and b.titulo = 'O que acontece depois da reunião com a Edilaine';

-- --- 5. Aviso das 34 semanas pelo WhatsApp interno (item 36) -------------------

create or replace function privado.recalculo_alerta_34s() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hoje        date := privado.op_hoje();
  v_limite      numeric := privado.venda_numero('prenatal_semanas_alerta');
  v_rec         record;
  v_exec        uuid;
  v_avaliadas   integer := 0;
  v_notificadas integer := 0;
  v_falta       text;
begin
  if not coalesce((select a.ativa from public.automacao a where a.id = 'alerta_34s'), false) then
    return pg_catalog.jsonb_build_object('ativa', false);
  end if;
  if v_limite is null then
    return pg_catalog.jsonb_build_object('ativa', true, 'parametro_ausente', 'prenatal_semanas_alerta');
  end if;

  for v_rec in
    select f.id as familia_id, f.dpp,
           (select cp.status::text from public.consulta_prenatal cp
             where cp.familia_id = f.id and cp.status in ('pendente', 'agendada', 'realizada')) as prenatal,
           (privado.op_designada(f.id, 'titular')).id as titular_id
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2 in ('pagamento_confirmado', 'nota_fiscal_emitida', 'consulta_prenatal_agendada',
                           'consulta_realizada', 'enfermeira_designada', 'aguardando_nascimento')
      and (v_hoje - (f.dpp - 280)) >= v_limite::integer * 7
      and not exists (select 1 from public.automacao_execucao e
                        where e.automacao_id = 'alerta_34s' and e.familia_id = f.id)
  loop
    v_avaliadas := v_avaliadas + 1;
    v_exec := privado.op_iniciar_automacao('alerta_34s', v_rec.familia_id, true);
    if v_exec is null then
      continue;
    end if;

    v_falta := concat_ws(' ',
      case when v_rec.prenatal is distinct from 'realizada' then 'A consulta pré-natal ainda não foi feita.' end,
      case when v_rec.titular_id is null then 'Falta a titular.' end);
    -- [0060] item 36: também pelo WhatsApp interno, e sem o nome da família
    -- (o texto vai ao grupo); quem abre o link vê a ficha.
    insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
    values ('coordenacao', 'normal', 'Uma família chegou às 34 semanas',
            'Gestação com ' || (public.ig(v_rec.dpp, v_hoje)).texto || '. '
              || coalesce(nullif(v_falta, ''), 'Pré-natal feito e titular definida.'),
            '/familias/' || v_rec.familia_id::text,
            array['app', 'push', 'whatsapp_interno']);
    v_notificadas := v_notificadas + 1;
  end loop;

  return pg_catalog.jsonb_build_object('ativa', true, 'familias_avaliadas', v_avaliadas, 'notificadas', v_notificadas);
end;
$$;
comment on function privado.recalculo_alerta_34s() is 'Etapa alerta_34s do recálculo diário (0011, PRD 10.1, D-10, P35 item 4): notifica só a coordenação, uma vez por família com contrato, ao chegar a parametro.prenatal_semanas_alerta (34) semanas; o aviso diz o que falta (consulta, titular) e leva o link da ficha. [0060] Canais app, push e whatsapp_interno; o texto não leva o nome da família. Nada à família. Sem o parâmetro, não dispara. Sem grant.';
