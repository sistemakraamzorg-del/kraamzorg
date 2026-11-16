-- =============================================================================
-- supabase/tests/084_etiquetas_coordenacao.sql
--
-- R6c, ação 8 (PRD 7.2 e 13 [v4.8, R6c], O-24). Migration 0084.
-- A coordenação recebe, para as etiquetas do cartão da coluna "Aguardando
-- assinatura e pagamento", SÓ o estado: dois sim ou não por família. Prova:
--   1. A coordenação em AAL2 recebe contrato_assinado e pagamento_confirmado
--      pelos fatos; em AAL1 recebe 42501.
--   2. A função devolve exatamente três colunas (família e os dois estados):
--      nada de valor, forma de pagamento, parcelas, link ou documento.
--   3. Contrato e cobrança seguem fechados à coordenação: select direto
--      devolve zero linha, e a função de status da cobrança recusa.
--   4. Enfermeira e marketing continuam recusados; comercial e financeiro
--      continuam recebendo.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================
begin;
select plan(11);

insert into auth.users (id, email) values
  ('a8400000-0000-4000-8000-000000000001', 'coordenacao.p84@exemplo.invalid'),
  ('a8400000-0000-4000-8000-000000000002', 'comercial.p84@exemplo.invalid'),
  ('a8400000-0000-4000-8000-000000000003', 'enfermeira.p84@exemplo.invalid'),
  ('a8400000-0000-4000-8000-000000000004', 'marketing.p84@exemplo.invalid'),
  ('a8400000-0000-4000-8000-000000000005', 'financeiro.p84@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8400000-0000-4000-8000-000000000001', 'Coordenação Teste 084', 'coordenacao.p84@exemplo.invalid', true),
  ('a8400000-0000-4000-8000-000000000002', 'Comercial Teste 084', 'comercial.p84@exemplo.invalid', true),
  ('a8400000-0000-4000-8000-000000000003', 'Enfermeira Teste 084', 'enfermeira.p84@exemplo.invalid', true),
  ('a8400000-0000-4000-8000-000000000004', 'Marketing Teste 084', 'marketing.p84@exemplo.invalid', true),
  ('a8400000-0000-4000-8000-000000000005', 'Financeiro Teste 084', 'financeiro.p84@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a8400000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a8400000-0000-4000-8000-000000000002', 'comercial'),
  ('a8400000-0000-4000-8000-000000000003', 'enfermeira'),
  ('a8400000-0000-4000-8000-000000000004', 'marketing'),
  ('a8400000-0000-4000-8000-000000000005', 'financeiro');

insert into pacote (id, nome, dias) values ('b8400000-0000-4000-8000-000000000001', 'Pacote Teste 084', 2);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b8400000-0000-4000-8000-000000000002', 'b8400000-0000-4000-8000-000000000001', 100, 6, '2020-01-01');
insert into familia (id, nome_exibicao) values
  ('c8400000-0000-4000-8000-000000000001', 'Família Teste 084 A'),
  ('c8400000-0000-4000-8000-000000000002', 'Família Teste 084 B');
-- A: assinado, cobrança em aberto. B: contrato enviado e ainda não assinado, cobrança paga antes.
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status) values
  ('f8400000-0000-4000-8000-000000000001', 'c8400000-0000-4000-8000-000000000001', 'b8400000-0000-4000-8000-000000000002', 420000, 'teste', 'assinado'),
  ('f8400000-0000-4000-8000-000000000002', 'c8400000-0000-4000-8000-000000000002', 'b8400000-0000-4000-8000-000000000002', 420000, 'teste', 'enviado');
insert into cobranca (id, contrato_id, valor_centavos, vencimento, external_id, status) values
  ('ca840000-0000-4000-8000-000000000001', 'f8400000-0000-4000-8000-000000000001', 420000, current_date + 5, 'p84-cobranca-1', 'aberta'),
  ('ca840000-0000-4000-8000-000000000002', 'f8400000-0000-4000-8000-000000000002', 420000, current_date + 5, 'p84-cobranca-2', 'paga');

-- 1. coordenação: AAL2 recebe o estado pelos fatos, AAL1 é recusada
select testes.autenticar_authenticated('a8400000-0000-4000-8000-000000000001', 'aal2');
select results_eq(
  $$ select contrato_assinado, pagamento_confirmado
       from api.pipeline_pendencias(array['c8400000-0000-4000-8000-000000000001', 'c8400000-0000-4000-8000-000000000002']::uuid[])
      order by familia_id $$,
  $$ values (true, false), (false, true) $$,
  'coordenação em AAL2: assinado sem pagar, e pago antes de assinar');
select is(
  (select count(*)::integer from api.pipeline_pendencias(array[gen_random_uuid()]::uuid[])), 0,
  'família sem contrato não volta');

-- 3. contrato e cobrança continuam fechados à coordenação
select is((select count(*)::integer from contrato), 0, 'coordenação não lê contrato direto');
select is((select count(*)::integer from cobranca), 0, 'coordenação não lê cobrança direto');
select throws_ok($s$ select * from api.status_cobranca('c8400000-0000-4000-8000-000000000001') $s$,
  '42501', null, 'coordenação continua sem a função de status da cobrança');
select testes.encerrar();

select testes.autenticar_authenticated('a8400000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($$ select * from api.pipeline_pendencias(array['c8400000-0000-4000-8000-000000000001']::uuid[]) $$,
  '42501', null, 'coordenação em AAL1 é recusada');
select testes.encerrar();

-- 2. só três colunas: nada além do estado
select is(pg_get_function_result('api.pipeline_pendencias(uuid[])'::regprocedure),
  'TABLE(familia_id uuid, contrato_assinado boolean, pagamento_confirmado boolean)',
  'a função devolve só a família e os dois estados');

-- 4. os outros papéis
select testes.autenticar_authenticated('a8400000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($$ select * from api.pipeline_pendencias(array['c8400000-0000-4000-8000-000000000001']::uuid[]) $$,
  '42501', null, 'enfermeira continua recusada');
select testes.encerrar();
select testes.autenticar_authenticated('a8400000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($$ select * from api.pipeline_pendencias(array['c8400000-0000-4000-8000-000000000001']::uuid[]) $$,
  '42501', null, 'marketing continua recusado');
select testes.encerrar();
select testes.autenticar_authenticated('a8400000-0000-4000-8000-000000000002', 'aal2');
select is((select count(*)::integer from api.pipeline_pendencias(array['c8400000-0000-4000-8000-000000000001']::uuid[])), 1,
  'comercial em AAL2 continua recebendo');
select testes.encerrar();
select testes.autenticar_authenticated('a8400000-0000-4000-8000-000000000005', 'aal2');
select is((select count(*)::integer from api.pipeline_pendencias(array['c8400000-0000-4000-8000-000000000001']::uuid[])), 1,
  'financeiro em AAL2 continua recebendo');
select testes.encerrar();

select * from finish();
rollback;
