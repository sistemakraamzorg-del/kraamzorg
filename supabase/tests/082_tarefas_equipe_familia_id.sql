-- 0082 · R6b, ação 38 (D-27): api.tarefas_por_equipe devolve familia_id
--   em cada tarefa, ao lado do nome de cadastro, para a tela trocar pelo nome
--   da paciente. Mesmo acesso de antes (coordenação e diretoria, AAL2).
--   api.minhas_ofertas continua sem familia_id (pgTAP 024_seguranca_onda).
begin;
select plan(13);

insert into auth.users (id, email) values
  ('a8200000-0000-4000-8000-000000000001', 'coordenacao.p82@exemplo.invalid'),
  ('a8200000-0000-4000-8000-000000000002', 'diretoria.p82@exemplo.invalid'),
  ('a8200000-0000-4000-8000-000000000003', 'comercial.p82@exemplo.invalid'),
  ('a8200000-0000-4000-8000-000000000004', 'contadora.p82@exemplo.invalid'),
  ('a8200000-0000-4000-8000-000000000005', 'sempapel.p82@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8200000-0000-4000-8000-000000000001', 'Coordenação Teste 082', 'coordenacao.p82@exemplo.invalid', true),
  ('a8200000-0000-4000-8000-000000000002', 'Diretoria Teste 082', 'diretoria.p82@exemplo.invalid', true),
  ('a8200000-0000-4000-8000-000000000003', 'Comercial Teste 082', 'comercial.p82@exemplo.invalid', true),
  ('a8200000-0000-4000-8000-000000000004', 'Contadora Teste 082', 'contadora.p82@exemplo.invalid', true),
  ('a8200000-0000-4000-8000-000000000005', 'Sem Papel Teste 082', 'sempapel.p82@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a8200000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a8200000-0000-4000-8000-000000000002', 'diretoria'),
  ('a8200000-0000-4000-8000-000000000003', 'comercial'),
  ('a8200000-0000-4000-8000-000000000004', 'contadora');

insert into familia (id, nome_exibicao) values
  ('c8200000-0000-4000-8000-000000000001', 'Família Teste 082');
insert into tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, vence_em, status) values
  ('outro', 'c8200000-0000-4000-8000-000000000001', 'comercial', 'alta', 'Tarefa 082 com família', now() + interval '1 day', 'aberta'),
  ('outro', null, 'comercial', 'normal', 'Tarefa 082 sem família', now() + interval '2 days', 'aberta');

create temp table t_r (chave text primary key, j jsonb);
grant all on t_r to public;

-- Quem não lê a visão continua recusado, antes de olhar qualquer coisa.
select testes.autenticar_authenticated('a8200000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($s$ select api.tarefas_por_equipe() $s$, '42501', null, 'comercial não abre a visão');
select testes.encerrar();
select testes.autenticar_authenticated('a8200000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.tarefas_por_equipe() $s$, '42501', null, 'a contadora não abre a visão');
select testes.encerrar();
select testes.autenticar_authenticated('a8200000-0000-4000-8000-000000000005', 'aal2');
select throws_ok($s$ select api.tarefas_por_equipe() $s$, '42501', null, 'conta sem papel não abre a visão');
select testes.encerrar();
select testes.autenticar_authenticated('a8200000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.tarefas_por_equipe() $s$, '42501', null, 'coordenação sem MFA não abre a visão');
select testes.encerrar();
select testes.autenticar_authenticated('a8200000-0000-4000-8000-000000000002', 'aal1');
select throws_ok($s$ select api.tarefas_por_equipe() $s$, '42501', null, 'diretoria sem MFA não abre a visão');
select testes.encerrar();

-- Coordenação e diretoria, com MFA, recebem o id.
select testes.autenticar_authenticated('a8200000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'coord', api.tarefas_por_equipe();
select testes.encerrar();
select testes.autenticar_authenticated('a8200000-0000-4000-8000-000000000002', 'aal2');
insert into t_r select 'dir', api.tarefas_por_equipe();
select testes.encerrar();

select is((select x ->> 'familia_id' from t_r, jsonb_array_elements(j -> 'tarefas') x
            where chave = 'coord' and x ->> 'titulo' = 'Tarefa 082 com família'),
  'c8200000-0000-4000-8000-000000000001', 'a tarefa com família traz o familia_id');
select is((select x ->> 'familia' from t_r, jsonb_array_elements(j -> 'tarefas') x
            where chave = 'coord' and x ->> 'titulo' = 'Tarefa 082 com família'),
  'Família Teste 082', 'o nome de cadastro continua na chave familia');
select ok((select x ? 'familia_id' and (x ->> 'familia_id') is null from t_r, jsonb_array_elements(j -> 'tarefas') x
            where chave = 'coord' and x ->> 'titulo' = 'Tarefa 082 sem família'),
  'a tarefa sem família traz familia_id nulo');
select ok((select x ? 'familia_id' and x ? 'familia' from t_r, jsonb_array_elements(j -> 'tarefas') x
            where chave = 'dir' and x ->> 'titulo' = 'Tarefa 082 com família'),
  'a diretoria recebe as mesmas chaves');
select is((select pg_catalog.jsonb_array_length(j -> 'tarefas') from t_r where chave = 'coord'),
  (select pg_catalog.jsonb_array_length(j -> 'tarefas') from t_r where chave = 'dir'),
  'coordenação e diretoria veem a mesma lista');

-- A assinatura e o acesso não mudaram.
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'api' and p.proname = 'tarefas_por_equipe'), true, 'continua security definer');
select ok((select p.proconfig @> array['search_path=""'] from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'api' and p.proname = 'tarefas_por_equipe'), 'continua com search_path vazio');
select ok(has_function_privilege('authenticated', 'api.tarefas_por_equipe()', 'execute')
          and not has_function_privilege('anon', 'api.tarefas_por_equipe()', 'execute'),
  'só authenticated executa');

select * from finish();
rollback;
