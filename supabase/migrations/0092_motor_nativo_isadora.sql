-- =============================================================================
-- 0092_motor_nativo_isadora.sql
--
-- R7 (frente núcleo) · PRD v4.9: D-31 a D-34 e 11.15 (motor nativo da Isadora)
--
-- A Isadora passa a poder rodar dentro do app (webhook da UAZAPI numa rota do
-- Next, Claude pela API da Anthropic). O banco continua sendo o mesmo: o
-- servidor do app conecta com o papel n8n_agente e chama só funções do schema
-- agente. Esta migration NÃO foi aplicada em ambiente nenhum: escrita e testada
-- no banco local (supabase/sem-docker), e parada para revisão humana do SQL
-- (CLAUDE.md).
--
-- O que ela faz:
--   1. Parâmetros do motor (todos restritos pelo prefixo agente_): agente_motor
--      (padrão 'n8n': só um motor é dono do webhook), validade da trava de
--      execução, varredura, ritmo do envio, limites do modelo e os textos
--      internos que o n8n guardava no config (resumo "IA fora do ar", linha da
--      mídia, aviso ao grupo de reserva). agente_cadencia_dias passa a
--      [1,3,7,14] (D-34).
--   2. privado.agente_cadencia aceita até quatro valores (antes, três: um
--      array de quatro caía na reserva agente_followup_horas e a cadência
--      virava um retorno só).
--   3. Duas tabelas internas do schema agente, com RLS ligada e sem nenhum
--      grant (só as funções abaixo, security definer, chegam nelas):
--        agente.execucao_conversa  trava por conversa, com prazo de expiração;
--        agente.entrada_processada marca por mensagem de entrada: processada,
--                                  ou áudio cuja transcrição falhou (o áudio só
--                                  entra no lote depois de transcrito ou
--                                  falhado, como entrava no buffer do Redis).
--      mensagem continua append-only: nenhuma marca de processamento nela.
--   4. Seis funções do schema agente, só para n8n_agente:
--        config_motor, reivindicar_execucao, liberar_execucao,
--        conversas_sem_resposta, base_conhecimento_completa,
--        marcar_alerta_pendente.
--   5. [revisão de segurança] Teto de execuções por conversa
--      (agente_teto_execucoes, conferido em reivindicar_execucao) e alerta de
--      saúde pendente (execucao_conversa.alerta_pendente): o alerta cujo aviso
--      à equipe não saiu volta na varredura mesmo com o texto de alerta já
--      enviado à família, e a nova tentativa não reenvia esse texto.
--
-- Regra que as funções novas seguem, como as da 0013: security definer, search_path
-- vazio, nomes qualificados, primeira linha privado.agente_contexto(), devolvem
-- jsonb com "ok" e, em erro, "erro" (nunca exceção para o servidor).
-- =============================================================================


-- =============================================================================
-- 1. Parâmetros
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('agente_motor', '"n8n"',
   '[R7, D-31] Quem é dono do webhook da UAZAPI: "n8n" (motor legado, padrão) ou "nativo" (a Isadora dentro do app, /api/webhooks/uazapi). Só um motor responde; o webhook do app só age com "nativo" e o fluxo 3 do n8n deve ser desligado ao virar para "nativo".'),
  ('agente_execucao_expira_segundos', '420',
   '[R7, 11.15] Validade da trava de execução por conversa (agente.reivindicar_execucao). Precisa ser maior que o tempo máximo da rota do app (maxDuration), para uma execução viva nunca perder a trava para outra.'),
  ('agente_teto_execucoes', '{"por_hora": 20, "por_dia": 60}',
   '[R7, revisão de segurança] Teto de custo: quantas execuções da Isadora uma mesma conversa pode ter por hora e por dia (cada execução é uma leva de mensagens da família depois do agrupamento). Acima do teto nenhum modelo é chamado: só o filtro de termos de alerta roda (alerta de saúde e de perda seguem com o texto fixo e o aviso à equipe), a equipe recebe uma única transferência (resumo em agente_textos_motor.resumo_teto_execucoes) e a Isadora cala até a janela passar. Zero ou ausente: sem teto. [confirmar: Leonardo]'),
  ('agente_varredura',
   '{"minutos_sem_resposta": 5, "janela_horas": 24, "tentativas_max": 3, "lote": 20}',
   '[R7, 11.15] Varredura das entradas sem processamento: minutos_sem_resposta, tempo mínimo desde a última mensagem de entrada pronta e ainda não processada; janela_horas, quão antiga a entrada pode ser para ser retomada; tentativas_max, quantas vezes a mesma mensagem é tentada; lote, conversas por rodada.'),
  ('agente_envio',
   '{"max_blocos": 4, "tamanho_alvo": 220, "digitacao_min_ms": 1500, "digitacao_max_ms": 4500, "pausa_min_ms": 800, "pausa_max_ms": 2200}',
   '[R7, D-33] Ritmo humanizado da resposta: no máximo max_blocos mensagens por vez (uma ideia por mensagem), de cerca de tamanho_alvo caracteres; "digitando" entre digitacao_min_ms e digitacao_max_ms, proporcional ao tamanho do bloco; pausa entre blocos entre pausa_min_ms e pausa_max_ms. [confirmar: Leonardo]'),
  ('agente_modelo',
   '{"max_iteracoes": 10, "max_tokens": 4096, "max_tokens_classificador": 2048, "historico_mensagens": 30, "historico_classificador": 12, "esforco": "medium", "esforco_classificador": "low"}',
   '[R7, 11.15] Limites do modelo de conversa: max_iteracoes de ferramentas por resposta, max_tokens da saída da conversa, max_tokens_classificador da saída dos classificadores (com raciocínio ligado o JSON divide o espaço com ele), mensagens de histórico, mensagens que o classificador lê, esforço (output_config.effort) da conversa e dos classificadores.'),
  ('agente_textos_motor',
   '{"resumo_ia_fora_do_ar": "IA fora do ar, responder a família", "linha_midia": "[a família enviou {midia} com a legenda: {legenda}; a equipe já foi avisada]", "nomes_midia": {"imagem": "uma foto", "video": "um vídeo", "documento": "um documento", "padrao": "um arquivo"}, "prefixo_equipe": "[Mensagem enviada pela equipe humana da Kraamzorg] ", "grupo_reserva_jid": "", "grupo_reserva_texto": "[NÃO REGISTRADO NO SISTEMA] Possível alerta de saúde · {telefone} · \"{texto_familia}\"", "contexto_titulo": "Contexto desta conversa agora (informação do sistema, não é fala da família):", "contexto_remissao": "({variavel}, no bloco \"Contexto desta conversa\")", "historico_anterior_titulo": "Mensagens da Kraamzorg que vêm antes do histórico abaixo (a família está respondendo a elas):", "instrucao_apos_saude": "A coordenação já foi acionada. Não faça mais nada nesta conversa e responda apenas [SILENCIO].", "resumo_teto_execucoes": "Volume de mensagens fora do comum nesta conversa. A Isadora parou de responder por enquanto. Ler a conversa e assumir o atendimento"}',
   '[R7] Textos internos do motor nativo (nunca vão à família, exceto onde a mensagem_modelo manda): resumo da transferência quando o modelo cai, linha da mídia com legenda que vai ao modelo ({midia}, {legenda}), o prefixo que marca no histórico do modelo a fala da equipe humana (prefixo_equipe), o aviso ao grupo de reserva quando o registro da transferência falha em saúde ou perda ({telefone}, {texto_familia}), e as frases de instrução que o motor acrescenta ao modelo: contexto_titulo (cabeçalho do bloco de contexto), contexto_remissao (no lugar de cada variável do prompt de sistema, que muda a cada mensagem e por isso vai ao bloco de contexto; {variavel}), historico_anterior_titulo (falas da Kraamzorg que antecedem o histórico) e instrucao_apos_saude (resposta de ferramenta depois que a saúde foi acionada), e resumo_teto_execucoes (resumo da transferência única quando a conversa passa de agente_teto_execucoes) [confirmar: Leonardo]. grupo_reserva_jid fica vazio até a Kraamzorg informar o grupo: enquanto estiver vazio, um alerta de saúde cujo registro falha não tem para onde avisar (o motor registra log de erro e repete pela varredura); preencher antes de virar agente_motor para nativo. Mudança passa pela mesma aprovação dos prompts.')
on conflict (chave) do nothing;

-- D-34: a cadência de quatro valores ([1,3,7,14]) fica pronta (seção 2), mas o
-- valor continua [1,3,14] até o Leonardo aprovar os textos do D+7
-- (cadencia_a_d7 e cadencia_a_d7_sem_dpp, migration 0094): etapa sem texto
-- aprovado cancela a cadência daquele silêncio. Trocar depois, à mão:
--   update public.parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';


-- =============================================================================
-- 2. A cadência aceita até quatro valores
-- =============================================================================

create or replace function privado.agente_cadencia() returns numeric[]
  language plpgsql
  stable
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cad  jsonb := privado.agente_parametro('agente_cadencia_dias');
  v_dias numeric[];
  v_horas numeric;
begin
  if pg_catalog.jsonb_typeof(v_cad) = 'array'
     and pg_catalog.jsonb_array_length(v_cad) between 1 and 4
     and not exists (select 1 from pg_catalog.jsonb_array_elements(v_cad) e where pg_catalog.jsonb_typeof(e) <> 'number') then
    select pg_catalog.array_agg((e #>> '{}')::numeric order by i) into v_dias
    from pg_catalog.jsonb_array_elements(v_cad) with ordinality as x(e, i);
  else
    v_horas := privado.agente_parametro_numero('agente_followup_horas');
    if v_horas > 0 then
      v_dias := array[v_horas / 24.0];
    end if;
  end if;
  if v_dias is null then
    return '{}'::numeric[];
  end if;
  if v_dias[1] < 1 then
    v_dias[1] := 1;
  end if;
  return v_dias;
end;
$$;
comment on function privado.agente_cadencia() is '[v4.9] Dias sem resposta da família até cada retorno da Isadora antes da reunião (parametro.agente_cadencia_dias, 1 a 4 valores; reserva: agente_followup_horas como único retorno). O primeiro nunca é menor que 1 dia. Vazio se nenhum dos dois existe. Sem grant.';


-- =============================================================================
-- 3. Tabelas internas (RLS ligada, nenhum grant)
-- =============================================================================

create table agente.execucao_conversa (
  conversa_id uuid primary key references public.conversa (id) on delete cascade,
  mensagem_id uuid,                         -- mensagem da execução que segura a trava
  lote uuid[] not null default '{}',        -- mensagens de entrada que a execução assumiu
  iniciada_em timestamptz,
  expira_em timestamptz,                    -- nulo = livre
  tentativa_mensagem_id uuid,               -- última mensagem tentada
  tentativas integer not null default 0,    -- tentativas desta mensagem sem sucesso
  alerta_pendente boolean not null default false,  -- alerta de saúde ou perda ainda sem aviso confirmado à equipe
  execucoes timestamptz[] not null default '{}',   -- início das execuções das últimas 24 horas (teto de custo)
  teto_avisado_em timestamptz,              -- a equipe já recebeu a transferência do teto nesta janela
  atualizada_em timestamptz not null default pg_catalog.now()
);
comment on table agente.execucao_conversa is '[R7, 11.15] Trava de execução da Isadora por conversa (uma execução por vez), com prazo de expiração em parametro.agente_execucao_expira_segundos. Só as funções do schema agente chegam aqui. Exceção às colunas padrão (PRD 5.2): tabela de controle do agente.';
comment on column agente.execucao_conversa.alerta_pendente is 'Ligada por agente.marcar_alerta_pendente antes do aviso de um alerta de saúde ou perda; desligada só quando a execução termina bem (liberar_execucao com ok). Enquanto ligada, a varredura retoma a conversa mesmo com saída depois da entrada (o texto de alerta à família).';
comment on column agente.execucao_conversa.execucoes is 'Início de cada execução reivindicada nas últimas 24 horas, para parametro.agente_teto_execucoes. No pior caso (uma execução a cada agrupamento, o dia todo) são poucos milhares de valores.';
comment on column agente.execucao_conversa.teto_avisado_em is 'Quando a transferência única do teto foi pedida ao servidor; volta a nulo quando a conversa sai do teto ou a execução falha.';
comment on column agente.execucao_conversa.tentativas is 'Vezes seguidas em que a mesma mensagem foi reivindicada sem terminar bem; a varredura para em parametro.agente_varredura.tentativas_max.';
alter table agente.execucao_conversa enable row level security;
revoke all on agente.execucao_conversa from public, anon, authenticated, service_role, n8n_agente;

create table agente.entrada_processada (
  mensagem_id uuid primary key references public.mensagem (id) on delete cascade,
  conversa_id uuid not null references public.conversa (id) on delete cascade,
  estado text not null check (estado in ('processada', 'audio_falhou')),
  atualizada_em timestamptz not null default pg_catalog.now()
);
comment on table agente.entrada_processada is '[R7, 11.15] Marca por mensagem de entrada: processada (a Isadora olhou e decidiu, mesmo que a decisão tenha sido calar ou transferir) ou audio_falhou (a transcrição falhou: o áudio entra no lote como áudio não transcrito). mensagem continua append-only. Exceção às colunas padrão (PRD 5.2): tabela de controle do agente.';
create index on agente.entrada_processada (conversa_id);
alter table agente.entrada_processada enable row level security;
revoke all on agente.entrada_processada from public, anon, authenticated, service_role, n8n_agente;

-- Tudo o que já existe é do motor legado (o n8n respondeu ou a equipe tratou): nasce
-- marcado como processado, para a primeira reivindicação de uma conversa antiga não
-- trazer o histórico inteiro ao modelo. Idempotente. Mensagens que chegam entre esta
-- migration e a virada de agente_motor para 'nativo' ficam cobertas pela janela da
-- varredura; o passo de virada em docs/sessoes/r7-nucleo.md repete este insert.
insert into agente.entrada_processada (mensagem_id, conversa_id, estado)
select m.id, m.conversa_id, 'processada'
from public.mensagem m
where m.direcao = 'entrada'
on conflict (mensagem_id) do nothing;


-- =============================================================================
-- 4. Funções
-- =============================================================================

-- --- 4.1 Entradas prontas e ainda não processadas ---------------------------------
-- Pronta = texto, mídia e áudio já transcrito (ou cuja transcrição falhou).
-- Figurinha, reação e o que não tem texto nem é mídia nunca entram (o fluxo 3 já
-- os ignorava depois de registrar; `outro` só conta com texto, como em rotaDoTipo).
-- Ordem: a da conversa.
create function privado.agente_entradas_prontas(conversa_id uuid)
  returns table (id uuid, wa_message_id text, tipo text, texto text, transcricao text, audio_falhou boolean, enviada_em timestamptz)
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select m.id,
         m.wa_message_id,
         m.tipo,
         coalesce(nullif(pg_catalog.btrim(m.conteudo), ''), nullif(pg_catalog.btrim(m.transcricao), ''), '') as texto,
         nullif(pg_catalog.btrim(m.transcricao), '') as transcricao,
         (m.tipo = 'audio' and nullif(pg_catalog.btrim(m.transcricao), '') is null) as audio_falhou,
         m.enviada_em
  from public.mensagem m
  where m.conversa_id = agente_entradas_prontas.conversa_id
    and m.direcao = 'entrada'
    -- só o que está dentro da janela da varredura: o que é mais antigo não volta ao lote
    -- (a conversa que já existia antes do motor nativo não despeja o histórico no modelo)
    and m.enviada_em >= pg_catalog.clock_timestamp()
        - pg_catalog.make_interval(hours => coalesce((privado.agente_parametro('agente_varredura') ->> 'janela_horas')::numeric, 24)::integer)
    -- a mesma rota do n8n (rotaDoTipo): texto, mídia e áudio, e `outro` só com texto;
    -- figurinha e reação nunca entram, mesmo que o payload traga um emoji em `conteudo`
    and (m.tipo in ('texto', 'imagem', 'video', 'documento', 'audio')
         or (m.tipo = 'outro' and nullif(pg_catalog.btrim(m.conteudo), '') is not null))
    and not exists (select 1 from agente.entrada_processada p where p.mensagem_id = m.id and p.estado = 'processada')
    and (m.tipo <> 'audio'
         or nullif(pg_catalog.btrim(m.transcricao), '') is not null
         or exists (select 1 from agente.entrada_processada p where p.mensagem_id = m.id and p.estado = 'audio_falhou'))
  order by m.enviada_em, m.criado_em, m.id
$$;
comment on function privado.agente_entradas_prontas(uuid) is '[R7] Mensagens de entrada prontas e ainda não processadas da conversa, dentro de parametro.agente_varredura.janela_horas, em ordem: texto e mídia na hora; áudio depois de transcrito ou de marcado audio_falhou. Sem grant.';
-- security definer que lê public.mensagem: ninguém executa direto, só as funções do schema agente.
revoke execute on function privado.agente_entradas_prontas(uuid) from public, anon, authenticated, service_role;

-- --- 4.2 agente.config_motor ------------------------------------------------------
create function agente.config_motor() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_motor text := privado.agente_parametro('agente_motor') #>> '{}';
begin
  perform privado.agente_contexto();
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'motor', case when v_motor = 'nativo' then 'nativo' else 'n8n' end,
    'agrupamento_segundos', privado.agente_parametro_numero('agente_debounce_segundos'),
    'execucao_expira_segundos', privado.agente_parametro_numero('agente_execucao_expira_segundos'),
    'varredura', coalesce(privado.agente_parametro('agente_varredura'), '{}'::jsonb),
    'envio', coalesce(privado.agente_parametro('agente_envio'), '{}'::jsonb),
    'modelo', coalesce(privado.agente_parametro('agente_modelo'), '{}'::jsonb),
    'textos', coalesce(privado.agente_parametro('agente_textos_motor'), '{}'::jsonb));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.config_motor() is '[R7, 11.15] O que o motor nativo lê de parametro (o papel n8n_agente não lê a tabela): agente_motor (qualquer valor que não seja "nativo" vale "n8n"), agrupamento, validade da trava, varredura, ritmo do envio, limites do modelo e textos internos. Devolve {ok, motor, agrupamento_segundos, execucao_expira_segundos, varredura, envio, modelo, textos}.';
grant execute on function agente.config_motor() to n8n_agente;

-- --- 4.3 agente.reivindicar_execucao -----------------------------------------------
-- Chamada depois do agrupamento (espera de agente_debounce_segundos). Só a
-- execução da última entrada pronta segue; as outras terminam sem responder.
-- audio_falhou: a transcrição deste áudio falhou; a marca é gravada mesmo se a
-- chamada perder a reivindicação (senão uma mensagem de texto logo depois
-- esperaria para sempre um áudio que nunca será transcrito).
create function agente.reivindicar_execucao(conversa_id uuid, mensagem_id uuid, audio_falhou boolean default false) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_msg      public.mensagem;
  v_exec     agente.execucao_conversa;
  v_expira   numeric := coalesce(privado.agente_parametro_numero('agente_execucao_expira_segundos'), 420);
  v_ultima   uuid;
  v_lote     jsonb;
  v_ids      uuid[];
  v_estado   jsonb;
  v_c        public.conversa;
  v_tentat   integer;
  v_agora    timestamptz := pg_catalog.clock_timestamp();
  v_teto     jsonb := coalesce(privado.agente_parametro('agente_teto_execucoes'), '{}'::jsonb);
  v_por_hora numeric := case when pg_catalog.jsonb_typeof(v_teto -> 'por_hora') = 'number' then (v_teto ->> 'por_hora')::numeric end;
  v_por_dia  numeric := case when pg_catalog.jsonb_typeof(v_teto -> 'por_dia') = 'number' then (v_teto ->> 'por_dia')::numeric end;
  v_execs    timestamptz[];
  v_acima    boolean;
  v_avisar   boolean;
  v_texto_alerta_saiu boolean;
begin
  perform privado.agente_contexto();

  select m.* into v_msg from public.mensagem m
   where m.id = reivindicar_execucao.mensagem_id and m.conversa_id = reivindicar_execucao.conversa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'mensagem_nao_encontrada');
  end if;
  if v_msg.direcao <> 'entrada' then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'mensagem_nao_e_entrada');
  end if;

  if reivindicar_execucao.audio_falhou and v_msg.tipo = 'audio' and nullif(pg_catalog.btrim(v_msg.transcricao), '') is null then
    insert into agente.entrada_processada (mensagem_id, conversa_id, estado)
    values (v_msg.id, v_msg.conversa_id, 'audio_falhou')
    on conflict (mensagem_id) do nothing;
  end if;

  insert into agente.execucao_conversa (conversa_id) values (reivindicar_execucao.conversa_id)
  on conflict (conversa_id) do nothing;
  select e.* into v_exec from agente.execucao_conversa e where e.conversa_id = reivindicar_execucao.conversa_id for update;

  -- a última entrada pronta e não processada da conversa
  select p.id into v_ultima
  from privado.agente_entradas_prontas(reivindicar_execucao.conversa_id) p
  order by p.enviada_em desc, p.id desc
  limit 1;

  if exists (select 1 from agente.entrada_processada p where p.mensagem_id = v_msg.id and p.estado = 'processada') then
    return pg_catalog.jsonb_build_object('ok', true, 'reivindicada', false, 'motivo', 'ja_processada');
  end if;
  if not exists (select 1 from privado.agente_entradas_prontas(reivindicar_execucao.conversa_id) p where p.id = v_msg.id) then
    -- áudio ainda sem transcrição (ou mensagem sem texto): ainda não é entrada pronta
    return pg_catalog.jsonb_build_object('ok', true, 'reivindicada', false, 'motivo', 'nao_pronta');
  end if;
  if v_ultima <> v_msg.id then
    return pg_catalog.jsonb_build_object('ok', true, 'reivindicada', false, 'motivo', 'nao_ultima');
  end if;

  -- outra execução viva na mesma conversa: ela confere de novo quando terminar
  if v_exec.expira_em is not null and v_exec.expira_em > pg_catalog.clock_timestamp() then
    return pg_catalog.jsonb_build_object('ok', true, 'reivindicada', false, 'motivo', 'em_execucao');
  end if;

  select pg_catalog.array_agg(p.id order by p.enviada_em, p.id),
         pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', p.id, 'wa_message_id', p.wa_message_id, 'tipo', p.tipo, 'texto', p.texto,
           'transcricao', p.transcricao, 'audio_nao_transcrito', p.audio_falhou,
           'carimbo', pg_catalog.floor(pg_catalog.date_part('epoch', p.enviada_em))::bigint) order by p.enviada_em, p.id)
    into v_ids, v_lote
  from privado.agente_entradas_prontas(reivindicar_execucao.conversa_id) p;

  v_tentat := case when v_exec.tentativa_mensagem_id = v_msg.id then v_exec.tentativas + 1 else 1 end;

  -- Teto de custo (parametro.agente_teto_execucoes): esta execução conta. Acima do teto a
  -- execução segue reivindicada (o filtro de termos de alerta precisa rodar), com
  -- acima_do_teto verdadeiro; avisar_teto só vem verdadeiro na primeira vez da janela.
  select coalesce(pg_catalog.array_agg(t order by t), '{}'::timestamptz[]) || v_agora into v_execs
  from pg_catalog.unnest(v_exec.execucoes) as t
  where t > v_agora - interval '24 hours';
  v_acima := (v_por_hora > 0 and (select pg_catalog.count(*) from pg_catalog.unnest(v_execs) as t
                                  where t > v_agora - interval '1 hour') > v_por_hora)
          or (v_por_dia > 0 and pg_catalog.cardinality(v_execs) > v_por_dia);
  v_acima := coalesce(v_acima, false);
  v_avisar := v_acima and v_exec.teto_avisado_em is null;

  -- O texto de alerta já foi à família numa tentativa anterior deste alerta? (marca de
  -- alerta pendente e mensagem do sistema registrada depois da primeira entrada do lote)
  v_texto_alerta_saiu := v_exec.alerta_pendente and exists (
    select 1 from public.mensagem s
    where s.conversa_id = reivindicar_execucao.conversa_id
      and s.direcao = 'saida' and s.enviado_por = 'sistema'
      and s.enviada_em >= (select pg_catalog.min(p.enviada_em)
                           from privado.agente_entradas_prontas(reivindicar_execucao.conversa_id) p));

  update agente.execucao_conversa e
     set mensagem_id = v_msg.id,
         lote = v_ids,
         iniciada_em = v_agora,
         expira_em = v_agora + pg_catalog.make_interval(secs => v_expira::double precision),
         tentativa_mensagem_id = v_msg.id,
         tentativas = v_tentat,
         execucoes = v_execs,
         teto_avisado_em = case when v_acima then coalesce(e.teto_avisado_em, v_agora) end,
         atualizada_em = v_agora
   where e.conversa_id = reivindicar_execucao.conversa_id;

  v_estado := privado.agente_estado_conversa(reivindicar_execucao.conversa_id);
  select c.* into v_c from public.conversa c where c.id = reivindicar_execucao.conversa_id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'reivindicada', true,
    'tentativa', v_tentat,
    'acima_do_teto', v_acima,
    'avisar_teto', v_avisar,
    'alerta_pendente', v_exec.alerta_pendente,
    'texto_alerta_saiu', v_texto_alerta_saiu,
    'mensagens', coalesce(v_lote, '[]'::jsonb),
    'conversa', pg_catalog.jsonb_build_object(
      'wa_jid', v_c.wa_jid,
      'lid', v_c.wa_lid,
      'telefone', v_c.telefone_e164,
      'nome_whatsapp', v_c.nome_whatsapp,
      'nome_contato_salvo', v_c.nome_contato_salvo,
      'classificacao', v_estado ->> 'classificacao',
      'numero_equipe', coalesce((v_estado ->> 'numero_equipe')::boolean, false),
      'numero_plantao', coalesce((v_estado ->> 'numero_plantao')::boolean, false)),
    'agrupamento_segundos', privado.agente_parametro_numero('agente_debounce_segundos'));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.reivindicar_execucao(uuid, uuid, boolean) is '[R7, 11.15] Depois do agrupamento: só a execução da última entrada pronta e não processada segue e segura a trava da conversa (prazo em parametro.agente_execucao_expira_segundos). Devolve {ok, reivindicada, motivo (nao_ultima, nao_pronta, ja_processada ou em_execucao), mensagens (o lote, em ordem: id, wa_message_id, tipo, texto, transcricao, audio_nao_transcrito, carimbo), conversa (wa_jid, lid, telefone, nomes, classificacao, numero_equipe, numero_plantao), agrupamento_segundos, acima_do_teto, avisar_teto, alerta_pendente, texto_alerta_saiu}. alerta_pendente: uma execução anterior decidiu por alerta de saúde ou perda e o aviso à equipe não foi confirmado (o servidor refaz o aviso antes de qualquer outra coisa). acima_do_teto: a conversa passou de parametro.agente_teto_execucoes (por hora ou por dia), o servidor não chama modelo nenhum e só roda o filtro de termos de alerta; avisar_teto vem verdadeiro uma vez por janela (a transferência única). texto_alerta_saiu: há alerta pendente e o texto de alerta já foi registrado depois da primeira entrada do lote (a nova tentativa não reenvia). audio_falhou grava a marca do áudio mesmo sem reivindicar. Chave: conversa_id.';
grant execute on function agente.reivindicar_execucao(uuid, uuid, boolean) to n8n_agente;

-- --- 4.4 agente.liberar_execucao ---------------------------------------------------
-- ok verdadeiro marca o lote como processado (a Isadora olhou e decidiu, mesmo que a
-- decisão tenha sido calar ou transferir); falso solta a trava sem marcar, e a
-- varredura tenta de novo. pendente: chegou entrada pronta durante a execução.
create function agente.liberar_execucao(conversa_id uuid, mensagem_id uuid, ok boolean) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_exec    agente.execucao_conversa;
  v_proxima uuid;
begin
  perform privado.agente_contexto();

  select e.* into v_exec from agente.execucao_conversa e where e.conversa_id = liberar_execucao.conversa_id for update;
  if not found or v_exec.mensagem_id is distinct from liberar_execucao.mensagem_id then
    -- a trava já expirou e foi tomada por outra execução (ou nunca existiu): não mexe
    return pg_catalog.jsonb_build_object('ok', true, 'liberada', false, 'pendente', false);
  end if;

  if liberar_execucao.ok then
    insert into agente.entrada_processada (mensagem_id, conversa_id, estado)
    select u, liberar_execucao.conversa_id, 'processada' from pg_catalog.unnest(v_exec.lote) as u
    on conflict (mensagem_id) do update set estado = 'processada', atualizada_em = pg_catalog.clock_timestamp();
  end if;

  update agente.execucao_conversa e
     set mensagem_id = null, lote = '{}', expira_em = null, iniciada_em = null,
         tentativas = case when liberar_execucao.ok then 0 else e.tentativas end,
         -- terminou bem: o alerta (se havia) foi avisado; falhou: a marca fica para a varredura
         alerta_pendente = case when liberar_execucao.ok then false else e.alerta_pendente end,
         -- falhou: a transferência do teto pode não ter saído; a próxima execução pede de novo
         teto_avisado_em = case when liberar_execucao.ok then e.teto_avisado_em end,
         atualizada_em = pg_catalog.clock_timestamp()
   where e.conversa_id = liberar_execucao.conversa_id;

  if liberar_execucao.ok then
    select p.id into v_proxima
    from privado.agente_entradas_prontas(liberar_execucao.conversa_id) p
    order by p.enviada_em desc, p.id desc
    limit 1;
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'liberada', true,
    'pendente', v_proxima is not null, 'mensagem_id', v_proxima);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.liberar_execucao(uuid, uuid, boolean) is '[R7, 11.15] Solta a trava da conversa. ok verdadeiro marca o lote como processado; falso solta sem marcar (a varredura tenta de novo, até parametro.agente_varredura.tentativas_max). Devolve {ok, liberada, pendente, mensagem_id}: pendente quando chegou entrada pronta durante a execução (o servidor roda de novo com mensagem_id). ok verdadeiro também desliga o alerta pendente; falso mantém (a varredura retoma) e zera o aviso do teto. Se a trava já expirou e é de outra execução, não mexe em nada.';
grant execute on function agente.liberar_execucao(uuid, uuid, boolean) to n8n_agente;

-- --- 4.5 agente.conversas_sem_resposta -------------------------------------------
-- Para a varredura periódica: conversa cuja última entrada pronta e não processada
-- tem mais de N minutos, sem saída depois dela, sem trava viva e com tentativas
-- sobrando. Áudio sem transcrição há mais de N minutos conta como pronto, com
-- audio_falhou verdadeiro (o servidor tenta transcrever de novo e grava a marca).
create function agente.conversas_sem_resposta() returns jsonb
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
           'wa_message_id', k.wa_message_id, 'audio_falhou', k.audio_falhou) order by k.enviada_em), '[]'::jsonb)
    into v_itens
  from (
    select c.*
    from candidatas c
    where (not exists (select 1 from public.mensagem s
                       where s.conversa_id = c.conversa_id and s.direcao = 'saida' and s.enviada_em > c.enviada_em)
           -- alerta de saúde sem aviso confirmado: a saída depois da entrada é o texto de
           -- alerta à família, e a equipe ainda precisa ser avisada
           or exists (select 1 from agente.execucao_conversa e
                      where e.conversa_id = c.conversa_id and e.alerta_pendente))
      and not exists (select 1 from agente.execucao_conversa e
                      where e.conversa_id = c.conversa_id and e.expira_em is not null and e.expira_em > pg_catalog.clock_timestamp())
      and not exists (select 1 from agente.execucao_conversa e
                      where e.conversa_id = c.conversa_id and e.tentativa_mensagem_id = c.mensagem_id and e.tentativas >= v_tentat)
    order by c.enviada_em
    limit v_lote
  ) k;

  return pg_catalog.jsonb_build_object('ok', true, 'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.conversas_sem_resposta() is '[R7, 11.15] Para a varredura: conversas cuja última entrada (texto, mídia ou áudio) tem mais de parametro.agente_varredura.minutos_sem_resposta, dentro de janela_horas, sem saída depois dela (salvo alerta pendente em execucao_conversa: o alerta cujo aviso à equipe não saiu volta mesmo com o texto de alerta já enviado), sem trava viva e com tentativas sobrando. Devolve {ok, itens: [{conversa_id, mensagem_id, tipo, wa_message_id, audio_falhou}]}. Nunca devolve texto de mensagem.';
grant execute on function agente.conversas_sem_resposta() to n8n_agente;

-- --- 4.6 agente.base_conhecimento_completa ----------------------------------------
-- A base aprovada inteira (sem embedding) para o prompt, em ordem estável (faz
-- parte do prefixo que o cache de prompt reconhece): a mesma base que o fluxo 1
-- indexava (itens aprovados, um documento por plano vigente sem valor e um por
-- praça ativa).
create function agente.base_conhecimento_completa() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_itens jsonb;
begin
  perform privado.agente_contexto();

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'tipo', b.tipo, 'titulo', b.titulo, 'texto', b.texto, 'pagina_pdf', b.pagina_pdf)
           order by b.tipo, b.titulo, b.texto), '[]'::jsonb)
    into v_itens
  from agente.base_para_indexar() b;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'versao', pg_catalog.md5(v_itens::text),
    'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.base_conhecimento_completa() is '[R7, D-31] A base de conhecimento aprovada inteira, sem embedding, para o prompt do motor nativo: os mesmos documentos do fluxo de ingestão (itens aprovados, um por plano vigente sem valor, um por praça ativa), em ordem estável. Devolve {ok, versao, itens: [{tipo, titulo, texto, pagina_pdf}]}; versao é o md5 do conteúdo (muda só quando a base muda).';
grant execute on function agente.base_conhecimento_completa() to n8n_agente;


-- --- 4.7 agente.marcar_alerta_pendente ---------------------------------------------
-- [revisão de segurança] Chamada pelo servidor assim que o filtro de saúde (ou a
-- ferramenta acionar_equipe_saude) decide por alerta, ANTES do texto à família e do
-- registro da transferência. Se o aviso à equipe não sair (registro falhou e grupo de
-- reserva sem resposta), a execução termina com ok falso, a marca fica e a varredura
-- retoma a conversa mesmo com o texto de alerta já enviado. A marca precisa ser gravada
-- antes: quando o registro falha porque o banco caiu, não há como gravar depois.
create function agente.marcar_alerta_pendente(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_n integer;
begin
  perform privado.agente_contexto();
  update agente.execucao_conversa e
     set alerta_pendente = true, atualizada_em = pg_catalog.clock_timestamp()
   where e.conversa_id = marcar_alerta_pendente.conversa_id;
  get diagnostics v_n = row_count;
  return pg_catalog.jsonb_build_object('ok', v_n > 0);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.marcar_alerta_pendente(uuid) is '[R7, revisão de segurança] Liga execucao_conversa.alerta_pendente da conversa: há um alerta de saúde ou de perda cujo aviso à equipe ainda não foi confirmado. Só liberar_execucao com ok verdadeiro desliga. Devolve {ok}. Chave: conversa_id.';
revoke execute on function agente.marcar_alerta_pendente(uuid) from public, anon, authenticated, service_role;
grant execute on function agente.marcar_alerta_pendente(uuid) to n8n_agente;
