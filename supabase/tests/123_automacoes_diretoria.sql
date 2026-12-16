-- =============================================================================
-- supabase/tests/123_automacoes_diretoria.sql
--
-- Migration 0123_automacoes_diretoria.sql (R14, PRD 10):
--   1. Estrutura: execute só para authenticated.
--   2. Papel e AAL2: só diretoria com a verificação em duas etapas.
--   3. api.automacoes_listar: só os campos da tela.
--   4. api.automacao_definir_ativa: altera, grava log com quem mudou, não
--      grava quando nada muda, recusa nulo e automação inexistente.
--   5. api.automacao_execucoes: só contagem e código, motivo fora do formato
--      vira "outro", período respeitado, nada de família, payload ou erro.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(20);

insert into auth.users (id, email) values
  ('a1230000-0000-4000-8000-000000000001', 'diretoria.p123@exemplo.invalid'),
  ('a1230000-0000-4000-8000-000000000002', 'coordenacao.p123@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1230000-0000-4000-8000-000000000001', 'Perfil Teste P123 diretoria',   'diretoria.p123@exemplo.invalid',   true),
  ('a1230000-0000-4000-8000-000000000002', 'Perfil Teste P123 coordenação', 'coordenacao.p123@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1230000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1230000-0000-4000-8000-000000000002', 'coordenacao');

insert into automacao (id, nome, categoria, executor, gatilho, acoes, ativa, descricao) values
  ('teste_p123_a', 'Automação sintética P123 A', 'interna', 'sistema',
   '{"tipo": "segredo-do-gatilho-p123"}', '[{"tipo": "segredo-da-acao-p123"}]', false, 'Descrição sintética P123'),
  ('teste_p123_b', 'Automação sintética P123 B', 'interna', 'sistema', '{}', '[]', true, null);

insert into familia (id, nome_exibicao) values
  ('f1230000-0000-4000-8000-000000000001', 'Família Sintética P123');

insert into automacao_execucao (automacao_id, familia_id, status, motivo_aborto, payload, erro, criado_em) values
  ('teste_p123_a', 'f1230000-0000-4000-8000-000000000001', 'executada', null, '{"texto": "payload-sintetico-p123"}', null, now()),
  ('teste_p123_a', 'f1230000-0000-4000-8000-000000000001', 'executada', null, null, null, now()),
  ('teste_p123_a', 'f1230000-0000-4000-8000-000000000001', 'abortada_freio', 'bloqueio_total', null, null, now()),
  ('teste_p123_a', 'f1230000-0000-4000-8000-000000000001', 'cancelada', 'Texto livre sintético P123 com a Família', null, null, now()),
  ('teste_p123_a', null, 'falhou', null, null, 'erro-sintetico-p123', now()),
  ('teste_p123_a', null, 'executada', null, null, null, now() - interval '30 days');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 1. Estrutura -----------------------------------------------------------------------

select ok(has_function_privilege('authenticated', 'api.automacoes_listar()', 'execute')
          and has_function_privilege('authenticated', 'api.automacao_definir_ativa(text, boolean)', 'execute')
          and has_function_privilege('authenticated', 'api.automacao_execucoes(integer)', 'execute'),
  'authenticated executa as três funções');
select ok(not has_function_privilege('anon', 'api.automacoes_listar()', 'execute')
          and not has_function_privilege('anon', 'api.automacao_definir_ativa(text, boolean)', 'execute')
          and not has_function_privilege('anon', 'api.automacao_execucoes(integer)', 'execute')
          and not has_function_privilege('service_role', 'api.automacao_definir_ativa(text, boolean)', 'execute'),
  'anon e service_role não executam');

-- 2. Papel e AAL2 --------------------------------------------------------------------

select testes.autenticar_authenticated('a1230000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($$ select api.automacoes_listar() $$, '42501', null, 'coordenação não lista as automações');
select throws_ok($$ select api.automacao_definir_ativa('teste_p123_a', true) $$, '42501', null,
  'coordenação não liga automação');
select throws_ok($$ select api.automacao_execucoes(7) $$, '42501', null, 'coordenação não vê as contagens por aqui');

select testes.autenticar_authenticated('a1230000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($$ select api.automacoes_listar() $$, '42501', null, 'diretoria sem MFA não lista');
select throws_ok($$ select api.automacao_definir_ativa('teste_p123_a', true) $$, '42501', null,
  'diretoria sem MFA não liga automação');
select throws_ok($$ select api.automacao_execucoes(7) $$, '42501', null, 'diretoria sem MFA não vê as contagens');
select testes.encerrar();
select is((select ativa from automacao where id = 'teste_p123_a'), false, 'as recusas não mudaram nada');

-- 3. Listar --------------------------------------------------------------------------

select testes.autenticar_authenticated('a1230000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'lista', api.automacoes_listar();
select testes.encerrar();
select is((select e from t_r, jsonb_array_elements(r) e where chave = 'lista' and e ->> 'id' = 'teste_p123_a'),
  '{"id": "teste_p123_a", "nome": "Automação sintética P123 A", "categoria": "interna", "executor": "sistema",
    "ativa": false, "descricao": "Descrição sintética P123"}'::jsonb,
  'a lista traz só id, nome, categoria, executor, ativa e descrição');
select ok((select jsonb_array_length(r) = (select count(*) from automacao) and r::text !~ 'segredo-d'
             from t_r where chave = 'lista'),
  'a lista traz todas as automações e nenhum gatilho ou ação');

-- 4. Ligar e desligar ----------------------------------------------------------------

select testes.autenticar_authenticated('a1230000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'liga',   api.automacao_definir_ativa('teste_p123_a', true);
insert into t_r select 'repete', api.automacao_definir_ativa('teste_p123_a', true);
select throws_ok($$ select api.automacao_definir_ativa('teste_p123_nao_existe', true) $$, 'P0002', null,
  'automação que não existe é recusada');
select throws_ok($$ select api.automacao_definir_ativa('teste_p123_a', null) $$, '22023', null,
  'valor nulo é recusado');
select testes.encerrar();

select is((select r from t_r where chave = 'liga'), '{"ok": true, "ativa": true, "alterada": true}'::jsonb,
  'a diretoria em AAL2 liga a automação');
select ok((select ativa from automacao where id = 'teste_p123_a')
          and (select ativa from automacao where id = 'teste_p123_b'),
  'só a automação pedida muda');
select results_eq(
  $$ select usuario_id::text, acao, valor_antes, valor_depois
       from log_auditoria where entidade = 'automacao' and entidade_id = 'teste_p123_a' and acao = 'update' $$,
  $$ values ('a1230000-0000-4000-8000-000000000001', 'update', '{"ativa": false}'::jsonb, '{"ativa": true}'::jsonb) $$,
  'uma linha de log para a mudança: quem, antes e depois');
select is((select r from t_r where chave = 'repete'), '{"ok": true, "ativa": true, "alterada": false}'::jsonb,
  'pedir o valor que já está não altera nem grava outra linha de log');

-- 5. Contagens -----------------------------------------------------------------------

select testes.autenticar_authenticated('a1230000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'exec7',  api.automacao_execucoes(7);
insert into t_r select 'exec90', api.automacao_execucoes(100000);
select testes.encerrar();

select is((select jsonb_agg(e order by e ->> 'status', e ->> 'motivo')
             from t_r, jsonb_array_elements(r) e where chave = 'exec7' and e ->> 'automacao_id' = 'teste_p123_a'),
  '[{"automacao_id": "teste_p123_a", "status": "abortada_freio", "motivo": "bloqueio_total", "total": 1},
    {"automacao_id": "teste_p123_a", "status": "cancelada", "motivo": "outro", "total": 1},
    {"automacao_id": "teste_p123_a", "status": "executada", "motivo": null, "total": 2},
    {"automacao_id": "teste_p123_a", "status": "falhou", "motivo": null, "total": 1}]'::jsonb,
  'contagem por status e motivo nos últimos 7 dias; texto livre vira "outro"');
select ok((select r::text !~ 'f1230000|payload-sintetico|erro-sintetico|Texto livre|Família'
             from t_r where chave = 'exec7'),
  'as contagens não levam família, payload, erro nem texto livre');
select is((select (e ->> 'total')::int from t_r, jsonb_array_elements(r) e
            where chave = 'exec90' and e ->> 'automacao_id' = 'teste_p123_a' and e ->> 'status' = 'executada'),
  3, 'período maior alcança a execução antiga, e pedido acima do teto é cortado sem erro');

select * from finish();
rollback;
