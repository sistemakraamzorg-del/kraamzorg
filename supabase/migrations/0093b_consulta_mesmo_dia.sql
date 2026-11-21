-- 0093b · R7 (agenda): a Isadora nativa no app, agenda e pedido para o mesmo dia
-- (PRD D-32, D-34, 11.14, 11.15; treinamento v4 cap. 5)
--
-- Depois do 0093a (valor `mesmo_dia` do enum tipo_consulta_equipe). Três coisas,
-- nenhuma função nova (a trava da 0028 sobre as funções do schema agente e os
-- grants continuam como estão):
--
--   1. Textos em mensagem_modelo, em rascunho (nenhum texto no código):
--      o aviso direto à coordenadora no pedido de mesmo dia, a instrução ao
--      modelo nesse caso e os três textos internos que o fluxo 4 do n8n tinha
--      no config (`textosSistema.agenda`) e o motor nativo lê do banco.
--   2. agente.registrar_consulta_equipe aceita `mesmo_dia`: destino
--      coordenacao_clinica, tarefa de prioridade alta, uma consulta aberta por
--      dia e conversa, e devolve `aviso_coordenacao` ({telefone, mensagem}) para
--      o servidor mandar ao WhatsApp dela na hora. Tipo antigo: mesma resposta
--      de antes (a chave nova só aparece no mesmo dia).
--   3. agente.parametros_agenda devolve também `motor` (parametro.agente_motor,
--      `n8n` se ausente) e `textos`. O app lê o motor por aqui para decidir se
--      a tela "Agenda da Edilaine" fala com o n8n ou com o módulo nativo, sem
--      abrir leitura de parametro para ninguém.
--
-- [confirmar: Edilaine] texto do aviso à coordenadora. O treinamento v4 pede o
-- nome da família no aviso; a regra do sistema (nome de paciente fora de
-- assunto, URL e log) e o texto atual do aviso de reunião marcada (0075) ficam
-- sem nome: a ficha vai no link.

-- =============================================================================
-- 1. Textos
-- =============================================================================

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('coordenacao_mesmo_dia', 'whatsapp', 'equipe',
   '⏰ Uma família quer conversar hoje / {pergunta} / Confira a agenda do dia e responda na ficha: {link_ficha}',
   array['pergunta', 'link_ficha'], 'rascunho'),
  ('instrucao_mesmo_dia', 'whatsapp', 'agente',
   'O pedido foi para a Edilaine agora, pelo WhatsApp dela. Ela confere a agenda do dia e responde por aqui. Diga que vai ver com ela e que a resposta vem nesta conversa, sem prometer horário nem prazo. Não ofereça horário, não marque e não diga que hoje é impossível.',
   array[]::text[], 'rascunho'),
  ('agenda_pergunta_horario', 'whatsapp', 'equipe',
   'Horário para a reunião inicial com a Edilaine',
   array[]::text[], 'rascunho'),
  ('agenda_pergunta_reuniao_equipe', 'whatsapp', 'equipe',
   'A família quer mudar ou cancelar a reunião que a equipe marcou',
   array[]::text[], 'rascunho'),
  ('agenda_pergunta_mesmo_dia', 'whatsapp', 'equipe',
   'A família quer conversar hoje com a Edilaine',
   array[]::text[], 'rascunho')
on conflict (chave) do nothing;


-- =============================================================================
-- 2. agente.registrar_consulta_equipe com o tipo mesmo_dia
-- =============================================================================

create or replace function agente.registrar_consulta_equipe(
  conversa_id uuid,
  tipo        text,
  pergunta    text,
  preferencia jsonb default '{}'::jsonb
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c        public.conversa;
  v_tipo     public.tipo_consulta_equipe;
  v_pergunta text := privado.campo_livre(privado.mascarar_documentos(registrar_consulta_equipe.pergunta));
  v_pref     jsonb := coalesce(registrar_consulta_equipe.preferencia, '{}'::jsonb);
  v_fam      uuid;
  v_dest     public.handoff_destino;
  v_prior    public.prioridade := 'normal';
  v_dias     numeric;
  v_q        public.consulta_equipe;
  v_tarefa   uuid;
  v_grupo    jsonb;
  v_chave    text;
  v_legivel  text;
  v_pref_txt text;
  v_tel      text;
  v_modelo   text;
  v_link     text;
  v_aviso    jsonb;
begin
  perform privado.agente_contexto();
  if registrar_consulta_equipe.tipo is null
     or registrar_consulta_equipe.tipo not in ('area', 'duvida', 'horario_edilaine', 'mesmo_dia') then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'tipo_invalido');
  end if;
  v_tipo := registrar_consulta_equipe.tipo::public.tipo_consulta_equipe;
  if v_pergunta is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'pergunta_obrigatoria');
  end if;
  if pg_catalog.jsonb_typeof(v_pref) <> 'object' then
    v_pref := '{}'::jsonb;
  end if;
  -- preferência de horário: só texto curto (dias e períodos que a família disse)
  v_pref := (select coalesce(pg_catalog.jsonb_object_agg(k.key, pg_catalog.to_jsonb(privado.campo_livre(privado.mascarar_documentos(k.value #>> '{}')))), '{}'::jsonb)
             from pg_catalog.jsonb_each(v_pref) k
             where k.key in ('dias', 'periodos', 'observacao', 'motivo', 'prioridade')
               and pg_catalog.jsonb_typeof(k.value) = 'string');
  if v_pref ->> 'prioridade' = 'alta' or v_tipo = 'mesmo_dia' then
    v_prior := 'alta';
  end if;
  v_pref := v_pref - 'prioridade';

  select c.* into v_c from public.conversa c where c.id = registrar_consulta_equipe.conversa_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  if v_c.classificacao in ('nao_classificado', 'lead', 'cliente') then
    v_fam := privado.agente_garantir_familia(v_c.id, true, null);
  elsif v_c.familia_id is not null then
    v_fam := privado.familia_vigente(v_c.familia_id);
  end if;

  v_dest := case when v_tipo in ('horario_edilaine', 'mesmo_dia') then 'coordenacao_clinica' else 'comercial' end;

  -- consulta aberta igual: não avisa de novo (horário: só acrescenta a preferência;
  -- mesmo dia: uma por conversa em cada dia, para a coordenadora não receber o
  -- mesmo aviso a cada mensagem)
  select q.* into v_q
  from public.consulta_equipe q
  where q.conversa_id = v_c.id and q.tipo = v_tipo and q.status = 'aberta'
    and (v_tipo = 'horario_edilaine'
         or (v_tipo = 'mesmo_dia'
             and (q.criado_em at time zone 'America/Sao_Paulo')::date = (pg_catalog.now() at time zone 'America/Sao_Paulo')::date)
         or (v_tipo in ('area', 'duvida') and privado.normalizar_local(q.pergunta) = privado.normalizar_local(v_pergunta)))
  order by q.criado_em desc
  limit 1
  for update;
  if found then
    if v_tipo = 'horario_edilaine' then
      update public.consulta_equipe q
         set preferencia = q.preferencia || v_pref, pergunta = v_pergunta
       where q.id = v_q.id;
    end if;
    return pg_catalog.jsonb_build_object('ok', true, 'duplicado', true, 'consulta_id', v_q.id, 'destino', v_q.destino,
                                         'mensagem_grupo', null, 'grupo_jid', null);
  end if;

  v_dias := privado.agente_parametro_numero('agenda_consulta_horario_dias');
  insert into public.consulta_equipe (conversa_id, familia_id, tipo, pergunta, preferencia, destino, expira_em)
  values (v_c.id, v_fam, v_tipo, v_pergunta, v_pref, v_dest,
          case when v_tipo = 'horario_edilaine' and v_dias > 0
               then pg_catalog.now() + pg_catalog.make_interval(days => v_dias::integer) end)
  returning * into v_q;

  insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
  values ('responder_consulta_isadora', v_fam,
          case when v_dest = 'comercial' then 'comercial'::public.papel_usuario else 'coordenacao'::public.papel_usuario end,
          v_prior, 'Responder consulta da Isadora',
          pg_catalog.jsonb_build_object('consulta_id', v_q.id, 'tipo', v_tipo))
  returning id into v_tarefa;

  v_chave := case when v_tipo = 'horario_edilaine' then 'grupo_consulta_horario' else 'grupo_consulta' end;
  v_legivel := case v_tipo when 'area' then 'Área de atendimento' when 'mesmo_dia' then 'Pedido para o mesmo dia' else 'Dúvida' end;
  v_pref_txt := nullif(pg_catalog.concat_ws(', ', v_pref ->> 'dias', v_pref ->> 'periodos'), '');
  v_grupo := privado.agenda_mensagem_grupo(v_chave, v_c.id, v_dest,
    pg_catalog.jsonb_build_object('tipo_legivel', v_legivel, 'pergunta', v_pergunta,
                                  'preferencia', coalesce(v_pref_txt, 'outro horário')));

  -- mesmo dia: aviso direto ao WhatsApp da coordenadora, interno (sem pausa e sem
  -- janela de horário), com o texto de mensagem_modelo.coordenacao_mesmo_dia.
  -- Sem telefone válido ou sem texto, não há aviso direto: a consulta segue na
  -- tela e no grupo.
  if v_tipo = 'mesmo_dia' then
    v_tel := privado.agente_parametro('coordenacao_clinica_telefone') #>> '{}';
    if v_tel is null or v_tel !~ '^\+[1-9][0-9]{7,14}$' then
      v_tel := null;
    end if;
    v_modelo := coalesce(privado.agente_texto('coordenacao_mesmo_dia', true), privado.agente_texto('coordenacao_mesmo_dia', false));
    if v_tel is not null and v_modelo is not null then
      v_link := pg_catalog.replace(coalesce(privado.agente_parametro('link_ficha_modelo') #>> '{}', ''), '{familia_id}', coalesce(v_fam::text, ''));
      v_aviso := pg_catalog.jsonb_build_object(
        'telefone', v_tel,
        'mensagem', pg_catalog.replace(
          privado.aplicar_texto(v_modelo, null, pg_catalog.jsonb_build_object('pergunta', v_pergunta, 'link_ficha', v_link)),
          ' / ', E'\n'));
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'duplicado', false,
    'consulta_id', v_q.id,
    'tarefa_id', v_tarefa,
    'destino', v_dest,
    'mensagem_grupo', v_grupo -> 'mensagem',
    'mensagem_grupo_aprovada', v_grupo -> 'aprovada',
    'grupo_jid', v_grupo -> 'grupo_jid',
    'aviso_coordenacao', v_aviso,
    -- instrução para o modelo (não vai à família): vale o texto aprovado ou, enquanto for rascunho, o rascunho
    'instrucao_agente', coalesce(
      privado.agente_texto(case when v_tipo = 'mesmo_dia' then 'instrucao_mesmo_dia'
                                when v_pref ->> 'motivo' = 'indisponivel' then 'instrucao_agenda_indisponivel'
                                else 'instrucao_consulta' end, true),
      privado.agente_texto(case when v_tipo = 'mesmo_dia' then 'instrucao_mesmo_dia'
                                when v_pref ->> 'motivo' = 'indisponivel' then 'instrucao_agenda_indisponivel'
                                else 'instrucao_consulta' end, false)));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.registrar_consulta_equipe(uuid, text, text, jsonb) is '[v4.3] Apêndice A: grava a consulta à equipe (area, duvida, horario_edilaine ou, [0093b, D-34] mesmo_dia), cria a tarefa responder_consulta_isadora e devolve o texto do grupo e o JID do destino. Não pausa a Isadora, não abre handoff e não muda o modo. Consulta aberta igual na mesma conversa não reavisa. Pergunta e preferência passam pela máscara de documentos e por 200 caracteres. [0093b] mesmo_dia: destino coordenacao_clinica, prioridade alta, uma por conversa em cada dia, e devolve aviso_coordenacao {telefone, mensagem} (mensagem_modelo.coordenacao_mesmo_dia) para o servidor avisar a coordenadora no WhatsApp na hora; a Isadora não marca e não oferece horário.';


-- =============================================================================
-- 3. agente.parametros_agenda com o motor e os textos internos
-- =============================================================================

create or replace function agente.parametros_agenda() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_bloco   integer := privado.agenda_bloco();
  v_faixas  jsonb := privado.agente_parametro('agenda_faixas');
  v_janela  numeric := coalesce(privado.agente_parametro_numero('agenda_janela_dias'), 0);
  v_leo     boolean := privado.agente_parametro_ligado('agenda_convidar_leonardo');
begin
  perform privado.agente_contexto();
  if v_faixas is null or pg_catalog.jsonb_typeof(v_faixas) <> 'object' then
    v_faixas := '{}'::jsonb;
  end if;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'configurada', v_bloco is not null and v_janela > 0 and v_faixas <> '{}'::jsonb,
    'fuso', 'America/Sao_Paulo',
    'bloco_minutos', v_bloco,
    'faixas', v_faixas,
    'periodos', coalesce(privado.agente_parametro('agenda_periodos'), '{}'::jsonb),
    -- [0075, D-22] a regra de corte é antecedencia_dias e hora_minima. antecedencia_horas
    -- continua na resposta só para um fluxo antigo, ainda não reimportado, não quebrar.
    'antecedencia_dias', privado.agenda_antecedencia_dias(),
    'hora_minima', pg_catalog.to_char(privado.agenda_hora_minima(), 'HH24:MI'),
    'antecedencia_horas', coalesce(privado.agente_parametro_numero('agenda_antecedencia_horas'), 0),
    'intervalo_minutos', coalesce(privado.agente_parametro_numero('agenda_intervalo_minutos'), 0),
    'janela_dias', v_janela,
    'titulo_evento', privado.agente_parametro('agenda_titulo_evento') #>> '{}',
    'descricao_evento', privado.agente_parametro('agenda_descricao_evento') #>> '{}',
    'convidar_leonardo', v_leo,
    'leonardo_email', case when v_leo then privado.agente_parametro('agenda_leonardo_email') #>> '{}' end,
    'condutora_perfil_id', privado.agente_parametro('agenda_condutora_perfil_id') #>> '{}',
    'lembrete_hora', privado.agente_parametro('agenda_lembrete_hora') #>> '{}',
    'janela_envio', privado.agente_parametro('agente_janela_envio'),
    'cadencia_dias', privado.agente_parametro('agente_cadencia_dias'),
    -- [0093b, D-31] quem é dono do agente (n8n ou nativo) e os textos internos
    -- que o fluxo 4 do n8n tinha no config: perguntas à equipe quando a família
    -- não deu palavras próprias. Nenhum vai à família.
    'motor', coalesce(privado.agente_parametro('agente_motor') #>> '{}', 'n8n'),
    'textos', pg_catalog.jsonb_build_object(
      'pergunta_horario', privado.agente_texto('agenda_pergunta_horario', false),
      'pergunta_reuniao_equipe', privado.agente_texto('agenda_pergunta_reuniao_equipe', false),
      'pergunta_mesmo_dia', privado.agente_texto('agenda_pergunta_mesmo_dia', false)));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.parametros_agenda() is '[v4.3] Apêndice A: configuração da agenda da reunião inicial (parametro.agenda_*): faixas por dia da semana, períodos do dia (manhã, tarde, noite), bloco, [0075] antecedência em dias (nunca menor que 1) e hora mínima (D-22), intervalo, janela em dias, título e descrição do evento, se o Leonardo é convidado, quem conduz, hora do lembrete e janela de envio. antecedencia_horas continua na resposta, sem efeito. configurada falso (sem bloco, janela ou faixa) faz o fluxo 4 devolver sem_horario e abrir a consulta horario_edilaine. Nenhum id de calendário nem credencial: isso é config do build (PRD 19.5). [0093b, D-31] motor (parametro.agente_motor, n8n se ausente) e textos (as três perguntas internas à equipe, de mensagem_modelo agenda_pergunta_*).';
