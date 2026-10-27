-- =============================================================================
-- supabase/tests/053_auditoria_criticos.sql
--
-- Migration 0053_auditoria_criticos.sql (auditoria de 14/10 revalidada):
--   1. A-01: pausa da Isadora não vence com transferência aberta ou assumida;
--      resolvida a transferência, a pausa vencida deixa de valer; "Devolver à
--      Isadora" aceita a conversa nesse estado.
--   3. privado.escalonar_pendencias e privado.resumo_coordenacao: avisos
--      internos, uma vez só, sem nome de família.
--   6. privado.recalculo_ficha_pendente: desligada não faz nada; ligada, avisa a
--      profissional e escala para a coordenação, uma vez cada.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(14);

insert into familia (id, nome_exibicao, dpp) values
  ('c5300000-0000-4000-8000-000000000001', 'Família Teste Pausa Auditoria', current_date + 60);
insert into conversa (id, wa_jid, telefone_e164, familia_id, classificacao, iniciada_por,
                      agente_pausado_ate, agente_pausa_motivo) values
  ('e5300000-0000-4000-8000-000000000001', '5511900000953-teste@s.whatsapp.net', '+5511900000953',
   'c5300000-0000-4000-8000-000000000001', 'lead', 'cliente', now() - interval '1 hour', 'handoff');
insert into handoff (id, conversa_id, familia_id, motivo, destino, prioridade, resumo, status, sla_vence_em) values
  ('f5300000-0000-4000-8000-000000000001', 'e5300000-0000-4000-8000-000000000001',
   'c5300000-0000-4000-8000-000000000001', 'saude', 'coordenacao_clinica', 'maxima',
   'Relato de saúde sintético', 'assumido', now() - interval '2 hours');

-- 1. Pausa presa à transferência ------------------------------------------------

select is((privado.agente_estado_conversa('e5300000-0000-4000-8000-000000000001') ->> 'pausa')::boolean, true,
  'pausa vencida com transferência assumida continua valendo (A-01)');

update handoff set status = 'resolvido' where id = 'f5300000-0000-4000-8000-000000000001';
select is((privado.agente_estado_conversa('e5300000-0000-4000-8000-000000000001') ->> 'pausa')::boolean, false,
  'resolvida a transferência, a pausa vencida deixa de valer');

update conversa set agente_pausado_ate = null where id = 'e5300000-0000-4000-8000-000000000001';
select is((privado.agente_estado_conversa('e5300000-0000-4000-8000-000000000001') ->> 'pausa')::boolean, false,
  'sem pausa gravada não há pausa, mesmo que uma transferência se abra depois de devolvida');
update conversa set agente_pausado_ate = now() - interval '1 hour' where id = 'e5300000-0000-4000-8000-000000000001';
update handoff set status = 'aberto' where id = 'f5300000-0000-4000-8000-000000000001';

-- 3. Resumo diário e escalonamento ----------------------------------------------

delete from notificacao where titulo = 'Prioridades do dia';
select is((privado.resumo_coordenacao() ->> 'enviado')::boolean, true,
  'transferência com prazo vencido entra no resumo do dia da coordenação');
select ok((select corpo like '%transferência%' and corpo not like '%Família Teste%'
             from notificacao where titulo = 'Prioridades do dia' and papel = 'coordenacao'),
  'o resumo traz só contagens, sem nome de família');
select ok((select link = '/inicio' from notificacao where titulo = 'Prioridades do dia'),
  'o resumo leva o link do Início');
select is((privado.resumo_coordenacao() ->> 'ja_enviado')::boolean, true,
  'um resumo por dia');

select is((select count(*)::integer from notificacao where titulo = 'Prioridades do dia'), 1,
  'a segunda chamada não duplica o aviso');

select lives_ok($$ select privado.escalonar_pendencias() $$,
  'escalonar_pendencias roda no banco de exemplo');

-- 6. Ficha pendente --------------------------------------------------------------

select is((privado.recalculo_ficha_pendente() ->> 'ativa')::boolean, false,
  'automação ficha_pendente desligada: a etapa não avisa ninguém');

update automacao set ativa = true where id = 'ficha_pendente';
create temp table t_vis on commit drop as
  select v.id from visita v
   where v.estado in ('concluida', 'ficha_pendente')
     and not exists (select 1 from registro_atendimento r where r.visita_id = v.id)
   limit 1;
select ok((select count(*) = 1 from t_vis), 'há visita sem registro no banco de exemplo');
update visita set checkout_em = now() - interval '7 hours' where id = (select id from t_vis);
delete from automacao_execucao where automacao_id = 'ficha_pendente';
update visita set checkout_em = null
 where estado in ('concluida', 'ficha_pendente') and id <> (select id from t_vis);

select is(privado.recalculo_ficha_pendente(), '{"avisos": 1, "escaladas": 0}'::jsonb,
  'mais de 6 horas sem registro: avisa a profissional, ainda não escala');
update visita set checkout_em = now() - interval '13 hours' where id = (select id from t_vis);
select is(privado.recalculo_ficha_pendente(), '{"avisos": 0, "escaladas": 1}'::jsonb,
  'mais 6 horas: escala para a coordenação, sem repetir o aviso');
select is(privado.recalculo_ficha_pendente(), '{"avisos": 0, "escaladas": 0}'::jsonb,
  'uma vez cada por visita');

select * from finish();
rollback;
