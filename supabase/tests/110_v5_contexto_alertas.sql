-- =============================================================================
-- supabase/tests/110_v5_contexto_alertas.sql
--
-- Migration 0110 (decisões de 12/12, PRD D-39, itens 2 e 3).
--   1. alerta_emocional_ativo e alerta_saude_sensivel_ativo ligados, restritos,
--      e os textos 7.4 e 7.5 aprovados.
--   2. O que muda: agente.pode_responder entrega os dois ligados e
--      agente.mensagem_alerta devolve o texto próprio de cada um.
--   3. As linhas da foto como contexto em agente_textos_motor, lidas por
--      agente.config_motor.
-- Só dado do seed; nada é gravado (rollback).
-- =============================================================================

begin;
select plan(11);

-- 1. parâmetros e textos
select is((select valor from parametro where chave = 'alerta_emocional_ativo'), 'true'::jsonb,
  'alerta_emocional_ativo ligado (D-39, item 3)');
select is((select valor from parametro where chave = 'alerta_saude_sensivel_ativo'), 'true'::jsonb,
  'alerta_saude_sensivel_ativo ligado (D-39, item 3)');
select ok((select bool_and(restrito) from parametro where chave in ('alerta_emocional_ativo', 'alerta_saude_sensivel_ativo')),
  'os dois continuam restritos (fora do app)');
select is((select count(*)::integer from mensagem_modelo
            where chave in ('alerta_emocional', 'alerta_saude_sensivel') and status = 'aprovado'), 2,
  'textos alerta_emocional (7.5) e alerta_saude_sensivel (7.4) aprovados');

-- 2. efeito no agente
select ok((select (r ->> 'alerta_emocional_ativo')::boolean and (r ->> 'alerta_saude_sensivel_ativo')::boolean
             from (select agente.pode_responder((select id from conversa order by id limit 1)) as r) x),
  'pode_responder entrega os dois ligados ao motor');
select is(agente.mensagem_alerta((select id from conversa order by id limit 1), 'alerta_saude', 'alerta_emocional') ->> 'chave',
  'alerta_emocional', 'sofrimento emocional: sai o texto alerta_emocional, não mais o alerta_saude');
select ok(agente.mensagem_alerta((select id from conversa order by id limit 1), 'alerta_saude', 'alerta_emocional') ->> 'texto' like '%188%',
  'o texto emocional traz o CVV 188');
select is(agente.mensagem_alerta((select id from conversa order by id limit 1), 'alerta_saude', 'alerta_saude_sensivel') ->> 'chave',
  'alerta_saude_sensivel', 'estado sensível: sai o texto alerta_saude_sensivel');
select is(agente.mensagem_alerta((select id from conversa order by id limit 1), 'perda', 'alerta_emocional') ->> 'chave',
  'perda', 'perda continua com o texto de perda, com os alertas ligados');

-- 3. linhas da foto como contexto (D-39, item 2)
select ok((select (agente.config_motor() -> 'textos' ->> 'linha_foto') like '%{midia}%{legenda}%'),
  'config_motor entrega linha_foto com {midia} e {legenda}');
select ok((select (agente.config_motor() -> 'textos' ->> 'linha_foto_sem_legenda') like '%{midia}%'
              and (agente.config_motor() -> 'textos' ->> 'linha_foto_sem_legenda') not like '%avisada%'),
  'config_motor entrega linha_foto_sem_legenda, sem dizer que a equipe foi avisada');

select * from finish();
rollback;
