-- =============================================================================
-- 0075_agenda_dia_seguinte_nutricao.sql
--
-- Revisão 2 da interface (reunião de 10/11/2026), frente Isadora e agenda.
-- PRD v4.8: D-22 (agenda) e D-23 (destino de quem não avança).
--
-- 1. D-22, ações 1 e 2: a Isadora só oferece horário a partir do dia seguinte,
--    nunca no mesmo dia, e nunca antes da hora mínima.
--      * parametro.agenda_antecedencia_dias (padrão 1, mínimo 1, com trava no
--        banco) e parametro.agenda_hora_minima (padrão "09:00"). Os dois são
--        restritos, como todo agenda_* (0029).
--      * privado.agenda_inicio_permitido(inicio, referencia): a data do
--        horário, em America/Sao_Paulo, é pelo menos a data da referência mais
--        os dias de antecedência, e a hora não fica antes da hora mínima.
--      * privado.agenda_opcao e agente.registrar_opcoes_horario passam a usar
--        essa regra no lugar de agenda_antecedencia_horas, que fica sem efeito
--        e não é apagado. O erro devolvido continua 'antecedencia'.
--      * agente.parametros_agenda devolve antecedencia_dias e hora_minima.
--    A agenda da equipe (api.agendar_sessao_venda) não muda: marcar para o
--    mesmo dia é exceção feita à mão.
-- 2. D-22, ação 3: aviso à coordenadora a cada reunião confirmada pela Isadora.
--      * mensagem_modelo.coordenacao_reuniao_agendada, em rascunho (C-43): dia,
--        data, hora e link da ficha. Sem nome e sem dado clínico.
--      * agente.aviso_coordenacao_reuniao(conversa_id): devolve o telefone de
--        parametro.coordenacao_clinica_telefone (E.164) e o texto pronto. O
--        fluxo 4 envia. Telefone vazio ou inválido: telefone nulo, nada sai e
--        nada quebra. O aviso ao grupo (grupo_reuniao_agendada) continua.
-- 3. D-23, ação 11: nutrição é o destino padrão de quem não avança.
--      * agente.registrar_marco: 'sem_interesse' leva o P1 para nutricao (antes,
--        perdido com motivo sem_interesse); marco novo 'fechou_com_outro' leva
--        para perdido com motivo optou_outro_servico (de nutricao, passando por
--        em_conversa_ia, as duas transições que a máquina já tem). Os dois
--        cancelam os retornos agendados e gravam qualificacao.retornos_parados_em:
--        com a marca e o P1 em nutricao ou perdido, o motor não agenda cadência
--        nova para a família. Nenhum marco leva a nao_qualificado.
--      * agente.atualizar_lead aceita as chaves fechou_com_outro e nutricao
--        (viram marco; nutricao é para quem vai pensar ou achou caro e não para
--        a cadência) e reabre também quem está em nutricao e volta a informar
--        DPP ou cidade; a reabertura apaga a marca.
--      * privado.agendar_followup_d1 (o motor da cadência): pula a família com
--        a marca e, com parametro.agente_nutricao_apos_cadencia ligado, leva
--        para nutricao o lead que recebeu a cadência inteira e não respondeu.
--      * privado.transicao_permitida: as transições para nao_qualificado deixam
--        de ser automáticas. Só uma pessoa da equipe move para lá.
--
-- As funções trocadas levam o corpo vigente inteiro (0013 e 0028), com as
-- linhas marcadas [0075] como única diferença. Sem tabela nova, sem enum novo,
-- sem coluna nova. Idempotente: pode ser colada de novo no SQL Editor.
-- SQL escrito, não aplicado: depende de revisão humana (CLAUDE.md).
-- =============================================================================


-- =============================================================================
-- 1. Parâmetros e texto
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('agenda_antecedencia_dias', '1',
   '[0075] PRD 6.8, D-22: a primeira data que a Isadora pode oferecer é hoje mais este número de dias, em America/Sao_Paulo. Com 1, só a partir de amanhã, nunca no mesmo dia. Mínimo 1. Substitui agenda_antecedencia_horas como regra de corte. [confirmar: Edilaine, O-23]'),
  ('agenda_hora_minima', '"09:00"',
   '[0075] PRD 6.8, D-22: nenhuma opção de horário da reunião inicial começa antes desta hora (HH:MM), qualquer que seja a faixa cadastrada. [confirmar: Edilaine, C-20]'),
  ('agente_nutricao_apos_cadencia', 'true',
   '[0075] PRD 7.1, D-23: ligado, o lead do pipeline 1 que recebeu todos os retornos da cadência (agente_cadencia_dias) e não respondeu vai para nutrição. Desligado, ele fica no estágio em que estava. [confirmar: Leonardo]')
on conflict (chave) do nothing;

update public.parametro
   set descricao = '[v4.3] PRD 6.8: antecedência mínima em horas. [0075] Sem efeito desde a D-22: vale agenda_antecedencia_dias. A chave fica para o histórico.'
 where chave = 'agenda_antecedencia_horas';

-- Trava no banco: a antecedência em dias nunca é menor que 1 e a hora mínima
-- é sempre HH:MM. Quem mantém os parâmetros da agenda é a implantação, por
-- SQL; um valor errado é recusado na gravação, não descoberto na conversa.
alter table public.parametro drop constraint if exists parametro_agenda_antecedencia_dias_minimo;
alter table public.parametro add constraint parametro_agenda_antecedencia_dias_minimo
  check (chave <> 'agenda_antecedencia_dias' or valor @? '$ ? (@.type() == "number" && @ >= 1)');

alter table public.parametro drop constraint if exists parametro_agenda_hora_minima_formato;
alter table public.parametro add constraint parametro_agenda_hora_minima_formato
  check (chave <> 'agenda_hora_minima'
         or (jsonb_typeof(valor) = 'string' and coalesce((valor #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$', false)));

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('coordenacao_reuniao_agendada', 'whatsapp', 'equipe',
   '📅 Reunião inicial marcada pela Isadora / {dia}, {data}, às {hora} / Ficha: {link_ficha}',
   array['dia', 'data', 'hora', 'link_ficha'], 'rascunho')
on conflict (chave) do nothing;


-- =============================================================================
-- 2. Regra do dia seguinte e da hora mínima (D-22)
-- =============================================================================

create or replace function privado.agenda_antecedencia_dias() returns integer
  language sql
  stable
  set search_path = ''
  as $$ select greatest(1, coalesce(pg_catalog.floor(privado.agente_parametro_numero('agenda_antecedencia_dias')), 1))::integer $$;
comment on function privado.agenda_antecedencia_dias() is '[0075] parametro.agenda_antecedencia_dias (D-22). Nunca menor que 1: ausente, zero ou inválido conta como 1, e a Isadora nunca oferece horário para o mesmo dia. Sem grant.';

create or replace function privado.agenda_hora_minima() returns time
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v text := privado.agente_parametro('agenda_hora_minima') #>> '{}';
begin
  if v ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return v::time;
  end if;
  return null;
end;
$$;
comment on function privado.agenda_hora_minima() is '[0075] parametro.agenda_hora_minima (HH:MM) como hora (D-22). Nulo se ausente ou fora do formato: aí vale só a faixa cadastrada. Sem grant.';

create or replace function privado.agenda_inicio_permitido(inicio timestamptz, referencia timestamptz) returns boolean
  language sql
  stable
  set search_path = ''
  as $$
  select (agenda_inicio_permitido.inicio at time zone 'America/Sao_Paulo')::date
           >= (agenda_inicio_permitido.referencia at time zone 'America/Sao_Paulo')::date + privado.agenda_antecedencia_dias()
     and (agenda_inicio_permitido.inicio at time zone 'America/Sao_Paulo')::time
           >= coalesce(privado.agenda_hora_minima(), '00:00'::time)
$$;
comment on function privado.agenda_inicio_permitido(timestamptz, timestamptz) is '[0075] D-22: o horário pode ser oferecido pela Isadora? A data dele, em America/Sao_Paulo, é pelo menos a data da referência mais agenda_antecedencia_dias (nunca o mesmo dia) e a hora não fica antes de agenda_hora_minima. Sem grant.';

comment on function privado.agenda_antecedencia() is '[v4.3] parametro.agenda_antecedencia_horas como intervalo. [0075] Sem uso desde a D-22: a regra é privado.agenda_inicio_permitido. Sem grant.';

create or replace function privado.agenda_opcao(conversa_id uuid, id_opcao uuid, exigir_conferida boolean) returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_o public.sessao_venda_opcao;
begin
  select o.* into v_o
  from public.sessao_venda_opcao o
  where o.id = agenda_opcao.id_opcao and o.conversa_id = agenda_opcao.conversa_id
  for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'inexistente');
  end if;
  if v_o.escolhida_em is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'usada');
  end if;
  if v_o.descartada_em is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'descartada');
  end if;
  if v_o.valida_ate <= pg_catalog.now() then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'expirada');
  end if;
  -- Horário que já passou nunca vale.
  if v_o.inicio <= pg_catalog.now() then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'expirada');
  end if;
  -- [0075, D-22] a antecedência é a data: a opção nunca cai no dia em que foi
  -- oferecida (ela só vale nesse dia, valida_ate) nem antes da hora mínima.
  if not privado.agenda_inicio_permitido(v_o.inicio, v_o.consultada_em) then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'antecedencia');
  end if;
  if agenda_opcao.exigir_conferida and v_o.conferida_em is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'nao_conferida');
  end if;
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'opcao', pg_catalog.jsonb_build_object(
      'id_opcao', v_o.id, 'inicio', v_o.inicio, 'fim', v_o.fim,
      'dia_semana', privado.agenda_dia_semana(v_o.inicio), 'data', privado.agenda_data(v_o.inicio),
      'hora', privado.agenda_hora(v_o.inicio), 'texto', privado.agenda_texto(v_o.inicio),
      'consultada_em', v_o.consultada_em, 'conferida_em', v_o.conferida_em));
end;
$$;
comment on function privado.agenda_opcao(uuid, uuid, boolean) is '[v4.3] Confere uma opção de horário: da conversa, não usada, não descartada, oferecida hoje (valida_ate), ainda no futuro e, [0075], com data pelo menos no dia seguinte ao da oferta e hora a partir da hora mínima (privado.agenda_inicio_permitido); com exigir_conferida, também conferida na escolha. Devolve {ok, opcao} ou {ok: false, erro}. Sem grant.';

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
    'cadencia_dias', privado.agente_parametro('agente_cadencia_dias'));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.parametros_agenda() is '[v4.3] Apêndice A: configuração da agenda da reunião inicial (parametro.agenda_*): faixas por dia da semana, períodos do dia (manhã, tarde, noite), bloco, [0075] antecedência em dias (nunca menor que 1) e hora mínima (D-22), intervalo, janela em dias, título e descrição do evento, se o Leonardo é convidado, quem conduz, hora do lembrete e janela de envio. antecedencia_horas continua na resposta, sem efeito. configurada falso (sem bloco, janela ou faixa) faz o fluxo 4 devolver sem_horario e abrir a consulta horario_edilaine. Nenhum id de calendário nem credencial: isso é config do build (PRD 19.5).';

create or replace function agente.registrar_opcoes_horario(conversa_id uuid, opcoes jsonb, consultada_em timestamptz) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c        public.conversa;
  v_bloco    integer := privado.agenda_bloco();
  v_consulta timestamptz := coalesce(registrar_opcoes_horario.consultada_em, pg_catalog.now());
  v_ate      timestamptz;
  v_item     jsonb;
  v_inicio   timestamptz;
  v_inicios  timestamptz[] := '{}';
  v_out      jsonb := '[]'::jsonb;
  v_id       uuid;
  v_fam      uuid;
  v_o        public.oportunidade;
begin
  perform privado.agente_contexto();
  if v_bloco is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'agenda_nao_configurada');
  end if;
  select c.* into v_c from public.conversa c where c.id = registrar_opcoes_horario.conversa_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  if pg_catalog.jsonb_typeof(registrar_opcoes_horario.opcoes) <> 'array'
     or pg_catalog.jsonb_array_length(registrar_opcoes_horario.opcoes) not between 1 and 3 then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'opcoes_invalidas');
  end if;
  -- a consulta que gerou as opções é de agora: uma consulta velha ou do futuro
  -- não vale (nunca se confirma horário com base em consulta de outro momento)
  if v_consulta < pg_catalog.now() - interval '15 minutes' or v_consulta > pg_catalog.now() + interval '1 minute' then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'consulta_antiga');
  end if;
  v_ate := privado.agenda_fim_do_dia(v_consulta);

  for v_item in select e.value from pg_catalog.jsonb_array_elements(registrar_opcoes_horario.opcoes) e loop
    v_inicio := (case pg_catalog.jsonb_typeof(v_item) when 'string' then v_item #>> '{}' else v_item ->> 'inicio' end)::timestamptz;
    if v_inicio is null then
      return pg_catalog.jsonb_build_object('ok', false, 'erro', 'opcoes_invalidas');
    end if;
    -- [0075, D-22] nunca hoje, nunca antes da hora mínima, nunca no passado
    if v_inicio <= pg_catalog.now() or not privado.agenda_inicio_permitido(v_inicio, pg_catalog.now()) then
      return pg_catalog.jsonb_build_object('ok', false, 'erro', 'antecedencia');
    end if;
    if v_inicio = any (v_inicios) then
      return pg_catalog.jsonb_build_object('ok', false, 'erro', 'opcoes_repetidas');
    end if;
    v_inicios := v_inicios || v_inicio;
  end loop;

  -- as opções anteriores da conversa deixam de valer
  update public.sessao_venda_opcao o
     set descartada_em = pg_catalog.now()
   where o.conversa_id = v_c.id and o.escolhida_em is null and o.descartada_em is null;

  foreach v_inicio in array v_inicios loop
    insert into public.sessao_venda_opcao (conversa_id, inicio, fim, consultada_em, valida_ate)
    values (v_c.id, v_inicio, v_inicio + pg_catalog.make_interval(mins => v_bloco), v_consulta, v_ate)
    returning id into v_id;
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id_opcao', v_id, 'inicio', v_inicio, 'fim', v_inicio + pg_catalog.make_interval(mins => v_bloco),
      'dia_semana', privado.agenda_dia_semana(v_inicio), 'data', privado.agenda_data(v_inicio),
      'hora', privado.agenda_hora(v_inicio), 'texto', privado.agenda_texto(v_inicio)));
  end loop;

  -- interesse na reunião: o relógio da contingência sessao_sem_agenda
  if v_c.classificacao in ('nao_classificado', 'lead', 'cliente') then
    v_fam := privado.agente_garantir_familia(v_c.id, true, null);
    v_o := privado.agente_oportunidade_aberta(v_fam);
    update public.oportunidade o set sessao_interesse_em = coalesce(o.sessao_interesse_em, pg_catalog.now())
     where o.id = v_o.id;
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'opcoes', v_out, 'valida_ate', v_ate, 'consultada_em', v_consulta);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.registrar_opcoes_horario(uuid, jsonb, timestamptz) is '[v4.3] Apêndice A: grava as opções que a Isadora vai oferecer (até 3), com valida_ate no fim do dia da consulta em America/Sao_Paulo, descarta as anteriores da conversa e devolve o id_opcao e o texto de cada uma. [0075] Recusa com antecedencia a opção para hoje, antes da hora mínima ou no passado (D-22). Recusa consulta com mais de 15 minutos (consulta_antiga). Marca o interesse na reunião (sessao_interesse_em).';

comment on function agente.validar_opcao_horario(uuid, uuid) is '[v4.3] Apêndice A: a opção foi oferecida hoje nesta conversa, não foi usada e respeita a antecedência? [0075] Antecedência é a data: recusa opção com a data do dia em que foi oferecida ou hora antes de agenda_hora_minima (D-22). ok com início, fim e texto; senão erro expirada, usada, antecedencia, descartada ou inexistente. Só lê: a conferência na escolha é registrar_conferencia_horario.';


-- =============================================================================
-- 3. Aviso à coordenadora a cada reunião confirmada pela Isadora (D-22)
-- =============================================================================
-- Aviso interno, como o do grupo: não passa por agente.pode_enviar, não tem
-- pausa nem janela de horário. O conversa_id vem do estado do fluxo 4, nunca
-- do modelo. Texto em rascunho sai igual (é interno) e volta com aprovada
-- falso, como em privado.agenda_mensagem_grupo.
create or replace function agente.aviso_coordenacao_reuniao(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c        public.conversa;
  v_fam      uuid;
  v_s        public.sessao_venda;
  v_tel      text;
  v_modelo   text;
  v_aprovado boolean;
  v_link     text;
  v_msg      text;
begin
  perform privado.agente_contexto();
  select c.* into v_c from public.conversa c where c.id = aviso_coordenacao_reuniao.conversa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  if v_c.familia_id is not null then
    v_fam := privado.familia_vigente(v_c.familia_id);
  end if;
  select s.* into v_s
  from public.sessao_venda s
  where s.familia_id = v_fam and s.status = 'agendada' and s.agendada_por = 'isadora'
  order by s.agendada_para
  limit 1;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'sem_reuniao');
  end if;

  v_tel := privado.agente_parametro('coordenacao_clinica_telefone') #>> '{}';
  if v_tel is null or v_tel !~ '^\+[1-9][0-9]{7,14}$' then
    v_tel := null;
  end if;

  v_modelo := privado.agente_texto('coordenacao_reuniao_agendada', true);
  v_aprovado := v_modelo is not null;
  if v_modelo is null then
    v_modelo := privado.agente_texto('coordenacao_reuniao_agendada', false);
  end if;
  if v_tel is null or v_modelo is null then
    return pg_catalog.jsonb_build_object('ok', true, 'telefone', v_tel, 'mensagem', null, 'aprovada', false);
  end if;

  v_link := pg_catalog.replace(coalesce(privado.agente_parametro('link_ficha_modelo') #>> '{}', ''), '{familia_id}', v_fam::text);
  v_msg := privado.aplicar_texto(v_modelo, null, pg_catalog.jsonb_build_object(
             'dia', privado.agenda_dia_semana(v_s.agendada_para),
             'data', privado.agenda_data(v_s.agendada_para),
             'hora', privado.agenda_hora(v_s.agendada_para),
             'link_ficha', v_link));
  v_msg := pg_catalog.replace(v_msg, ' / ', E'\n');

  return pg_catalog.jsonb_build_object('ok', true, 'telefone', v_tel, 'mensagem', v_msg, 'aprovada', v_aprovado);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.aviso_coordenacao_reuniao(uuid) is '[0075] D-22, PRD 11.14 e 23.3: aviso interno à coordenadora a cada reunião inicial confirmada pela Isadora (criada ou remarcada). Devolve {ok, telefone, mensagem, aprovada}: o telefone de parametro.coordenacao_clinica_telefone (E.164; nulo se vazio ou inválido) e o texto de mensagem_modelo.coordenacao_reuniao_agendada com dia, data, hora e link da ficha, sem nome e sem dado clínico. Sem telefone ou sem texto, mensagem nula: o fluxo 4 não envia e nada quebra. Sem reunião agendada pela Isadora: erro sem_reuniao.';


-- =============================================================================
-- 4. Nutrição como destino padrão (D-23)
-- =============================================================================

-- nao_qualificado só por pessoa da equipe: nenhuma automação e nenhuma função
-- do agente leva a ele (PRD 7.1).
update privado.transicao_permitida
   set automatica = false
 where maquina = 'p1' and para = 'nao_qualificado' and automatica;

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
                                      'fechou_com_outro') then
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
        -- A máquina (PRD 7.1) não tem nutricao para perdido, e nutrição é onde a maioria
        -- está quando conta isso. O caminho que ela tem é nutricao, em_conversa_ia, perdido.
        if v_o.estagio_p1 = 'nutricao' then
          v_aviso := privado.agente_transicionar(v_o.id, 'em_conversa_ia', 'agente: fechou_com_outro');
        end if;
        if v_aviso is null then
          v_aviso := privado.agente_transicionar(v_o.id, 'perdido', 'agente: fechou_com_outro');
        end if;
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
comment on function agente.registrar_marco(uuid, text, text) is 'Apêndice A [v4.3]: pdf_enviado, sessao_interesse, quer_contratar (qualificacao.quer_contratar_em), proximo_contato (data ou semanas-alvo pela DPP), nao_contatar (cancela conteúdo e marketing agendados), nutricao (P1 para nutricao, sem cancelar a cadência), anotacao_comercial (texto curto, mascarado, guardado em qualificacao.anotacoes_comerciais, as 10 últimas, para o resumo do Leonardo) e, [0075, D-23], sem_interesse (P1 para nutricao, cancela follow-ups e retorno combinado; antes ia para perdido) e fechou_com_outro (a pessoa informou que fechou com outra empresa ou outra solução: P1 para perdido com motivo optou_outro_servico, de nutricao passando por em_conversa_ia; cancela follow-ups, retorno e régua). Os dois gravam qualificacao.retornos_parados_em, que impede o motor de agendar cadência nova enquanto o P1 estiver em nutricao ou perdido. Nenhum marco leva a nao_qualificado. Grava evento na linha do tempo.';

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
                                         'quer_contratar', 'sem_interesse', 'fechou_com_outro', 'nutricao'];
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
comment on function agente.atualizar_lead(uuid, jsonb) is 'Apêndice A [v4.2]: cria família, pessoa e oportunidade quando faltam (deduplica pelo telefone), grava nome, para quem, DPP ou semanas (converte em DPP pela data de hoje), cidade e bairro (texto sempre em cidade_informada; cidade_id ou municipio_codigo_ibge conforme a cobertura), historico_sensivel só como verdadeiro ou falso, primeiro bebê, gemelar, rede de apoio, principal preocupação (só o tema), parceiro, plano de interesse, pagamento preferido, origem; quer_contratar, sem_interesse e, [0075, D-23], fechou_com_outro e nutricao viram marcos (sem_interesse e nutricao levam a nutricao; só fechou_com_outro leva a perdido); regra 12 do 6.10; move o pipeline 1 pela máquina de estado ([0075] reabre também quem está em nutricao e volta a informar DPP ou cidade); recalcula o score. Devolve campos gravados, ignorados e avisos.';


-- O motor da cadência (corpo da 0028). Duas diferenças: não agenda retorno para a
-- família com a marca retornos_parados_em que continua em nutricao ou perdido, e leva para nutrição quem recebeu a
-- cadência inteira sem responder (parametro.agente_nutricao_apos_cadencia).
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

  for v_etapa in 1 .. pg_catalog.cardinality(v_cad) loop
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
      and c.ultima_entrada_em <= pg_catalog.clock_timestamp() - pg_catalog.make_interval(secs => (v_cad[v_etapa] * 86400)::double precision)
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
                    then pg_catalog.cardinality(v_cad)
                    else least(2, pg_catalog.cardinality(v_cad)) end
    loop
      perform privado.agente_transicionar(v_op, 'nutricao', 'motor: cadência sem resposta');
    end loop;
  end if;
  return v_n;
end;
$$;
comment on function privado.agendar_followup_d1() is 'Agenda a cadência da Isadora antes da reunião (PRD 10.1, D-21): uma execução por etapa (1 em followup_d1; 2 e 3 em followup_d3_d14) para a conversa de lead sem resposta há os dias de agente_cadencia_dias, sem transferência aberta, sem reunião agendada ou realizada, fora de humano_comercial, só a etapa seguinte à última enviada neste silêncio e no máximo 2 etapas para quem nunca respondeu à abertura. [0075, D-23] Nunca agenda para a família com qualificacao.retornos_parados_em (disse sem_interesse ou fechou_com_outro) enquanto o P1 estiver em nutricao ou perdido e, com parametro.agente_nutricao_apos_cadencia ligado, leva o P1 de novo, em_conversa_ia ou qualificado para nutricao quando a cadência inteira saiu neste silêncio sem resposta. Nunca executa: agente.followups_devidos consome. O nome ficou por compatibilidade. Resposta nova da família cancela o agendamento velho. Sem grant.';


-- =============================================================================
-- 5. Grants: execute nunca fica com public; o n8n recebe só a função nova
-- =============================================================================
revoke execute on function privado.agenda_antecedencia_dias()                          from public, anon, authenticated, service_role;
revoke execute on function privado.agenda_hora_minima()                                from public, anon, authenticated, service_role;
revoke execute on function privado.agenda_inicio_permitido(timestamptz, timestamptz)   from public, anon, authenticated, service_role;
revoke execute on function privado.agendar_followup_d1()                               from public, anon, authenticated, service_role;
revoke execute on function agente.aviso_coordenacao_reuniao(uuid)                      from public, anon, authenticated, service_role;
grant  execute on function agente.aviso_coordenacao_reuniao(uuid)                      to n8n_agente;
