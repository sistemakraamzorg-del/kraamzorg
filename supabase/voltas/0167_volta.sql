-- Volta da 0167: tira a chamada de 5 minutos e devolve a espera de 30.
-- Depois da volta, o app precisa voltar à versão em que o follow-up manda os
-- leads do site (sem isso, nenhuma rodada manda a primeira mensagem).

select cron.unschedule('agente_proativos_lead_site')
 where exists (select 1 from cron.job where jobname = 'agente_proativos_lead_site');

update public.parametro
   set valor = pg_catalog.jsonb_set(valor, '{minutos_espera}', '30'::jsonb)
 where chave = 'site_lead';
