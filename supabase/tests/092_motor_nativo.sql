-- =============================================================================
-- supabase/tests/092_motor_nativo.sql
--
-- R7 (frente núcleo) · PRD v4.9, D-31 a D-34 e 11.15: o que a migration 0092
-- entrega ao motor nativo da Isadora.
--   1. Parâmetros do motor e config_motor (agente_motor nasce "n8n"; só
--      "nativo" liga o motor nativo).
--   2. Cadência de até quatro valores (D-34).
--   3. As duas tabelas internas: RLS ligada e nenhum grant, nem para
--      n8n_agente.
--   4. reivindicar_execucao e liberar_execucao: só a última entrada pronta
--      segue; uma execução por conversa; entrada que chega durante a
--      execução volta como pendente; áudio só entra no lote depois de
--      transcrito ou marcado como falho; a marca de áudio falho vale mesmo
--      sem reivindicar.
--   5. conversas_sem_resposta (varredura) e base_conhecimento_completa.
--   6. O papel n8n_agente chama as seis funções e continua sem ler tabela.
--   7. Revisão de segurança: alerta de saúde pendente (a varredura retoma a
--      conversa mesmo com o texto de alerta já enviado, e a nova tentativa
--      sabe que o texto saiu), teto de execuções por conversa (uma
--      transferência por janela) e privado.agente_entradas_prontas sem
--      execute para nenhum papel do app.
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(99);

create temp table t_msg (chave text primary key, conversa uuid, mensagem uuid) on commit drop;
grant all on t_msg to public;

-- registra uma mensagem de entrada com a hora do relógio (dentro da transação do
-- teste now() não anda, e a ordem das mensagens precisa andar) e guarda os ids
create function pg_temp.entrada(chave text, jid text, texto text, tipo text, wa_id text) returns void
  language plpgsql as $$
declare v_c uuid; v_m uuid;
begin
  select c.id into v_c from public.conversa c where c.wa_jid = jid;
  if v_c is null then
    insert into public.conversa (wa_jid, telefone_e164, classificacao, iniciada_por)
    values (jid, '+55119' || substr(regexp_replace(jid, '\D', '', 'g'), 4, 8), 'lead', 'cliente') returning id into v_c;
  end if;
  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, wa_message_id, enviada_em)
  values (v_c, 'entrada', 'cliente', tipo, texto, wa_id, clock_timestamp()) returning id into v_m;
  insert into t_msg values (chave, v_c, v_m);
end $$;

-- -----------------------------------------------------------------------------
-- 1. Parâmetros e config_motor
-- -----------------------------------------------------------------------------

select is((select valor from parametro where chave = 'agente_motor'), '"n8n"'::jsonb, 'agente_motor nasce "n8n"');
select ok((select bool_and(restrito) from parametro
            where chave in ('agente_motor', 'agente_execucao_expira_segundos', 'agente_varredura', 'agente_envio', 'agente_modelo', 'agente_textos_motor', 'agente_teto_execucoes')),
          'os parâmetros do motor são restritos (prefixo agente_)');
select is(agente.config_motor() ->> 'motor', 'n8n', 'config_motor: motor n8n por padrão');
update parametro set valor = '"nativo"' where chave = 'agente_motor';
select is(agente.config_motor() ->> 'motor', 'nativo', 'config_motor: motor nativo quando o parâmetro é "nativo"');
update parametro set valor = '"qualquer coisa"' where chave = 'agente_motor';
select is(agente.config_motor() ->> 'motor', 'n8n', 'config_motor: valor desconhecido vale n8n');
update parametro set valor = '"nativo"' where chave = 'agente_motor';
select is((agente.config_motor() -> 'envio' ->> 'max_blocos')::int, 6, 'config_motor: no máximo seis mensagens por vez (D-33, 0112)');
select ok(agente.config_motor() -> 'textos' ? 'resumo_ia_fora_do_ar' and agente.config_motor() -> 'textos' ? 'linha_midia'
            and agente.config_motor() -> 'textos' ? 'prefixo_equipe' and agente.config_motor() -> 'textos' ? 'grupo_reserva_jid',
          'config_motor: textos internos do motor vêm do banco');
select is((agente.config_motor() ->> 'agrupamento_segundos')::int, 20, 'config_motor: agrupamento vem de agente_debounce_segundos');

-- -----------------------------------------------------------------------------
-- 2. Cadência (D-34)
-- -----------------------------------------------------------------------------

select is((select valor from parametro where chave = 'agente_cadencia_dias'), '[1,3,14]'::jsonb, 'agente_cadencia_dias segue [1,3,14] até o texto do D+7 ser aprovado');
update parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';
select is(privado.agente_cadencia(), array[1, 3, 7, 14]::numeric[], 'privado.agente_cadencia aceita quatro valores');
update parametro set valor = '[1,3,14]' where chave = 'agente_cadencia_dias';
update parametro set valor = '[1,3,7,14,30]' where chave = 'agente_cadencia_dias';
select is(privado.agente_cadencia(), array[1, 3, 7, 14]::numeric[], 'cinco valores: a 0094 corta em quatro retornos (agente_cadencia_max_toques)');
update parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';

-- -----------------------------------------------------------------------------
-- 3. Tabelas internas
-- -----------------------------------------------------------------------------

select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'agente' and c.relname in ('execucao_conversa', 'entrada_processada')),
          'execucao_conversa e entrada_processada têm RLS ligada');
select ok(not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                       where n.nspname = 'agente' and c.relname in ('execucao_conversa', 'entrada_processada')
                         and (has_table_privilege('n8n_agente', c.oid, 'select, insert, update, delete')
                              or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')
                              or has_table_privilege('anon', c.oid, 'select, insert, update, delete')
                              or has_table_privilege('service_role', c.oid, 'select, insert, update, delete'))),
          'nenhum papel (nem n8n_agente) tem privilégio nas duas tabelas');

-- -----------------------------------------------------------------------------
-- 4. reivindicar_execucao e liberar_execucao
-- -----------------------------------------------------------------------------

select pg_temp.entrada('a_m1', '5511900009201@s.whatsapp.net', 'Oi, tudo bem?', 'texto', 'R7-092-A1');
select pg_temp.entrada('a_m2', '5511900009201@s.whatsapp.net', 'Queria saber dos planos', 'texto', 'R7-092-A2');

select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m1'), (select mensagem from t_msg where chave = 'a_m1')) ->> 'motivo',
          'nao_ultima', 'a primeira de duas mensagens seguidas não segue');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m1'), (select mensagem from t_msg where chave = 'a_m1')) ->> 'reivindicada',
          'false', 'a primeira de duas mensagens seguidas não reivindica');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;
insert into t_r select 'a_m2', agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m2'), (select mensagem from t_msg where chave = 'a_m2'));
select is((select r ->> 'reivindicada' from t_r where chave = 'a_m2'), 'true', 'a última mensagem reivindica');
select is(jsonb_array_length((select r -> 'mensagens' from t_r where chave = 'a_m2')), 2, 'o lote leva as duas mensagens');
select is((select r -> 'mensagens' -> 0 ->> 'texto' from t_r where chave = 'a_m2'), 'Oi, tudo bem?', 'o lote vem em ordem');
select is((select r -> 'conversa' ->> 'wa_jid' from t_r where chave = 'a_m2'), '5511900009201@s.whatsapp.net', 'a reivindicação devolve o jid só para enviar');
select ok((select r -> 'conversa' ? 'classificacao' and r -> 'conversa' ? 'numero_equipe' and r -> 'conversa' ? 'numero_plantao' from t_r where chave = 'a_m2'),
          'a reivindicação devolve classificação, número da equipe e do plantão');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m2'), (select mensagem from t_msg where chave = 'a_m2')) ->> 'motivo',
          'em_execucao', 'com a trava viva, outra reivindicação espera');

-- mensagem que chega durante a execução volta como pendente
select pg_temp.entrada('a_m3', '5511900009201@s.whatsapp.net', 'E o valor?', 'texto', 'R7-092-A3');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m3'), (select mensagem from t_msg where chave = 'a_m3')) ->> 'motivo',
          'em_execucao', 'a mensagem nova durante a execução espera a trava');
insert into t_r select 'lib_a', agente.liberar_execucao((select conversa from t_msg where chave = 'a_m2'), (select mensagem from t_msg where chave = 'a_m2'), true);
select is((select r ->> 'pendente' from t_r where chave = 'lib_a'), 'true', 'liberar: chegou entrada durante a execução (pendente)');
select is((select r ->> 'mensagem_id' from t_r where chave = 'lib_a'), (select mensagem::text from t_msg where chave = 'a_m3'), 'liberar: a pendente é a mensagem nova');
select is((select count(*)::int from agente.entrada_processada where estado = 'processada'
            and mensagem_id in (select mensagem from t_msg where chave in ('a_m1', 'a_m2'))), 2, 'liberar marcou as duas mensagens do lote como processadas');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m2'), (select mensagem from t_msg where chave = 'a_m2')) ->> 'motivo',
          'ja_processada', 'mensagem já processada não reivindica de novo');
insert into t_r select 'a_m3', agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m3'), (select mensagem from t_msg where chave = 'a_m3'));
select is(jsonb_array_length((select r -> 'mensagens' from t_r where chave = 'a_m3')), 1, 'a pendente leva só a mensagem nova');
select is(agente.liberar_execucao((select conversa from t_msg where chave = 'a_m2'), (select mensagem from t_msg where chave = 'a_m2'), true) ->> 'liberada',
          'false', 'liberar com a mensagem errada não mexe na trava de outra execução');
select is(agente.liberar_execucao((select conversa from t_msg where chave = 'a_m3'), (select mensagem from t_msg where chave = 'a_m3'), false) ->> 'pendente',
          'false', 'liberar sem sucesso nunca devolve pendente (a varredura tenta de novo)');
select is((select count(*)::int from agente.entrada_processada where mensagem_id = (select mensagem from t_msg where chave = 'a_m3')), 0,
          'liberar sem sucesso não marca a mensagem como processada');

-- a trava expirada é retomada
update agente.execucao_conversa set mensagem_id = (select mensagem from t_msg where chave = 'a_m3'), expira_em = now() - interval '1 minute',
       lote = array[(select mensagem from t_msg where chave = 'a_m3')]
 where conversa_id = (select conversa from t_msg where chave = 'a_m3');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'a_m3'), (select mensagem from t_msg where chave = 'a_m3')) ->> 'reivindicada',
          'true', 'trava expirada é retomada');
select is((select tentativas from agente.execucao_conversa where conversa_id = (select conversa from t_msg where chave = 'a_m3')), 2,
          'a mesma mensagem tentada de novo soma tentativas');
select agente.liberar_execucao((select conversa from t_msg where chave = 'a_m3'), (select mensagem from t_msg where chave = 'a_m3'), true);

-- áudio: só entra no lote depois de transcrito ou marcado como falho
select pg_temp.entrada('b_audio', '5511900009202@s.whatsapp.net', '', 'audio', 'R7-092-B1');
select pg_temp.entrada('b_texto', '5511900009202@s.whatsapp.net', 'Mandei um áudio e já escrevo também', 'texto', 'R7-092-B2');
insert into t_r select 'b_texto', agente.reivindicar_execucao((select conversa from t_msg where chave = 'b_texto'), (select mensagem from t_msg where chave = 'b_texto'));
select is((select r ->> 'reivindicada' from t_r where chave = 'b_texto'), 'true', 'texto logo depois de um áudio ainda sem transcrição reivindica');
select is(jsonb_array_length((select r -> 'mensagens' from t_r where chave = 'b_texto')), 1, 'o áudio sem transcrição não entra no lote (nada de áudio não transcrito falso)');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'b_audio'), (select mensagem from t_msg where chave = 'b_audio')) ->> 'motivo',
          'nao_pronta', 'o áudio ainda sem transcrição nunca é a "última" (não está pronto)');
select agente.registrar_transcricao('R7-092-B1', 'Oi, posso falar com a Edilaine?');
select is(agente.liberar_execucao((select conversa from t_msg where chave = 'b_texto'), (select mensagem from t_msg where chave = 'b_texto'), true) ->> 'mensagem_id',
          (select mensagem::text from t_msg where chave = 'b_audio'), 'o áudio transcrito durante a execução volta como pendente');
insert into t_r select 'b_audio', agente.reivindicar_execucao((select conversa from t_msg where chave = 'b_audio'), (select mensagem from t_msg where chave = 'b_audio'));
select is((select r -> 'mensagens' -> 0 ->> 'texto' from t_r where chave = 'b_audio'), 'Oi, posso falar com a Edilaine?', 'o áudio transcrito entra com a transcrição como texto');
select agente.liberar_execucao((select conversa from t_msg where chave = 'b_audio'), (select mensagem from t_msg where chave = 'b_audio'), true);

-- transcrição que falhou: a marca vale mesmo sem reivindicar
select pg_temp.entrada('c_audio', '5511900009203@s.whatsapp.net', '', 'audio', 'R7-092-C1');
select pg_temp.entrada('c_texto', '5511900009203@s.whatsapp.net', 'Segue o texto', 'texto', 'R7-092-C2');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'c_audio'), (select mensagem from t_msg where chave = 'c_audio'), true) ->> 'motivo',
          'nao_ultima', 'áudio com falha, com texto depois dele pronto: não reivindica');
select is((select estado from agente.entrada_processada where mensagem_id = (select mensagem from t_msg where chave = 'c_audio')), 'audio_falhou',
          'a falha da transcrição ficou marcada mesmo sem reivindicar');
insert into t_r select 'c_texto', agente.reivindicar_execucao((select conversa from t_msg where chave = 'c_texto'), (select mensagem from t_msg where chave = 'c_texto'));
select is(jsonb_array_length((select r -> 'mensagens' from t_r where chave = 'c_texto')), 2, 'o áudio que falhou entra no lote');
select is((select r -> 'mensagens' -> 0 ->> 'audio_nao_transcrito' from t_r where chave = 'c_texto'), 'true', 'e entra como áudio não transcrito');
select agente.liberar_execucao((select conversa from t_msg where chave = 'c_texto'), (select mensagem from t_msg where chave = 'c_texto'), true);

-- figurinha e reação nunca entram
select pg_temp.entrada('d_texto', '5511900009204@s.whatsapp.net', 'Bom dia', 'texto', 'R7-092-D1');
select pg_temp.entrada('d_fig', '5511900009204@s.whatsapp.net', '', 'figurinha', 'R7-092-D2');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'd_texto'), (select mensagem from t_msg where chave = 'd_texto')) ->> 'reivindicada',
          'true', 'figurinha depois do texto não rouba a vez do texto');
select agente.liberar_execucao((select conversa from t_msg where chave = 'd_texto'), (select mensagem from t_msg where chave = 'd_texto'), true);

-- reação com emoji no texto, logo depois de um texto: também não rouba a vez
select pg_temp.entrada('f_texto', '5511900009208@s.whatsapp.net', 'Quero saber mais', 'texto', 'R7-092-F1');
select pg_temp.entrada('f_reacao', '5511900009208@s.whatsapp.net', '👍', 'reacao', 'R7-092-F2');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'f_texto'), (select mensagem from t_msg where chave = 'f_texto')) ->> 'reivindicada',
          'true', 'reação com emoji no texto depois do texto não rouba a vez do texto');
select agente.liberar_execucao((select conversa from t_msg where chave = 'f_texto'), (select mensagem from t_msg where chave = 'f_texto'), true);
-- `outro` com texto entra como texto; sem texto, não
select pg_temp.entrada('g_texto', '5511900009209@s.whatsapp.net', 'Oi', 'texto', 'R7-092-G1');
select pg_temp.entrada('g_outro', '5511900009209@s.whatsapp.net', 'Mensagem de um tipo novo', 'outro', 'R7-092-G2');
select is(agente.reivindicar_execucao((select conversa from t_msg where chave = 'g_outro'), (select mensagem from t_msg where chave = 'g_outro')) ->> 'reivindicada',
          'true', '`outro` com texto entra como texto');
select agente.liberar_execucao((select conversa from t_msg where chave = 'g_outro'), (select mensagem from t_msg where chave = 'g_outro'), true);

-- entrada anterior à janela (parametro.agente_varredura.janela_horas): a conversa que já
-- existia antes do motor nativo não despeja o histórico no lote
select pg_temp.entrada('h_texto', '5511900009210@s.whatsapp.net', 'Mensagem de hoje', 'texto', 'R7-092-H2');
insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, wa_message_id, enviada_em)
select conversa, 'entrada', 'cliente', 'texto', 'Mensagem de meses atrás', 'R7-092-H1', clock_timestamp() - interval '90 days'
  from t_msg where chave = 'h_texto';
insert into t_r select 'h_texto', agente.reivindicar_execucao((select conversa from t_msg where chave = 'h_texto'), (select mensagem from t_msg where chave = 'h_texto'));
select is((select r ->> 'reivindicada' from t_r where chave = 'h_texto'), 'true', 'conversa com histórico antigo reivindica a mensagem de hoje');
select is(jsonb_array_length((select r -> 'mensagens' from t_r where chave = 'h_texto')), 1, 'o lote não traz a mensagem de 90 dias atrás');
select is((select r -> 'mensagens' -> 0 ->> 'texto' from t_r where chave = 'h_texto'), 'Mensagem de hoje', 'o lote leva só o que está dentro da janela');
select agente.liberar_execucao((select conversa from t_msg where chave = 'h_texto'), (select mensagem from t_msg where chave = 'h_texto'), true);

-- -----------------------------------------------------------------------------
-- 5. Varredura e base de conhecimento
-- -----------------------------------------------------------------------------

-- conversas e mensagens com a hora marcada (mensagem é append-only: nada de update)
create function pg_temp.entrada_antiga(chave text, jid text, minutos integer, tipo text default 'texto', texto text default 'Ninguém me respondeu') returns void
  language plpgsql as $$
declare v_c uuid; v_m uuid;
begin
  insert into public.conversa (wa_jid, telefone_e164, classificacao, iniciada_por)
  values (jid, '+55119' || substr(regexp_replace(jid, '\D', '', 'g'), 4, 8), 'lead', 'cliente') returning id into v_c;
  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_em)
  values (v_c, 'entrada', 'cliente', tipo, texto, now() - make_interval(mins => minutos)) returning id into v_m;
  insert into t_msg values (chave, v_c, v_m);
end $$;

select pg_temp.entrada_antiga('v_velha',    '5511900009301@s.whatsapp.net', 10);
select pg_temp.entrada_antiga('v_recente',  '5511900009302@s.whatsapp.net', 2);
select pg_temp.entrada_antiga('v_antiga',   '5511900009303@s.whatsapp.net', 60 * 30);
select pg_temp.entrada_antiga('v_travada',  '5511900009304@s.whatsapp.net', 10);
select pg_temp.entrada_antiga('v_esgotada', '5511900009305@s.whatsapp.net', 10);
select pg_temp.entrada_antiga('v_respondida', '5511900009306@s.whatsapp.net', 10);
select pg_temp.entrada_antiga('v_audio',    '5511900009307@s.whatsapp.net', 10, 'audio', '');
select pg_temp.entrada_antiga('v_reacao',   '5511900009310@s.whatsapp.net', 10, 'reacao', '👍');

insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_em)
values ((select conversa from t_msg where chave = 'v_respondida'), 'saida', 'ia', 'texto', 'Oi! Já te respondi.', now() - interval '5 minutes');
insert into agente.execucao_conversa (conversa_id, mensagem_id, expira_em)
values ((select conversa from t_msg where chave = 'v_travada'), (select mensagem from t_msg where chave = 'v_travada'), now() + interval '5 minutes');
insert into agente.execucao_conversa (conversa_id, tentativa_mensagem_id, tentativas)
values ((select conversa from t_msg where chave = 'v_esgotada'), (select mensagem from t_msg where chave = 'v_esgotada'), 3);

create temp table t_v (r jsonb) on commit drop;
grant all on t_v to public;
insert into t_v select agente.conversas_sem_resposta();
select ok((select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_velha'))),
          'varredura: entrada sem resposta há mais de cinco minutos entra');
select ok(not (select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_recente'))),
          'varredura: entrada recente demais não entra');
select ok(not (select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_antiga'))),
          'varredura: entrada fora da janela de 24 horas não entra');
select ok(not (select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_travada'))),
          'varredura: conversa com a trava viva não entra');
-- [0103] 37: esgotada sem transferência aberta volta só para a equipe ser avisada (esgotada = true; o motor não roda o modelo)
select ok((select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_esgotada'), 'esgotada', true)),
          'varredura: tentativas esgotadas voltam marcadas como esgotadas, para avisar a equipe');
select ok(not (select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_respondida'))),
          'varredura: conversa com saída depois da entrada não entra');
select ok((select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_audio'), 'audio_falhou', true)),
          'varredura: áudio sem transcrição há mais de cinco minutos entra como áudio com falha');
select ok(not (select r::text from t_v) ~ 'Ninguém me respondeu', 'varredura: nunca devolve o texto da mensagem');
select ok(not (select r -> 'itens' from t_v) @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_reacao'))),
          'varredura: reação com emoji no texto não entra');
select agente.reivindicar_execucao((select conversa from t_msg where chave = 'v_velha'), (select mensagem from t_msg where chave = 'v_velha'));
select agente.liberar_execucao((select conversa from t_msg where chave = 'v_velha'), (select mensagem from t_msg where chave = 'v_velha'), true);
select ok(not (agente.conversas_sem_resposta() -> 'itens') @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 'v_velha'))),
          'varredura: o que a Isadora já processou não volta');

insert into agente.base_conhecimento (tipo, titulo, texto, status) values
  ('faq', 'Teste 092 aprovado', 'Texto aprovado do teste 092.', 'aprovado'),
  ('faq', 'Teste 092 rascunho', 'Texto de rascunho do teste 092.', 'rascunho');
select ok((select r::text from (select agente.base_conhecimento_completa() as r) x) like '%Texto aprovado do teste 092%', 'base completa: traz o item aprovado');
select ok(not (select r::text from (select agente.base_conhecimento_completa() as r) x) like '%Texto de rascunho do teste 092%', 'base completa: não traz rascunho');
select is(length(agente.base_conhecimento_completa() ->> 'versao'), 32, 'base completa: versão é o md5 do conteúdo');
select is(agente.base_conhecimento_completa(), agente.base_conhecimento_completa(), 'base completa: ordem estável (parte do prefixo do cache de prompt)');

-- -----------------------------------------------------------------------------
-- 7. Revisão de segurança
-- -----------------------------------------------------------------------------

-- 7.1 privado.agente_entradas_prontas (security definer que lê public.mensagem): ninguém executa direto
select ok(not has_function_privilege('anon', 'privado.agente_entradas_prontas(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'privado.agente_entradas_prontas(uuid)', 'execute')
          and not has_function_privilege('service_role', 'privado.agente_entradas_prontas(uuid)', 'execute')
          and not has_function_privilege('n8n_agente', 'privado.agente_entradas_prontas(uuid)', 'execute'),
          'agente_entradas_prontas: nem anon, nem authenticated, nem service_role, nem n8n_agente executam');
select ok(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                       where p.oid = 'privado.agente_entradas_prontas(uuid)'::regprocedure and a.grantee = 0),
          'agente_entradas_prontas: sem execute para PUBLIC na própria função');

-- 7.2 alerta pendente: a varredura retoma a conversa mesmo com o texto de alerta já enviado
select pg_temp.entrada_antiga('s_alerta', '5511900009401@s.whatsapp.net', 10, 'texto', 'Mensagem com alerta');
insert into t_r select 's_alerta', agente.reivindicar_execucao((select conversa from t_msg where chave = 's_alerta'), (select mensagem from t_msg where chave = 's_alerta'));
select is((select r ->> 'alerta_pendente' from t_r where chave = 's_alerta'), 'false', 'primeira execução: sem alerta pendente');
select is((select r ->> 'texto_alerta_saiu' from t_r where chave = 's_alerta'), 'false', 'primeira execução: nenhum texto de alerta saiu');
select is(agente.marcar_alerta_pendente((select conversa from t_msg where chave = 's_alerta')) ->> 'ok', 'true', 'marcar_alerta_pendente liga a marca da conversa');
select is(agente.marcar_alerta_pendente(gen_random_uuid()) ->> 'ok', 'false', 'marcar_alerta_pendente: conversa sem execução devolve ok falso');
-- o texto de alerta foi à família e ficou registrado; o registro da transferência falhou
insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_em)
values ((select conversa from t_msg where chave = 's_alerta'), 'saida', 'sistema', 'texto', 'Texto fixo de alerta do teste.', clock_timestamp());
select agente.liberar_execucao((select conversa from t_msg where chave = 's_alerta'), (select mensagem from t_msg where chave = 's_alerta'), false);
select ok((select e.alerta_pendente from agente.execucao_conversa e where e.conversa_id = (select conversa from t_msg where chave = 's_alerta')),
          'liberar com ok falso mantém o alerta pendente');
select ok((agente.conversas_sem_resposta() -> 'itens') @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 's_alerta'))),
          'varredura: alerta pendente volta mesmo com saída (o texto de alerta) depois da entrada');
insert into t_r select 's_alerta_2', agente.reivindicar_execucao((select conversa from t_msg where chave = 's_alerta'), (select mensagem from t_msg where chave = 's_alerta'));
select is((select r ->> 'tentativa' from t_r where chave = 's_alerta_2'), '2', 'nova tentativa do alerta: tentativa 2');
select is((select r ->> 'alerta_pendente' from t_r where chave = 's_alerta_2'), 'true', 'nova tentativa: o servidor sabe que há alerta pendente');
select is((select r ->> 'texto_alerta_saiu' from t_r where chave = 's_alerta_2'), 'true', 'nova tentativa: o texto de alerta já registrado não é reenviado');
select agente.liberar_execucao((select conversa from t_msg where chave = 's_alerta'), (select mensagem from t_msg where chave = 's_alerta'), true);
select ok(not (select e.alerta_pendente from agente.execucao_conversa e where e.conversa_id = (select conversa from t_msg where chave = 's_alerta')),
          'liberar com ok verdadeiro desliga o alerta pendente');
select ok(not (agente.conversas_sem_resposta() -> 'itens') @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t_msg where chave = 's_alerta'))),
          'varredura: alerta avisado não volta');
-- alerta pendente sem texto registrado (a ferramenta de saúde falhou antes do texto)
select pg_temp.entrada_antiga('s_sem_texto', '5511900009402@s.whatsapp.net', 10);
select agente.reivindicar_execucao((select conversa from t_msg where chave = 's_sem_texto'), (select mensagem from t_msg where chave = 's_sem_texto'));
select agente.marcar_alerta_pendente((select conversa from t_msg where chave = 's_sem_texto'));
select agente.liberar_execucao((select conversa from t_msg where chave = 's_sem_texto'), (select mensagem from t_msg where chave = 's_sem_texto'), false);
insert into t_r select 's_sem_texto', agente.reivindicar_execucao((select conversa from t_msg where chave = 's_sem_texto'), (select mensagem from t_msg where chave = 's_sem_texto'));
select is((select r ->> 'alerta_pendente' from t_r where chave = 's_sem_texto'), 'true', 'alerta pendente sem texto: pendente');
select is((select r ->> 'texto_alerta_saiu' from t_r where chave = 's_sem_texto'), 'false', 'alerta pendente sem texto: nenhum texto registrado');
select agente.liberar_execucao((select conversa from t_msg where chave = 's_sem_texto'), (select mensagem from t_msg where chave = 's_sem_texto'), true);

-- 7.3 teto de execuções por conversa
select is((select valor from parametro where chave = 'agente_teto_execucoes'), '{"por_hora": 20, "por_dia": 60}'::jsonb,
          'agente_teto_execucoes nasce com 20 por hora e 60 por dia [confirmar: Leonardo]');
select ok(agente.config_motor() -> 'textos' ? 'resumo_teto_execucoes', 'config_motor: o resumo da transferência do teto vem do banco');
update parametro set valor = '{"por_hora": 2, "por_dia": 60}' where chave = 'agente_teto_execucoes';
create function pg_temp.rodada_teto(chave text, ok boolean default true) returns jsonb
  language plpgsql as $$
declare v_r jsonb;
begin
  perform pg_temp.entrada(chave, '5511900009403@s.whatsapp.net', 'Mensagem ' || chave, 'texto', 'R7-092-' || chave);
  select agente.reivindicar_execucao(m.conversa, m.mensagem) into v_r from t_msg m where m.chave = rodada_teto.chave;
  perform agente.liberar_execucao(m.conversa, m.mensagem, rodada_teto.ok) from t_msg m where m.chave = rodada_teto.chave;
  return v_r;
end $$;
insert into t_r select 't1', pg_temp.rodada_teto('t1');
insert into t_r select 't2', pg_temp.rodada_teto('t2');
select is((select r ->> 'acima_do_teto' from t_r where chave = 't1'), 'false', 'teto: primeira execução da hora, dentro');
select is((select r ->> 'acima_do_teto' from t_r where chave = 't2'), 'false', 'teto: segunda execução da hora, ainda dentro (o teto é 2)');
insert into t_r select 't3', pg_temp.rodada_teto('t3');
select is((select r ->> 'reivindicada' from t_r where chave = 't3'), 'true', 'teto: acima do teto a execução ainda é reivindicada (o filtro de termos precisa rodar)');
select is((select r ->> 'acima_do_teto' from t_r where chave = 't3'), 'true', 'teto: terceira execução da hora, acima');
select is((select r ->> 'avisar_teto' from t_r where chave = 't3'), 'true', 'teto: a primeira acima pede a transferência única');
insert into t_r select 't4', pg_temp.rodada_teto('t4', false);
select is((select r ->> 'acima_do_teto' from t_r where chave = 't4'), 'true', 'teto: quarta execução, acima');
select is((select r ->> 'avisar_teto' from t_r where chave = 't4'), 'false', 'teto: a transferência não é pedida de novo na mesma janela');
-- a quarta falhou (ok falso): a transferência pode não ter saído, a próxima pede de novo
insert into t_r select 't4_de_novo', agente.reivindicar_execucao(m.conversa, m.mensagem) from t_msg m where m.chave = 't4';
select is((select r ->> 'avisar_teto' from t_r where chave = 't4_de_novo'), 'true', 'teto: depois de uma execução que falhou, a transferência é pedida de novo');
select agente.liberar_execucao(m.conversa, m.mensagem, true) from t_msg m where m.chave = 't4';
-- a janela passou: as execuções antigas saem da conta e o aviso zera
update agente.execucao_conversa e set execucoes = array[now() - interval '3 hours', now() - interval '2 hours']
 where e.conversa_id = (select conversa from t_msg where chave = 't1');
insert into t_r select 't5', pg_temp.rodada_teto('t5');
select is((select r ->> 'acima_do_teto' from t_r where chave = 't5'), 'false', 'teto: passada a hora, a conversa volta a ser atendida');
select is((select e.teto_avisado_em from agente.execucao_conversa e where e.conversa_id = (select conversa from t_msg where chave = 't1')), null,
          'teto: fora do teto, o aviso da janela zera');
update parametro set valor = '{"por_hora": 20, "por_dia": 3}' where chave = 'agente_teto_execucoes';
insert into t_r select 't6', pg_temp.rodada_teto('t6');
select is((select r ->> 'acima_do_teto' from t_r where chave = 't6'), 'true', 'teto: o limite por dia também vale (quatro execuções em 24 horas, teto de 3)');
update parametro set valor = '{"por_hora": 0, "por_dia": "x"}' where chave = 'agente_teto_execucoes';
insert into t_r select 't7', pg_temp.rodada_teto('t7');
select is((select r ->> 'acima_do_teto' from t_r where chave = 't7'), 'false', 'teto: zero ou valor inválido é sem teto (nunca quebra a reivindicação)');
update parametro set valor = '{"por_hora": 20, "por_dia": 60}' where chave = 'agente_teto_execucoes';

-- -----------------------------------------------------------------------------
-- 6. O papel n8n_agente
-- -----------------------------------------------------------------------------

set local role n8n_agente;
select lives_ok(format($$ select agente.marcar_alerta_pendente(%L) $$, (select conversa from t_msg where chave = 'v_audio')), 'n8n_agente chama marcar_alerta_pendente');
select lives_ok($$ select agente.config_motor() $$, 'n8n_agente chama config_motor');
select lives_ok($$ select agente.conversas_sem_resposta() $$, 'n8n_agente chama conversas_sem_resposta');
select lives_ok($$ select agente.base_conhecimento_completa() $$, 'n8n_agente chama base_conhecimento_completa');
select lives_ok(format($$ select agente.reivindicar_execucao(%L, %L) $$, (select conversa from t_msg where chave = 'v_audio'), (select mensagem from t_msg where chave = 'v_audio')),
                'n8n_agente chama reivindicar_execucao');
select lives_ok(format($$ select agente.liberar_execucao(%L, %L, false) $$, (select conversa from t_msg where chave = 'v_audio'), (select mensagem from t_msg where chave = 'v_audio')),
                'n8n_agente chama liberar_execucao');
select throws_ok('select count(*) from agente.execucao_conversa', '42501', null, 'n8n_agente não lê agente.execucao_conversa');
select throws_ok('select count(*) from agente.entrada_processada', '42501', null, 'n8n_agente não lê agente.entrada_processada');
select throws_ok('select count(*) from public.mensagem', '42501', null, 'n8n_agente continua sem ler public.mensagem');
reset role;

select * from finish();
rollback;
