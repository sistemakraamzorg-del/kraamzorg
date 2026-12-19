-- =============================================================================
-- supabase/tests/165_cadencia_manual_em_teste.sql
--
-- Migration 0165 (Camila 19/12, item 2; a Isadora fica em teste): fora da lista de
-- teste, a cadência anda pelo que o comercial manda no WhatsApp, sem envio automático.
--   1. Etapa devida fora da lista nasce cancelada/aguardando_comercial, com tarefa;
--      nenhuma execução fica agendada (nada pode sair sozinho).
--   2. Número da lista de teste: a etapa fica agendada para a Isadora, como hoje.
--   3. O Leo manda a mensagem (saída humana): etapa executada e tarefa concluída.
--   4. Sem cascata: logo depois da etapa 1 a etapa 2 não nasce, mesmo com o dia dela vencido
--      pela última entrada; nasce quando passa o intervalo contado da execução da etapa 1.
--   5. A família responde: a tarefa aberta é cancelada.
--   6. Conversa pausada (o comercial está atendendo): nem etapa nem tarefa; nasce quando a
--      pausa acaba.
--   7. Modo desligado e modo produção: o gatilho não age.
--   8. Volta: sem os gatilhos, a etapa fica agendada como na 0134.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================
begin;
select plan(20);

insert into parametro (chave, valor) values ('agente_modo', '"teste"')
  on conflict (chave) do update set valor = excluded.valor;
insert into parametro (chave, valor) values ('agente_whitelist', '["+5511900016599"]')
  on conflict (chave) do update set valor = excluded.valor;
insert into parametro (chave, valor) values ('agente_cadencia_dias', '[1, 3, 14]')
  on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id in ('followup_d1', 'followup_d3_d14');

insert into familia (id, nome_exibicao) values
  ('a1650000-0000-4000-8000-000000000001', 'Família Teste P165 fora da lista'),
  ('a1650000-0000-4000-8000-000000000002', 'Família Teste P165 na lista');
insert into pessoa (familia_id, papel, nome, telefone_e164) values
  ('a1650000-0000-4000-8000-000000000001', 'mae', 'Gestante P165 Um', '+5511900016501'),
  ('a1650000-0000-4000-8000-000000000002', 'mae', 'Gestante P165 Dois', '+5511900016599');
delete from oportunidade where familia_id in
  ('a1650000-0000-4000-8000-000000000001', 'a1650000-0000-4000-8000-000000000002');
insert into oportunidade (familia_id, pipeline, estagio_p1) values
  ('a1650000-0000-4000-8000-000000000001', 1, 'novo'),
  ('a1650000-0000-4000-8000-000000000002', 1, 'novo');

-- A família escreve (o webhook grava em qualquer modo).
set local role n8n_agente;
create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;
insert into t_r values
  ('fora', agente.registrar_mensagem('5511900016501@s.whatsapp.net', 'entrada', 'cliente', 'Oi, quero saber dos valores', 'texto', 'P165-E1', 'Um', '5511900016501', null, null)),
  ('lista', agente.registrar_mensagem('5511900016599@s.whatsapp.net', 'entrada', 'cliente', 'Oi, quero saber dos valores', 'texto', 'P165-E2', 'Dois', '5511900016599', null, null));
reset role;

create temp table t_c on commit drop as
  select chave, (r ->> 'conversa_id')::uuid as id from t_r;

-- quatro dias de silêncio: a etapa 1 (1 dia) está devida, a 2 (3 dias) também, depois da 1
update conversa set ultima_entrada_em = now() - interval '4 days' where id in (select id from t_c);
select privado.agendar_followup_d1();

-- 1.
select is((select status::text || '/' || motivo_aborto from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and payload ->> 'etapa' = '1'),
  'cancelada/aguardando_comercial', 'fora da lista: etapa 1 espera o comercial');
select is((select count(*)::int from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and status = 'agendada'),
  0, 'fora da lista: nenhuma execução agendada, nada sai sozinho');
select is((select count(*)::int from tarefa
           where payload ->> 'acao' = 'cadencia_manual' and status = 'aberta'
             and payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text),
  1, 'uma tarefa aberta para o comercial');
select is((select titulo from tarefa where payload ->> 'acao' = 'cadencia_manual'
             and payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text),
  'Retorno 1 da cadência: mandar mensagem para Gestante', 'tarefa diz a etapa e o primeiro nome');

-- 2.
select is((select status::text from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'lista')::text and payload ->> 'etapa' = '1'),
  'agendada', 'na lista de teste: a etapa fica para a Isadora');

-- 3. Leo responde pelo celular.
set local role n8n_agente;
select agente.registrar_mensagem('5511900016501@s.whatsapp.net', 'saida', 'humano', 'Oi, aqui é o Leo', 'texto', 'P165-S1', null, '5511900016501', null, null);
reset role;
select is((select status::text from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and payload ->> 'etapa' = '1'),
  'executada', 'mensagem do Leo fecha a etapa 1');
select is((select payload ->> 'por' from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and payload ->> 'etapa' = '1'),
  'comercial', 'e diz que foi o comercial');
select is((select status::text from tarefa where payload ->> 'acao' = 'cadencia_manual'
             and payload ->> 'etapa' = '1' and payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text),
  'concluida', 'tarefa da etapa 1 concluída');

-- 4. Sem cascata: a etapa 2 (dia 3) já venceu pela última entrada (4 dias), mas o intervalo
-- desde a etapa 1 (3 - 1 = 2 dias) ainda não passou.
select privado.agendar_followup_d1();
select is((select count(*)::int from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and payload ->> 'etapa' = '2'),
  0, 'sem cascata: etapa 2 não nasce logo depois da 1');
update automacao_execucao set executada_em = now() - interval '3 days'
 where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and payload ->> 'etapa' = '1';
select privado.agendar_followup_d1();
select is((select status::text || '/' || motivo_aborto from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and payload ->> 'etapa' = '2'),
  'cancelada/aguardando_comercial', 'etapa 2 nasce para o comercial');
select is((select count(*)::int from tarefa where payload ->> 'acao' = 'cadencia_manual' and status = 'aberta'
             and payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text),
  1, 'nova tarefa aberta para a etapa 2');

-- 5. A família responde.
set local role n8n_agente;
select agente.registrar_mensagem('5511900016501@s.whatsapp.net', 'entrada', 'cliente', 'Pode me ligar amanhã?', 'texto', 'P165-E3', 'Um', '5511900016501', null, null);
reset role;
select is((select count(*)::int from tarefa where payload ->> 'acao' = 'cadencia_manual' and status = 'aberta'
             and payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text),
  0, 'resposta da família cancela a tarefa aberta');
select is((select motivo_aborto from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and payload ->> 'etapa' = '2'),
  'familia_respondeu', 'e a etapa fica marcada como respondida');

-- 6. Novo silêncio com a conversa pausada: o comercial está atendendo.
update conversa set ultima_entrada_em = now() - interval '2 days', agente_pausado_ate = now() + interval '1 day'
 where id = (select id from t_c where chave = 'fora');
select privado.agendar_followup_d1();
select is((select count(*)::int from automacao_execucao e join conversa c on c.id = (e.payload ->> 'conversa_id')::uuid
           where c.id = (select id from t_c where chave = 'fora')
             and (e.payload ->> 'ultima_entrada_em')::timestamptz = c.ultima_entrada_em),
  0, 'pausada: nenhuma etapa nasce');
select is((select count(*)::int from tarefa where payload ->> 'acao' = 'cadencia_manual' and status = 'aberta'
             and payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text),
  0, 'pausada: nenhuma tarefa para o comercial');
update conversa set agente_pausado_ate = null where id = (select id from t_c where chave = 'fora');
select privado.agendar_followup_d1();
select is((select e.status::text || '/' || e.motivo_aborto from automacao_execucao e join conversa c on c.id = (e.payload ->> 'conversa_id')::uuid
           where c.id = (select id from t_c where chave = 'fora') and e.payload ->> 'etapa' = '1'
             and (e.payload ->> 'ultima_entrada_em')::timestamptz = c.ultima_entrada_em),
  'cancelada/aguardando_comercial', 'pausa acabou: a etapa 1 nasce para o comercial');

-- 7. Desligado: o gatilho não age.
update parametro set valor = '"desligado"' where chave = 'agente_modo';
insert into automacao_execucao (automacao_id, familia_id, agendada_para, payload, status)
values ('followup_d1', 'a1650000-0000-4000-8000-000000000001', now(),
        jsonb_build_object('conversa_id', (select id from t_c where chave = 'fora'), 'ultima_entrada_em', now(), 'etapa', 1, 'marca', 'desligado'), 'agendada');
select is((select status::text from automacao_execucao where payload ->> 'marca' = 'desligado'),
  'agendada', 'desligado: o gatilho não mexe na etapa');
delete from automacao_execucao where payload ->> 'marca' = 'desligado';

-- Produção: o gatilho não age.
update parametro set valor = '"producao"' where chave = 'agente_modo';
insert into automacao_execucao (automacao_id, familia_id, agendada_para, payload, status)
values ('followup_d1', 'a1650000-0000-4000-8000-000000000001', now(),
        jsonb_build_object('conversa_id', (select id from t_c where chave = 'fora'), 'ultima_entrada_em', now(), 'etapa', 1), 'agendada');
select is((select count(*)::int from automacao_execucao
           where payload ->> 'conversa_id' = (select id from t_c where chave = 'fora')::text and status = 'agendada'),
  1, 'em produção a etapa fica agendada, como antes');

-- 8. Volta (supabase/voltas/0165_volta.sql, sem o begin/commit).
update parametro set valor = '"teste"' where chave = 'agente_modo';
drop trigger if exists cadencia_manual_mensagem on public.mensagem;
drop trigger if exists cadencia_manual_tarefa on public.automacao_execucao;
drop trigger if exists cadencia_manual_antes on public.automacao_execucao;
drop function if exists privado.cadencia_manual_mensagem();
drop function if exists privado.cadencia_manual_tarefa();
drop function if exists privado.cadencia_manual_antes();
drop function if exists privado.cadencia_manual(uuid);
drop index if exists public.tarefa_cadencia_manual_conversa_idx;
drop index if exists public.automacao_execucao_cadencia_conversa_idx;
select is((select count(*)::int from pg_trigger where tgname like 'cadencia_manual%'), 0, 'volta: os gatilhos saem');
insert into automacao_execucao (automacao_id, familia_id, agendada_para, payload, status)
values ('followup_d1', 'a1650000-0000-4000-8000-000000000001', now(),
        jsonb_build_object('conversa_id', (select id from t_c where chave = 'fora'), 'ultima_entrada_em', now(), 'etapa', 1, 'marca', 'volta'), 'agendada');
select is((select status::text from automacao_execucao where payload ->> 'marca' = 'volta'),
  'agendada', 'volta: em teste, a etapa fica agendada como na 0134');

select * from finish();
rollback;
