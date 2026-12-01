-- =============================================================================
-- supabase/tests/100_lead_site.sql
--
-- Migration 0100_lead_site (PRD D-37, C-53): formulário do site por webhook.
--   1. public.site_lead_receber: só service_role; grava o lead pelo caminho da
--      Isadora (origem escolhida, DPP, canal SITE, reunião desejada); telefone
--      inválido recusado; telefone já conhecido não é sobrescrito; limite por IP.
--   2. agente.leads_site_devidos: sem texto aprovado vira tarefa; aprovado,
--      reserva como "enviando" e devolve o texto com o primeiro nome; quem já
--      escreveu no WhatsApp não recebe.
--   3. agente.fechar_lead_site: janela de horário devolve à fila; outra recusa
--      vira tarefa; envio parado expira em tarefa e nunca volta a ser devido.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;
select plan(20);

select is(has_function_privilege('anon', 'public.site_lead_receber(jsonb, text)', 'execute'), false, 'anon não chama site_lead_receber');
select is(has_function_privilege('authenticated', 'public.site_lead_receber(jsonb, text)', 'execute'), false, 'authenticated não chama site_lead_receber');
select is(has_function_privilege('service_role', 'agente.leads_site_devidos()', 'execute'), false, 'service_role não chama leads_site_devidos');

select is(public.site_lead_receber(('{"nome":"Ana Sintética","whatsapp":"(11) 97777-0001","cidade":"São Paulo","dpp":"' || (current_date + 120)::text || '","origem":"indicacao_obstetra","quer_reuniao":true,"aceita_conteudo":true}')::jsonb, '10.0.0.1') ->> 'situacao', 'ok', 'formulário válido aceito');
select is((select f.origem::text from public.familia f join public.pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977770001'), 'indicacao_obstetra', 'como conheceu vira a origem');
select is((select f.dpp from public.familia f join public.pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977770001'), current_date + 120, 'DPP gravada');
select ok((select o.qualificacao ? 'quer_reuniao_online' from public.oportunidade o join public.pessoa p on p.familia_id = o.familia_id where p.telefone_e164 = '+5511977770001'), 'reunião desejada na oportunidade');
select is((select k.codigo from privado.conversa_origem o join privado.canal_captacao k on k.id = o.canal_id join public.conversa c on c.id = o.conversa_id where c.telefone_e164 = '+5511977770001'), 'SITE', 'atribuído ao canal SITE');

select public.site_lead_receber('{"nome":"Nome Trocado","whatsapp":"11977770001","formulario":"contato","respostas":{"mensagem":"segunda vez"}}', '10.0.0.2');
select is((select count(*)::int from public.evento_familia e join public.pessoa p on p.familia_id = e.familia_id where p.telefone_e164 = '+5511977770001' and e.tipo = 'formulario_site'), 2, 'cada envio, inclusive de telefone conhecido, vai para a linha do tempo');
select ok(exists (select 1 from public.evento_familia e where e.tipo = 'formulario_site' and e.dados -> 'respostas' ->> 'mensagem' = 'segunda vez' and e.dados ->> 'formulario' = 'contato'), 'respostas e nome do formulário guardados');
select is((select p.nome from public.pessoa p where p.telefone_e164 = '+5511977770001'), 'Ana Sintética', 'telefone já conhecido não tem o nome sobrescrito');
select is(public.site_lead_receber('{"nome":"Sem Telefone","whatsapp":"123"}', '10.0.0.3') ->> 'situacao', 'invalido', 'telefone inválido recusado');

select public.site_lead_receber('{"nome":"x","whatsapp":"123"}', '10.0.0.9') from generate_series(1, 5);
select is(public.site_lead_receber('{"nome":"x","whatsapp":"123"}', '10.0.0.9') ->> 'situacao', 'limite', 'limite por IP');

-- 2. primeira mensagem
update privado.site_lead set criado_em = now() - interval '2 hours';
select agente.leads_site_devidos();
select is((select estado from privado.site_lead), 'tarefa', 'sem texto aprovado vira tarefa');
select ok(exists (select 1 from public.tarefa t where t.titulo = 'lead_site_chamar'), 'tarefa do comercial aberta');

update public.mensagem_modelo set status = 'aprovado' where chave = 'isadora_lead_site';
update privado.site_lead set estado = 'aguardando', fechada_em = null, motivo = null;
select alike(agente.leads_site_devidos() -> 'itens' -> 0 ->> 'texto', 'Oi, Ana!%', 'texto aprovado com o primeiro nome');

-- 3. fechamento
select agente.fechar_lead_site((select id from privado.site_lead), false, 'fora_da_janela');
select is((select estado from privado.site_lead), 'aguardando', 'janela de horário devolve à fila');

update privado.site_lead set estado = 'enviando', reservada_em = now() - interval '1 day';
select agente.leads_site_devidos();
select is((select estado from privado.site_lead), 'tarefa', 'envio parado expira em tarefa, sem reenviar');

update privado.site_lead set estado = 'aguardando', fechada_em = null, reservada_em = null;
update public.conversa set ultima_entrada_em = now() where telefone_e164 = '+5511977770001';
select agente.leads_site_devidos();
select is((select estado from privado.site_lead), 'respondeu', 'quem já escreveu no WhatsApp não recebe');

-- [0101] nome que não é nome não entra no texto
update privado.site_lead set estado = 'aguardando', fechada_em = null, reservada_em = null, criado_em = now() - interval '2 hours';
update public.conversa set ultima_entrada_em = null where telefone_e164 = '+5511977770001';
update public.pessoa set nome = 'exemplo.com/kz' where telefone_e164 = '+5511977770001';
select alike(agente.leads_site_devidos() -> 'itens' -> 0 ->> 'texto', 'Oi!%', 'nome com cara de link some da saudação');

select * from finish();
rollback;
