-- =============================================================================
-- supabase/tests/162_lead_manual_vira_lead.sql
--
-- Migration 0162 (Camila 19/12, itens 2 e 4): conversa ligada a uma família com
-- oportunidade aberta (lead cadastrado à mão, mensagem aberta pelo Leo no
-- celular) nasce 'lead', não 'nao_classificado'. Só a cadência olha 'lead'.
--   1. registrar_mensagem de saída humana para o telefone de um lead manual: lead.
--   2. Família sem oportunidade aberta (perdida): continua nao_classificado.
--   3. Oportunidade criada DEPOIS da conversa ligada: a conversa vira lead.
--   4. Quem já foi classificada à mão (cliente, enfermeira) não é mexida.
--   5. Backfill da migration é idempotente (rodar de novo não muda nada).
-- Só dado sintético, desfeito no rollback.
-- =============================================================================
begin;
select plan(8);

update parametro set valor = '"producao"' where chave = 'agente_modo';

insert into familia (id, nome_exibicao) values
  ('a1620000-0000-4000-8000-000000000001', 'Família Teste P162 lead aberto'),
  ('a1620000-0000-4000-8000-000000000002', 'Família Teste P162 perdida'),
  ('a1620000-0000-4000-8000-000000000003', 'Família Teste P162 oportunidade depois');
insert into pessoa (familia_id, papel, nome, telefone_e164) values
  ('a1620000-0000-4000-8000-000000000001', 'mae', 'Gestante P162 1', '+5511900016201'),
  ('a1620000-0000-4000-8000-000000000002', 'mae', 'Gestante P162 2', '+5511900016202'),
  ('a1620000-0000-4000-8000-000000000003', 'mae', 'Gestante P162 3', '+5511900016203');
delete from oportunidade where familia_id in
  ('a1620000-0000-4000-8000-000000000001', 'a1620000-0000-4000-8000-000000000002', 'a1620000-0000-4000-8000-000000000003');
insert into oportunidade (familia_id, pipeline, estagio_p1) values
  ('a1620000-0000-4000-8000-000000000001', 1, 'novo'),
  ('a1620000-0000-4000-8000-000000000002', 1, 'perdido');

-- 1 e 2. Leo abre a conversa pelo celular (saída humana), como o webhook registra.
set local role n8n_agente;
create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;
insert into t_r values
  ('lead', agente.registrar_mensagem('5511900016201@s.whatsapp.net', 'saida', 'humano', 'Oi, aqui é o Leo', 'texto', 'P162-S1', null, '5511900016201', null, null)),
  ('perdida', agente.registrar_mensagem('5511900016202@s.whatsapp.net', 'saida', 'humano', 'Oi, aqui é o Leo', 'texto', 'P162-S2', null, '5511900016202', null, null)),
  ('depois', agente.registrar_mensagem('5511900016203@s.whatsapp.net', 'saida', 'humano', 'Oi, aqui é o Leo', 'texto', 'P162-S3', null, '5511900016203', null, null));
reset role;

select is((select classificacao::text from conversa where id = (select (r ->> 'conversa_id')::uuid from t_r where chave = 'lead')),
  'lead', 'conversa aberta pelo Leo para lead manual com oportunidade aberta nasce lead');
select is((select familia_id from conversa where id = (select (r ->> 'conversa_id')::uuid from t_r where chave = 'lead')),
  'a1620000-0000-4000-8000-000000000001'::uuid, 'e foi ligada à família pelo telefone');
select is((select classificacao::text from conversa where id = (select (r ->> 'conversa_id')::uuid from t_r where chave = 'perdida')),
  'nao_classificado', 'família com oportunidade perdida não vira lead');

-- 3. A oportunidade aparece depois de a conversa já estar ligada.
select is((select classificacao::text from conversa where id = (select (r ->> 'conversa_id')::uuid from t_r where chave = 'depois')),
  'nao_classificado', 'sem oportunidade ainda: nao_classificado');
insert into oportunidade (familia_id, pipeline, estagio_p1) values ('a1620000-0000-4000-8000-000000000003', 1, 'novo');
select is((select classificacao::text from conversa where id = (select (r ->> 'conversa_id')::uuid from t_r where chave = 'depois')),
  'lead', 'oportunidade aberta criada depois transforma a conversa ligada em lead');

-- 4. Classificação feita à mão não é sobrescrita.
update conversa set classificacao = 'cliente' where id = (select (r ->> 'conversa_id')::uuid from t_r where chave = 'lead');
insert into oportunidade (familia_id, pipeline, estagio_p1) values ('a1620000-0000-4000-8000-000000000001', 1, 'novo') on conflict do nothing;
select is((select classificacao::text from conversa where id = (select (r ->> 'conversa_id')::uuid from t_r where chave = 'lead')),
  'cliente', 'cliente continua cliente');

-- 5. Backfill idempotente: rodar de novo não muda nenhuma linha.
select is((select count(*)::int from conversa c where c.classificacao = 'nao_classificado' and c.familia_id is not null
  and privado.familia_tem_oportunidade_aberta(c.familia_id)), 0, 'nenhuma conversa ligada com oportunidade aberta ficou nao_classificado');
select is(privado.conversas_virar_lead(), 0, 'backfill de novo não altera nada (idempotente)');

select * from finish();
rollback;
