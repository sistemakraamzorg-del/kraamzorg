-- Volta da 0167: tira a chamada de 5 minutos e devolve a espera de 30.
-- Ordem sem buraco: PRIMEIRO volte o app para a versão em que o follow-up manda
-- os leads do site (20137cc ou anterior); DEPOIS rode esta volta. Na ordem
-- inversa, o app novo fica sem nenhuma rodada que mande a primeira mensagem.

select cron.unschedule('agente_proativos_lead_site')
 where exists (select 1 from cron.job where jobname = 'agente_proativos_lead_site');

update public.parametro
   set valor = pg_catalog.jsonb_set(valor, '{minutos_espera}', '30'::jsonb)
 where chave = 'site_lead';
