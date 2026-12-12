-- =============================================================================
-- supabase/tests/108_leitura_etapa.sql
--
-- Migration 0108 (PRD D-39, item 1): etapa por leitura da conversa.
-- Lista de etapas respeitada, etapas de fato recusadas, só para frente, etapa
-- movida pela equipe não volta, transição não automática só pela leitura,
-- nenhuma mensagem criada, dry run sem escrita e funções só para n8n_agente.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(42);

-- grants ----------------------------------------------------------------------
select is(has_function_privilege('n8n_agente', 'agente.conversas_para_leitura(integer, boolean, uuid)', 'execute'), true, 'n8n_agente lista');
select is(has_function_privilege('n8n_agente', 'agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean)', 'execute'), true, 'n8n_agente aplica');
select is(has_function_privilege('authenticated', 'agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean)', 'execute'), false, 'authenticated não aplica');
select is(has_function_privilege('service_role', 'agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean)', 'execute'), false, 'service_role não aplica');
select is(has_function_privilege('n8n_agente', 'privado.transicionar_por_leitura(privado.maquina_estado, uuid, text, text)', 'execute'), false, 'n8n_agente não chama o passo direto');
select is(has_table_privilege('n8n_agente', 'privado.leitura_autorizacao', 'insert'), false, 'n8n_agente não grava autorização');

-- cenário -----------------------------------------------------------------------
update parametro set valor = '"producao"' where chave = 'agente_modo';
update parametro set valor = '"nativo"' where chave = 'agente_motor';
update parametro set valor = jsonb_set(valor, '{ativo}', 'true') where chave = 'agente_leitura_etapa';

create temp table t (chave text, conversa uuid, familia uuid, op uuid) on commit drop;
grant all on t to public;
create function pg_temp.cenario(chave text, caminho text[]) returns void
  language plpgsql as $$
declare v_f uuid; v_c uuid; v_o uuid; v_p text;
begin
  insert into public.familia (nome_exibicao) values ('Família Teste ' || chave) returning id into v_f;
  insert into public.conversa (wa_jid, telefone_e164, classificacao, iniciada_por, familia_id)
  values ('55119' || lpad((abs(hashtext(chave)) % 100000000)::text, 8, '0') || '@s.whatsapp.net',
          '+55119' || lpad((abs(hashtext(chave)) % 100000000)::text, 8, '0'), 'lead', 'cliente', v_f)
  returning id into v_c;
  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo)
  values (v_c, 'entrada', 'cliente', 'texto', 'Oi, quero saber mais.');
  insert into public.oportunidade (familia_id, pipeline, estagio_p1) values (v_f, 1, 'novo') returning id into v_o;
  foreach v_p in array caminho loop
    perform privado.transicionar('p1', v_o, v_p, 'teste');
  end loop;
  insert into t values (chave, v_c, v_f, v_o);
end $$;

select pg_temp.cenario('novo', '{}');
select pg_temp.cenario('salto', '{}');
select pg_temp.cenario('fato', '{}');
select pg_temp.cenario('volta', '{em_conversa_ia,qualificado}');
select pg_temp.cenario('equipe', '{em_conversa_ia,qualificado}');
select pg_temp.cenario('lateral', '{em_conversa_ia}');
select pg_temp.cenario('fraca', '{}');
select pg_temp.cenario('reuniao', '{em_conversa_ia,qualificado,sessao_venda_agendada}');
select pg_temp.cenario('dry', '{}');
-- a equipe moveu por último (evento com sistema = false)
insert into public.evento_familia (familia_id, tipo, titulo, dados)
select familia, 'estagio', 'em_conversa_ia → qualificado',
       jsonb_build_object('maquina', 'p1', 'entidade_id', op, 'de', 'em_conversa_ia', 'para', 'qualificado', 'sistema', false)
from t where chave = 'equipe';
insert into public.sessao_venda (familia_id, status, agendada_para)
select familia, 'agendada', now() + interval '1 day' from t where chave = 'reuniao';

-- P2: proposta registrada (no teste, a autorização faz as vezes do comercial)
select pg_temp.cenario('p2', '{em_conversa_ia,qualificado}');
select pg_temp.cenario('p2_pausa', '{em_conversa_ia,qualificado}');
insert into privado.leitura_autorizacao (transacao, maquina, entidade_id, para)
select txid_current(), 'p2', op, 'proposta_enviada' from t where chave in ('p2', 'p2_pausa');
select privado.transicionar('p2', op, 'proposta_enviada', 'teste') from t where chave in ('p2', 'p2_pausa');
select privado.transicionar('p2', op, 'intercorrencia', 'teste') from t where chave = 'p2_pausa';

create temp table r (chave text, j jsonb) on commit drop;
grant all on r to public;
create temp table antes (tabela text, n bigint) on commit drop;
grant all on antes to public;
insert into antes values
  ('mensagem', (select count(*) from public.mensagem)),
  ('automacao_execucao', (select count(*) from public.automacao_execucao)),
  ('handoff', (select count(*) from public.handoff)),
  ('tarefa', (select count(*) from public.tarefa)),
  ('notificacao', (select count(*) from public.notificacao));

-- lista ------------------------------------------------------------------------
set local role n8n_agente;
insert into r select 'lista', agente.conversas_para_leitura(100, false, null);
reset role;
select ok((select j -> 'itens' from r where chave = 'lista') @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t where chave = 'novo'), 'etapa_atual', 'novo')),
          'conversa com mensagem nova entra na lista, com a etapa atual');
select ok(not ((select j -> 'config' -> 'etapas_permitidas' -> 'p1' from r where chave = 'lista') ? 'fora_de_cobertura'), 'fora_de_cobertura nunca está na lista efetiva');

-- dry run: propõe sem escrever --------------------------------------------------
set local role n8n_agente;
insert into r select 'dry', agente.aplicar_leitura_etapa((select conversa from t where chave = 'dry'), 'qualificado', 'dados_informados', 'alta', now(), false);
reset role;
select is((select j ->> 'proposta' from r where chave = 'dry'), 'true', 'dry run propõe');
select is((select j -> 'caminho' from r where chave = 'dry'), '["em_conversa_ia", "qualificado"]'::jsonb, 'dry run devolve o caminho');
select is((select estagio_p1::text from public.oportunidade where id = (select op from t where chave = 'dry')), 'novo', 'dry run não move');
select ok(not exists (select 1 from agente.leitura_etapa where conversa_id = (select conversa from t where chave = 'dry')), 'dry run não grava marca');

-- aplica: caminho de vários passos, com transição não automática -----------------
set local role n8n_agente;
insert into r select 'novo', agente.aplicar_leitura_etapa((select conversa from t where chave = 'novo'), 'qualificado', 'dados_informados', 'alta', now(), true);
insert into r select 'salto', agente.aplicar_leitura_etapa((select conversa from t where chave = 'salto'), 'nao_qualificado', 'fora_do_perfil', 'alta', now(), true);
reset role;
select is((select estagio_p1::text from public.oportunidade where id = (select op from t where chave = 'novo')), 'qualificado', 'novo anda até qualificado pelo caminho');
select is((select count(*)::int from public.evento_familia e where e.dados ->> 'entidade_id' = (select op::text from t where chave = 'novo')
            and e.dados ->> 'motivo' = 'leitura_isadora:dados_informados'), 2, 'cada passo na linha do tempo com o código do motivo');
select is((select count(*)::int from public.log_auditoria a where a.acao = 'transicao' and a.entidade_id = (select op::text from t where chave = 'novo')
            and a.origem = 'leitura_isadora'), 2, 'log_auditoria com origem leitura_isadora');
select is((select estagio_p1::text from public.oportunidade where id = (select op from t where chave = 'salto')), 'nao_qualificado', 'transição não automática passa pela leitura');
select is((select count(*)::int from privado.leitura_autorizacao), 0, 'a autorização é consumida');
select ok(exists (select 1 from agente.leitura_etapa where conversa_id = (select conversa from t where chave = 'novo') and resultado = 'movida:qualificado'), 'marca de leitura gravada');
select throws_ok($$ select privado.transicionar('p1', (select op from t where chave = 'lateral'), 'nao_qualificado', 'x') $$,
                 '42501', null, 'sem a leitura, o sistema segue sem mover para transição não automática');

-- recusas -----------------------------------------------------------------------
set local role n8n_agente;
insert into r select 'fato_ganho', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fato'), 'ganho', 'fato_sem_registro', 'alta', now(), true);
insert into r select 'fato_fora', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fato'), 'fora_de_cobertura', 'fora_do_perfil', 'alta', now(), true);
insert into r select 'fato_proposta', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fato'), 'proposta_enviada', 'negociando_proposta', 'alta', now(), true);
insert into r select 'volta', agente.aplicar_leitura_etapa((select conversa from t where chave = 'volta'), 'em_conversa_ia', 'voltou_a_conversar', 'alta', now(), true);
insert into r select 'equipe', agente.aplicar_leitura_etapa((select conversa from t where chave = 'equipe'), 'perdido', 'sem_interesse', 'alta', now(), true);
insert into r select 'equipe_frente', agente.aplicar_leitura_etapa((select conversa from t where chave = 'equipe'), 'sessao_venda_agendada', 'reuniao_marcada', 'alta', now(), true);
insert into r select 'lateral', agente.aplicar_leitura_etapa((select conversa from t where chave = 'lateral'), 'perdido', 'fechou_com_outro', 'alta', now(), true);
insert into r select 'fraca', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fraca'), 'qualificado', 'dados_informados', 'media', now(), true);
insert into r select 'reuniao', agente.aplicar_leitura_etapa((select conversa from t where chave = 'reuniao'), 'sessao_venda_realizada', 'reuniao_realizada', 'alta', now(), true);
insert into r select 'motivo', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fraca'), 'qualificado', 'Maria disse que sim', 'alta', now(), true);
reset role;
select is((select j ->> 'motivo' from r where chave = 'fato_ganho'), 'etapa_fora_da_lista', 'ganho é fato: recusado');
select is((select j ->> 'motivo' from r where chave = 'fato_fora'), 'etapa_fora_da_lista', 'fora_de_cobertura recusada');
select is((select j ->> 'motivo' from r where chave = 'fato_proposta'), 'etapa_fora_da_lista', 'proposta_enviada recusada');
select is((select estagio_p1::text from public.oportunidade where id = (select op from t where chave = 'fato')), 'novo', 'nada mudou com fato');
select is((select j ->> 'motivo' from r where chave = 'volta'), 'nao_volta', 'nunca volta no caminho principal');
select is((select j ->> 'motivo' from r where chave = 'equipe'), 'etapa_da_equipe', 'etapa da equipe não sai para o lado');
select is((select estagio_p1::text from public.oportunidade where id = (select op from t where chave = 'equipe')), 'sessao_venda_agendada', 'etapa da equipe só anda para frente');
select is((select estagio_p1::text from public.oportunidade where id = (select op from t where chave = 'lateral')), 'perdido', 'saída lateral para perdido quando o sistema moveu');
select is((select j ->> 'motivo' from r where chave = 'fraca'), 'confianca_baixa', 'confiança abaixo da mínima não move');
select is((select j ->> 'motivo' from r where chave = 'reuniao'), 'reuniao_registrada', 'reunião registrada agendada: quem marca realizada é o desfecho');
select is((select j ->> 'erro' from r where chave = 'motivo'), 'motivo_invalido', 'motivo fora da lista fechada (texto livre) é recusado');

-- P2 ----------------------------------------------------------------------------
set local role n8n_agente;
insert into r select 'p2', agente.aplicar_leitura_etapa((select conversa from t where chave = 'p2'), 'em_negociacao', 'negociando_proposta', 'alta', now(), true);
insert into r select 'p2_pausa', agente.aplicar_leitura_etapa((select conversa from t where chave = 'p2_pausa'), 'em_negociacao', 'negociando_proposta', 'alta', now(), true);
reset role;
select is((select estagio_p2::text from public.oportunidade where id = (select op from t where chave = 'p2')), 'em_negociacao', 'P2: proposta_enviada anda para em_negociacao (não automática, pela leitura)');
select is((select j ->> 'motivo' from r where chave = 'p2_pausa'), 'sem_caminho', 'P2: a leitura nunca tira de intercorrencia');
select is((select estagio_p2::text from public.oportunidade where id = (select op from t where chave = 'p2_pausa')), 'intercorrencia', 'P2: intercorrencia fica');

-- o teto vence o parâmetro; o parâmetro restringe ---------------------------------
update parametro set valor = jsonb_set(valor, '{etapas_permitidas,p1}', '["em_conversa_ia", "qualificado", "ganho", "fora_de_cobertura"]')
 where chave = 'agente_leitura_etapa';
set local role n8n_agente;
insert into r select 'teto_lista', agente.conversas_para_leitura(100, false, null);
insert into r select 'teto_fora', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fato'), 'fora_de_cobertura', 'fora_do_perfil', 'alta', now(), true);
insert into r select 'restrito', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fato'), 'perdido', 'sem_interesse', 'alta', now(), true);
reset role;
select is((select j -> 'config' -> 'etapas_permitidas' -> 'p1' from r where chave = 'teto_lista'), '["em_conversa_ia", "qualificado"]'::jsonb, 'ganho e fora_de_cobertura no parâmetro são cortados pelo teto');
select is((select j ->> 'motivo' from r where chave = 'teto_fora'), 'etapa_fora_da_lista', 'fora_de_cobertura no parâmetro continua recusada');
select is((select j ->> 'motivo' from r where chave = 'restrito'), 'etapa_fora_da_lista', 'perdido fora do parâmetro é recusado');

-- nenhuma mensagem, nenhuma execução de envio, transferência, tarefa ou aviso -----
select is((select count(*) from public.mensagem), (select n from antes where tabela = 'mensagem'), 'a leitura não cria mensagem');
select ok((select count(*) from public.automacao_execucao) = (select n from antes where tabela = 'automacao_execucao')
          and (select count(*) from public.handoff) = (select n from antes where tabela = 'handoff')
          and (select count(*) from public.tarefa) = (select n from antes where tabela = 'tarefa')
          and (select count(*) from public.notificacao) = (select n from antes where tabela = 'notificacao'),
          'a leitura não cria execução de automação, transferência, tarefa nem notificação');

-- lista sem o que já foi lido; desligada não lista -------------------------------
set local role n8n_agente;
insert into r select 'lista2', agente.conversas_para_leitura(100, false, null);
reset role;
select ok(not ((select j -> 'itens' from r where chave = 'lista2') @> jsonb_build_array(jsonb_build_object('conversa_id', (select conversa from t where chave = 'novo')))),
          'conversa lida sem mensagem nova sai da lista');
update parametro set valor = '"desligado"' where chave = 'agente_modo';
set local role n8n_agente;
insert into r select 'desligado', agente.conversas_para_leitura(100, false, null);
insert into r select 'desligado_aplica', agente.aplicar_leitura_etapa((select conversa from t where chave = 'fraca'), 'qualificado', 'dados_informados', 'alta', now(), true);
insert into r select 'desligado_backfill', agente.conversas_para_leitura(100, true, null);
reset role;
select is((select j -> 'itens' from r where chave = 'desligado'), '[]'::jsonb, 'modo desligado: leitura contínua não lista');
select is((select j ->> 'erro' from r where chave = 'desligado_aplica'), 'leitura_desligada', 'modo desligado: não aplica');
select ok(jsonb_array_length((select j -> 'itens' from r where chave = 'desligado_backfill')) > 0, 'backfill lista mesmo desligado, para o dry run');

select * from finish();
rollback;
