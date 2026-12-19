-- 0167: primeira mensagem ao lead do formulário do site (D-37) em até ~15 minutos.
--   1. site_lead.minutos_espera passa de 30 para 10. A espera continua existindo:
--      o formulário abre o WhatsApp com a mensagem pronta e a família pode mandar
--      sozinha nesses minutos.
--   2. Chamada própria do pg_cron só para os leads do site, a cada 5 minutos
--      (2, 7, 12...: fora dos minutos 0 e 30 do follow-up). A rota é a mesma
--      (/api/agente/proativos, tarefa lead_site) e a lista é a mesma
--      (agente.leads_site_devidos): freio, janela, teto diário, uma vez por
--      telefone e modo teste não mudam. A cadência e a agenda seguem a cada 30.
-- Pior caso: 10 min de espera + até 5 min até a próxima chamada.
-- Ordem de publicação: esta migration antes do deploy do app. Com o app antigo,
-- a tarefa lead_site recebe 400 e o follow-up de 30 min continua mandando.
-- Volta: supabase/voltas/0167_volta.sql.

update public.parametro
   set valor = pg_catalog.jsonb_set(valor, '{minutos_espera}', '10'::jsonb)
 where chave = 'site_lead';

select cron.schedule('agente_proativos_lead_site', '2-59/5 * * * *',
                     $$select privado.chamar_rota_agente('proativos', '{"tarefa":"lead_site"}'::jsonb)$$);
