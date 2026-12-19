-- =============================================================================
-- supabase/tests/167_lead_site_10_minutos.sql
--
-- Migration 0167: o lead do formulário do site vira devido depois de 10 minutos
-- (não 30) e tem chamada própria do pg_cron a cada 5 minutos; follow-up e agenda
-- continuam a cada 30. Só dado sintético, desfeito no rollback.
-- =============================================================================
begin;
select plan(7);

select is((select (valor ->> 'minutos_espera')::int from public.parametro where chave = 'site_lead'), 10, 'espera de 10 minutos');
select is((select (valor ->> 'teto_diario')::int from public.parametro where chave = 'site_lead'), 30, 'teto diário continua 30');
select is((select schedule from cron.job where jobname = 'agente_proativos_lead_site'), '2-59/5 * * * *', 'lead do site a cada 5 minutos, fora dos minutos 0 e 30');
select ok((select command like '%chamar_rota_agente(''proativos''%"tarefa":"lead_site"%' from cron.job where jobname = 'agente_proativos_lead_site'), 'chama a rota dos proativos com a tarefa lead_site');
select is((select schedule from cron.job where jobname = 'agente_proativos_followup'), '*/30 * * * *', 'follow-up continua a cada 30');

select public.site_lead_receber(('{"nome":"Lead Sintética P167","whatsapp":"(11) 97777-1670","cidade":"São Paulo","dpp":"' || (current_date + 120)::text || '","origem":"indicacao_obstetra"}')::jsonb, '10.0.16.7');
update privado.site_lead set criado_em = now() - interval '9 minutes';
select agente.leads_site_devidos();
select is((select l.estado from privado.site_lead l join public.conversa c on c.id = l.conversa_id where c.telefone_e164 = '+5511977771670'), 'aguardando', '9 minutos: ainda espera');

update privado.site_lead set criado_em = now() - interval '11 minutes';
select agente.leads_site_devidos();
select isnt((select l.estado from privado.site_lead l join public.conversa c on c.id = l.conversa_id where c.telefone_e164 = '+5511977771670'), 'aguardando', '11 minutos: sai da espera');

select * from finish();
rollback;
