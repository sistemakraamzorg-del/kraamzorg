-- =============================================================================
-- supabase/tests/163_inicio_whatsapp_comercial.sql
--
-- Migration 0163 (Camila 19/12, B5): bloco "WhatsApp do comercial" do Início.
--   * api.whatsapp_comercial: comercial (AAL1) e diretoria (AAL2); financeiro,
--     diretoria sem MFA e anon recusados; período inválido recusado.
--   * contagens: recebidas no período e no anterior, aguardando resposta,
--     sem lead (com primeiro nome e final do telefone, sem conteúdo) e em
--     cadência (execução de follow-up deste silêncio).
-- Período de teste em março de 2020, onde o seed não tem conversa.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(16);

insert into auth.users (id, email) values
  ('a1630000-0000-4000-8000-000000000001', 'dir.p163@exemplo.invalid'),
  ('a1630000-0000-4000-8000-000000000002', 'com.p163@exemplo.invalid'),
  ('a1630000-0000-4000-8000-000000000003', 'fin.p163@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1630000-0000-4000-8000-000000000001', 'Diretoria P163', 'dir.p163@exemplo.invalid', true),
  ('a1630000-0000-4000-8000-000000000002', 'Comercial P163', 'com.p163@exemplo.invalid', true),
  ('a1630000-0000-4000-8000-000000000003', 'Financeiro P163', 'fin.p163@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1630000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1630000-0000-4000-8000-000000000002', 'comercial'),
  ('a1630000-0000-4000-8000-000000000003', 'financeiro');

create temp table t_cad as
select (privado.whatsapp_comercial('2020-03-01T00:00:00-03', '2020-04-01T00:00:00-03',
                                   '2020-02-01T00:00:00-03', '2020-03-01T00:00:00-03') ->> 'em_cadencia')::integer as antes;

insert into familia (id, nome_exibicao) values ('a1630000-0000-4000-8000-0000000000f1', 'Família Teste P163');

-- A: lead com família, duas entradas e uma saída antes da última entrada (aguardando)
-- B: sem família, nao_classificado, uma entrada e resposta depois (sem lead, não aguardando)
-- C: fornecedor (fora do escopo)
-- D: lead com entrada só no período anterior
insert into conversa (id, familia_id, classificacao, telefone_e164, nome_whatsapp, primeira_msg_em, ultima_entrada_em, ultima_saida_em, criado_em) values
  ('a1630000-0000-4000-8000-00000000000a', 'a1630000-0000-4000-8000-0000000000f1', 'lead', '+5511900001630', 'Ana Lima',
   '2020-03-09T10:00:00-03', '2020-03-10T12:00:00-03', '2020-03-10T11:00:00-03', '2020-03-09T10:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000b', null, 'nao_classificado', '+5511900001631', 'Maria Souza',
   '2020-03-15T09:00:00-03', '2020-03-15T09:00:00-03', '2020-03-15T09:30:00-03', '2020-03-15T09:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000c', null, 'fornecedor', '+5511900001632', 'Loja Teste',
   '2020-03-16T09:00:00-03', '2020-03-16T09:00:00-03', null, '2020-03-16T09:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000d', null, 'lead', '+5511900001633', 'Joana Reis',
   '2020-02-10T09:00:00-03', '2020-02-10T09:00:00-03', null, '2020-02-10T09:00:00-03');

insert into mensagem (conversa_id, direcao, enviado_por, conteudo, enviada_em) values
  ('a1630000-0000-4000-8000-00000000000a', 'entrada', 'cliente', 'Oi', '2020-03-09T10:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000a', 'saida',   'humano',  'Olá', '2020-03-10T11:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000a', 'entrada', 'cliente', 'Tudo bem?', '2020-03-10T12:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000b', 'entrada', 'cliente', 'Oi', '2020-03-15T09:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000b', 'saida',   'ia',      'Olá', '2020-03-15T09:30:00-03'),
  ('a1630000-0000-4000-8000-00000000000c', 'entrada', 'cliente', 'Orçamento', '2020-03-16T09:00:00-03'),
  ('a1630000-0000-4000-8000-00000000000d', 'entrada', 'cliente', 'Oi', '2020-02-10T09:00:00-03');

-- cadência: A tem retorno executado neste silêncio; D só um de silêncio antigo; A também um cancelado
insert into automacao_execucao (automacao_id, familia_id, agendada_para, status, payload) values
  ('followup_d1', 'a1630000-0000-4000-8000-0000000000f1', now(), 'executada',
   jsonb_build_object('conversa_id', 'a1630000-0000-4000-8000-00000000000a', 'ultima_entrada_em', '2020-03-10T12:00:00-03'::timestamptz, 'etapa', 1)),
  ('followup_d3_d14', 'a1630000-0000-4000-8000-0000000000f1', now(), 'cancelada',
   jsonb_build_object('conversa_id', 'a1630000-0000-4000-8000-00000000000a', 'ultima_entrada_em', '2020-03-10T12:00:00-03'::timestamptz, 'etapa', 2)),
  ('followup_d1', null, now(), 'executada',
   jsonb_build_object('conversa_id', 'a1630000-0000-4000-8000-00000000000d', 'ultima_entrada_em', '2020-01-01T09:00:00-03'::timestamptz, 'etapa', 1));

-- --- papéis -----------------------------------------------------------------
select testes.autenticar_anon();
select throws_ok(
  $$ select api.whatsapp_comercial('2020-03-01T00:00:00-03', '2020-04-01T00:00:00-03', '2020-02-01T00:00:00-03', '2020-03-01T00:00:00-03') $$,
  '42501', null, 'anon não chama api.whatsapp_comercial');
select testes.encerrar();

select testes.autenticar_authenticated('a1630000-0000-4000-8000-000000000003', 'aal2');
select throws_ok(
  $$ select api.whatsapp_comercial('2020-03-01T00:00:00-03', '2020-04-01T00:00:00-03', '2020-02-01T00:00:00-03', '2020-03-01T00:00:00-03') $$,
  '42501', null, 'financeiro é recusado');
select testes.encerrar();

select testes.autenticar_authenticated('a1630000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $$ select api.whatsapp_comercial('2020-03-01T00:00:00-03', '2020-04-01T00:00:00-03', '2020-02-01T00:00:00-03', '2020-03-01T00:00:00-03') $$,
  '42501', null, 'diretoria sem MFA é recusada');
select testes.encerrar();

select testes.autenticar_authenticated('a1630000-0000-4000-8000-000000000001', 'aal2');
select lives_ok(
  $$ select api.whatsapp_comercial('2020-03-01T00:00:00-03', '2020-04-01T00:00:00-03', '2020-02-01T00:00:00-03', '2020-03-01T00:00:00-03') $$,
  'diretoria com MFA lê');
select testes.encerrar();

select testes.autenticar_authenticated('a1630000-0000-4000-8000-000000000002', 'aal1');
select throws_ok(
  $$ select api.whatsapp_comercial('2020-04-01T00:00:00-03', '2020-03-01T00:00:00-03', '2020-02-01T00:00:00-03', '2020-03-01T00:00:00-03') $$,
  '22023', null, 'período invertido é recusado');
select throws_ok(
  $$ select api.whatsapp_comercial('2018-01-01T00:00:00-03', '2020-04-01T00:00:00-03', '2017-01-01T00:00:00-03', '2018-01-01T00:00:00-03') $$,
  '22023', null, 'período acima de 400 dias é recusado');

create temp table t_r as
select api.whatsapp_comercial('2020-03-01T00:00:00-03', '2020-04-01T00:00:00-03',
                              '2020-02-01T00:00:00-03', '2020-03-01T00:00:00-03') as r;
select testes.encerrar();

-- --- contagens --------------------------------------------------------------
select is((select (r ->> 'recebidas')::integer from t_r), 3, 'recebidas: entradas das conversas comerciais no período (fornecedor fora)');
select is((select (r ->> 'recebidas_anterior')::integer from t_r), 1, 'recebidas no período anterior');
select is((select (r ->> 'aguardando')::integer from t_r), 1, 'aguardando: só a conversa cuja última mensagem é da família');
select is((select (r ->> 'sem_lead')::integer from t_r), 1, 'sem lead: conversa sem família começada no período (fornecedor e anterior fora)');
select is((select r -> 'sem_lead_lista' -> 0 ->> 'conversa_id' from t_r), 'a1630000-0000-4000-8000-00000000000b', 'lista sem lead traz a conversa');
select is((select r -> 'sem_lead_lista' -> 0 ->> 'primeiro_nome' from t_r), 'Maria', 'lista sem lead: só o primeiro nome');
select is((select r -> 'sem_lead_lista' -> 0 ->> 'final_telefone' from t_r), '1631', 'lista sem lead: só os 4 últimos dígitos');
select is(
  (select pg_catalog.array_agg(k order by k) from t_r, jsonb_object_keys(r -> 'sem_lead_lista' -> 0) k),
  array['conversa_id', 'final_telefone', 'primeiro_nome', 'ultima_entrada_em'],
  'lista sem lead não leva telefone inteiro nem conteúdo');
select is((select (r ->> 'em_cadencia')::integer from t_r) - (select antes from t_cad), 1,
  'em cadência: só a execução deste silêncio conta (cancelada e silêncio antigo fora)');
select ok(
  (select r::text not like '%Tudo bem%' and r::text not like '%Orçamento%' and r::text not like '%900001631%' from t_r),
  'nenhum conteúdo de mensagem nem telefone inteiro no retorno');

select * from finish();
rollback;
