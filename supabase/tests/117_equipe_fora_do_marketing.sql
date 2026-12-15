-- =============================================================================
-- supabase/tests/115_equipe_fora_do_marketing.sql
--
-- Migration 0117 (PRD D-40, item 4): o contato marcado como equipe ou parceiro
-- não conta como lead nos relatórios de marketing.
--   1. A view familia_elegivel_marketing deixa a família de fora (e a devolve
--      quando a conversa volta a ser lead), com as mesmas colunas.
--   2. api.marketing_relatorio, api.marketing_leads_por_origem,
--      api.marketing_funil e api.marketing_exportar: mesma contagem.
-- Só dado sintético, criado aqui e desfeito no rollback. As famílias usam
-- datas de 2041, para não misturar com o seed nem com o teste 027.
-- =============================================================================

begin;
select plan(13);

create temp table t_r (chave text primary key, j jsonb);
grant all on t_r to public;

insert into auth.users (id, email) values
  ('a1150000-0000-4000-8000-000000000001', 'marketing.r11b@exemplo.invalid'),
  ('a1150000-0000-4000-8000-000000000002', 'diretoria.r11b@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1150000-0000-4000-8000-000000000001', 'Perfil Teste R11b marketing', 'marketing.r11b@exemplo.invalid', true),
  ('a1150000-0000-4000-8000-000000000002', 'Perfil Teste R11b diretoria', 'diretoria.r11b@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1150000-0000-4000-8000-000000000001', 'marketing'),
  ('a1150000-0000-4000-8000-000000000002', 'diretoria');

-- A: lead de verdade. B: marcada como prestador. C: sem conversa (cadastro à mão).
insert into familia (id, nome_exibicao, origem, criado_em) values
  ('f1150000-0000-4000-8000-00000000000a', 'Família Teste R11b A', 'site', '2041-06-10 12:00-03'),
  ('f1150000-0000-4000-8000-00000000000b', 'Família Teste R11b B', 'site', '2041-06-11 12:00-03'),
  ('f1150000-0000-4000-8000-00000000000c', 'Família Teste R11b C', 'site', '2041-06-12 12:00-03');
insert into oportunidade (familia_id, pipeline, estagio_p1) values
  ('f1150000-0000-4000-8000-00000000000a', 1, 'novo'),
  ('f1150000-0000-4000-8000-00000000000b', 1, 'novo'),
  ('f1150000-0000-4000-8000-00000000000c', 1, 'novo');
insert into conversa (id, wa_jid, telefone_e164, iniciada_por, familia_id, classificacao) values
  ('c1150000-0000-4000-8000-00000000000a', 'r11b-a@s.whatsapp.net', '+5511911150001', 'cliente', 'f1150000-0000-4000-8000-00000000000a', 'lead'),
  ('c1150000-0000-4000-8000-00000000000b', 'r11b-b@s.whatsapp.net', '+5511911150002', 'cliente', 'f1150000-0000-4000-8000-00000000000b', 'prestador');

-- 1. a view ---------------------------------------------------------------------
select is((select array_agg(nome_exibicao order by nome_exibicao) from familia_elegivel_marketing where criado_em >= '2041-06-01 00:00-03'),
  array['Família Teste R11b A', 'Família Teste R11b C'], 'view: a família da conversa marcada fica de fora');
select is((select count(*)::integer from information_schema.columns where table_name = 'familia_elegivel_marketing' and table_schema = 'public'), 13,
  'view: continua com as 13 colunas');

-- 2. os relatórios ----------------------------------------------------------------
select testes.autenticar_authenticated('a1150000-0000-4000-8000-000000000002', 'aal2');
insert into t_r select 'rel', api.marketing_relatorio('2041-06-01', '2041-06-30');
select testes.encerrar();
select is((select j #>> '{total,leads}' from t_r where chave = 'rel'), '2', 'relatório: 2 leads, sem a família marcada');

select testes.autenticar_authenticated('a1150000-0000-4000-8000-000000000001', 'aal1');
select is((select leads from api.marketing_leads_por_origem('2041-06-01', '2041-06-30') where origem = 'site'), 2::bigint,
  'leads por origem: 2, sem a família marcada');
select is((select sum(oportunidades)::integer from api.marketing_funil('2041-06-01', '2041-06-30')), 2,
  'funil: 2 oportunidades, sem a da família marcada');
insert into t_r select 'exp', api.marketing_exportar('2041-06-01', '2041-06-30');
select testes.encerrar();
select is(pg_catalog.jsonb_array_length((select j -> 'linhas' from t_r where chave = 'exp')), 2, 'exportação: 2 linhas');
select ok(not exists (select 1 from t_r, jsonb_array_elements(j -> 'linhas') x where chave = 'exp' and x ->> 'nome_exibicao' = 'Família Teste R11b B'),
  'exportação: a família marcada não está');

-- 3. as outras categorias saem do mesmo jeito -----------------------------------------
select lives_ok($$ update conversa set classificacao = 'consultorio' where id = 'c1150000-0000-4000-8000-00000000000b' $$, 'consultório');
select is((select count(*)::integer from familia_elegivel_marketing where id = 'f1150000-0000-4000-8000-00000000000b'), 0, 'consultório sai da view');
update conversa set classificacao = 'candidata' where id = 'c1150000-0000-4000-8000-00000000000b';
select is((select count(*)::integer from familia_elegivel_marketing where id = 'f1150000-0000-4000-8000-00000000000b'), 0, 'candidata sai da view');
update conversa set classificacao = 'outro' where id = 'c1150000-0000-4000-8000-00000000000b';
select is((select count(*)::integer from familia_elegivel_marketing where id = 'f1150000-0000-4000-8000-00000000000b'), 1,
  'outro não é equipe: a família continua na conta (só as seis categorias da coluna saem)');

-- 4. a volta devolve a família às contas ---------------------------------------------------
update conversa set classificacao = 'prestador' where id = 'c1150000-0000-4000-8000-00000000000b';
update conversa set classificacao = 'lead' where id = 'c1150000-0000-4000-8000-00000000000b';
select testes.autenticar_authenticated('a1150000-0000-4000-8000-000000000002', 'aal2');
insert into t_r select 'rel2', api.marketing_relatorio('2041-06-01', '2041-06-30');
select testes.encerrar();
select is((select j #>> '{total,leads}' from t_r where chave = 'rel2'), '3', 'voltar para lead: a família entra de novo na conta');
select is((select count(*)::integer from familia_elegivel_marketing where id = 'f1150000-0000-4000-8000-00000000000b'), 1, 'voltar para lead: e na view');

select * from finish();
rollback;
