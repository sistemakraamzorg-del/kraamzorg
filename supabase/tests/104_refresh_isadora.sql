-- =============================================================================
-- supabase/tests/104_refresh_isadora.sql
--
-- Migration 0104 (Isadora v5, 7.6): agente.reabrir_para_refresh reabre a última
-- fala da família depois de "Devolver à Isadora". Só para n8n_agente; não
-- reabre quando a equipe já respondeu, fora da janela ou com execução viva.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(9);

select is(has_function_privilege('authenticated', 'agente.reabrir_para_refresh(uuid)', 'execute'), false, 'authenticated não reabre');
select is(has_function_privilege('service_role', 'agente.reabrir_para_refresh(uuid)', 'execute'), false, 'service_role não reabre');

create temp table t (chave text, conversa uuid, mensagem uuid) on commit drop;
grant all on t to public;
create function pg_temp.conversa(chave text, jid text, minutos integer) returns void
  language plpgsql as $$
declare v_c uuid; v_m uuid;
begin
  insert into public.conversa (wa_jid, telefone_e164, classificacao, iniciada_por)
  values (jid, '+55119' || substr(regexp_replace(jid, '\D', '', 'g'), 4, 8), 'lead', 'cliente') returning id into v_c;
  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_em)
  values (v_c, 'entrada', 'cliente', 'texto', 'Oi?', now() - make_interval(mins => minutos)) returning id into v_m;
  insert into agente.entrada_processada (mensagem_id, conversa_id, estado) values (v_m, v_c, 'processada');
  insert into agente.execucao_conversa (conversa_id, tentativa_mensagem_id, tentativas) values (v_c, v_m, 2);
  insert into t values (chave, v_c, v_m);
end $$;

select pg_temp.conversa('travada', '5511900009401@s.whatsapp.net', 30);
select pg_temp.conversa('respondida', '5511900009402@s.whatsapp.net', 30);
select pg_temp.conversa('velha', '5511900009403@s.whatsapp.net', 60 * 30);
select pg_temp.conversa('viva', '5511900009404@s.whatsapp.net', 30);
insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_em)
values ((select conversa from t where chave = 'respondida'), 'saida', 'humano', 'texto', 'Já te respondo.', now() - interval '10 minutes');
update agente.execucao_conversa set expira_em = now() + interval '5 minutes' where conversa_id = (select conversa from t where chave = 'viva');

create temp table r (chave text, j jsonb) on commit drop;
grant all on r to public;
set local role n8n_agente;
insert into r select chave, agente.reabrir_para_refresh(conversa) from t;
reset role;

select is((select j ->> 'mensagem_id' from r where chave = 'travada'), (select mensagem::text from t where chave = 'travada'), 'fala da família sem resposta volta como a mensagem a responder');
select ok(not exists (select 1 from agente.entrada_processada p where p.mensagem_id = (select mensagem from t where chave = 'travada') and p.estado = 'processada'), 'a fala deixa de estar processada');
select is((select tentativas from agente.execucao_conversa where conversa_id = (select conversa from t where chave = 'travada')), 0, 'tentativas zeradas');
select is((select j ->> 'motivo' from r where chave = 'respondida'), 'sem_fala_pendente', 'equipe já respondeu: nada reabre');
select is((select j ->> 'motivo' from r where chave = 'velha'), 'fora_da_janela', 'fala fora da janela: nada reabre');
select is((select j ->> 'motivo' from r where chave = 'viva'), 'em_execucao', 'execução viva: nada reabre');
select ok(exists (select 1 from agente.entrada_processada p where p.mensagem_id = (select mensagem from t where chave = 'respondida') and p.estado = 'processada'), 'conversa respondida segue processada');

select * from finish();
rollback;
