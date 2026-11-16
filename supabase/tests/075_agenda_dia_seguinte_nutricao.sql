-- =============================================================================
-- supabase/tests/075_agenda_dia_seguinte_nutricao.sql
--
-- Migration 0075_agenda_dia_seguinte_nutricao (Revisão 2 da interface, 10/11;
-- PRD v4.8, D-22 e D-23):
--   1. Parâmetros agenda_antecedencia_dias (mínimo 1) e agenda_hora_minima,
--      com trava no banco.
--   2. Dia seguinte e hora mínima: privado.agenda_inicio_permitido, com a
--      virada do dia em America/Sao_Paulo; opções para hoje ou antes da hora
--      mínima recusadas na gravação e na validação.
--   3. Aviso à coordenadora da reunião confirmada pela Isadora: telefone
--      vazio não quebra; texto sem nome e sem dado clínico.
--   4. Nutrição como destino padrão: sem_interesse leva a nutricao,
--      fechou_com_outro leva a perdido, nada leva a nao_qualificado sem
--      usuário.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- ESCRITO, NÃO RODADO: esta sessão não pôde subir o Postgres local.
-- =============================================================================

begin;

select plan(64);

-- -----------------------------------------------------------------------------
-- 0. Preparação
-- -----------------------------------------------------------------------------

insert into parametro (chave, valor) values
  ('agente_modo', '"producao"'),
  ('agenda_bloco_minutos', '30'),
  ('agenda_faixas', '{"seg":[["09:00","12:00"]],"ter":[["09:00","12:00"]],"qua":[["09:00","12:00"]],"qui":[["09:00","12:00"]],"sex":[["09:00","12:00"]]}'),
  ('agenda_antecedencia_horas', '0'),
  ('agenda_antecedencia_dias', '1'),
  ('agenda_hora_minima', '"09:00"'),
  ('agenda_intervalo_minutos', '0'),
  ('agenda_janela_dias', '14'),
  ('coordenacao_clinica_telefone', '""'),
  ('link_ficha_modelo', '"http://localhost:3000/familias/{familia_id}"')
on conflict (chave) do update set valor = excluded.valor;

update mensagem_modelo set status = 'rascunho', aprovado_em = null where chave = 'coordenacao_reuniao_agendada';

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- Famílias 1 a 8, cada uma com uma pessoa, uma conversa de lead e a oportunidade
insert into familia (id, nome_exibicao, dpp, estado_sensivel)
select ('c7500000-0000-4000-8000-00000000000' || n)::uuid, 'Família Teste Revisão ' || n, '2033-02-10', 'normal'
from generate_series(1, 8) n;
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
select ('d7500000-0000-4000-8000-00000000000' || n)::uuid, ('c7500000-0000-4000-8000-00000000000' || n)::uuid,
       'mae', 'Mãe Teste Revisão ' || n, '+5511900007' || lpad(n::text, 3, '0'), true
from generate_series(1, 8) n;
insert into conversa (id, wa_jid, telefone_e164, familia_id, pessoa_id, classificacao, iniciada_por, ultima_entrada_em, ultima_saida_em)
select ('f7500000-0000-4000-8000-00000000000' || n)::uuid, '5511900007' || lpad(n::text, 3, '0') || '-teste@s.whatsapp.net',
       '+5511900007' || lpad(n::text, 3, '0'), ('c7500000-0000-4000-8000-00000000000' || n)::uuid,
       ('d7500000-0000-4000-8000-00000000000' || n)::uuid, 'lead', 'cliente', now() - interval '10 minutes', now() - interval '9 minutes'
from generate_series(1, 8) n;
-- 5 nasce em nutrição (o estágio só muda por privado.transicionar; na criação ele é livre)
insert into oportunidade (familia_id, pipeline, estagio_p1)
select ('c7500000-0000-4000-8000-00000000000' || n)::uuid, 1, case when n = 5 then 'nutricao' else 'qualificado' end::estagio_p1
from generate_series(1, 8) n;

create function testes.r6_em(dias integer, hora integer, minuto integer default 0) returns timestamptz language sql stable as $$
  select ((((now() at time zone 'America/Sao_Paulo')::date + dias) + make_time(hora, minuto, 0))::timestamp) at time zone 'America/Sao_Paulo'
$$;
create function testes.r6_conv(n integer) returns uuid language sql immutable as $$
  select ('f7500000-0000-4000-8000-00000000000' || n)::uuid $$;
create function testes.r6_fam(n integer) returns uuid language sql immutable as $$
  select ('c7500000-0000-4000-8000-00000000000' || n)::uuid $$;
create function testes.r6_sp(texto text) returns timestamptz language sql immutable as $$
  select texto::timestamp at time zone 'America/Sao_Paulo' $$;


-- -----------------------------------------------------------------------------
-- 1. Parâmetros e trava
-- -----------------------------------------------------------------------------

select is((select restrito from parametro where chave = 'agenda_antecedencia_dias'), true, 'agenda_antecedencia_dias é restrito, como todo agenda_*');
select is((select restrito from parametro where chave = 'agenda_hora_minima'), true, 'agenda_hora_minima é restrito');
select throws_ok($$ update parametro set valor = '0' where chave = 'agenda_antecedencia_dias' $$, '23514', null,
  'a gravação recusa antecedência de 0 dias (mínimo 1, D-22)');
select throws_ok($$ update parametro set valor = '"1"' where chave = 'agenda_antecedencia_dias' $$, '23514', null,
  'a gravação recusa antecedência que não é número');
select throws_ok($$ update parametro set valor = '"9h"' where chave = 'agenda_hora_minima' $$, '23514', null,
  'a gravação recusa hora mínima fora do formato HH:MM');
select lives_ok($$ update parametro set valor = '0' where chave = 'agenda_intervalo_minutos' $$,
  'a trava só olha as duas chaves: zero continua valendo nos outros parâmetros');

select is(privado.agenda_antecedencia_dias(), 1, 'antecedência de 1 dia pelo parâmetro');
delete from parametro where chave = 'agenda_antecedencia_dias';
select is(privado.agenda_antecedencia_dias(), 1, 'parâmetro ausente: continua 1 dia (nunca o mesmo dia)');
insert into parametro (chave, valor) values ('agenda_antecedencia_dias', '2');
select is(privado.agenda_antecedencia_dias(), 2, 'antecedência de 2 dias pelo parâmetro');
select is(privado.agenda_inicio_permitido(testes.r6_em(1, 10), now()), false, 'com 2 dias, amanhã ainda não pode');
select is(privado.agenda_inicio_permitido(testes.r6_em(2, 10), now()), true, 'com 2 dias, depois de amanhã pode');
update parametro set valor = '1' where chave = 'agenda_antecedencia_dias';


-- -----------------------------------------------------------------------------
-- 2. Dia seguinte e hora mínima
-- -----------------------------------------------------------------------------

select is(privado.agenda_inicio_permitido(testes.r6_em(0, 23), now()), false, 'hoje nunca pode');
select is(privado.agenda_inicio_permitido(testes.r6_em(1, 9), now()), true, 'amanhã às 9h pode');
select is(privado.agenda_inicio_permitido(testes.r6_em(1, 8, 30), now()), false, 'amanhã às 8h30 não pode: antes da hora mínima');
-- virada do dia em America/Sao_Paulo (datas fixas, sem depender da hora em que o teste roda)
select is(privado.agenda_inicio_permitido(testes.r6_sp('2033-03-11 09:00'), testes.r6_sp('2033-03-10 23:50')), true,
  'oferecida às 23h50 de quinta: sexta às 9h é o dia seguinte');
select is(privado.agenda_inicio_permitido(testes.r6_sp('2033-03-11 09:00'), testes.r6_sp('2033-03-11 00:10')), false,
  'oferecida à 0h10 de sexta: sexta às 9h já é hoje');
select is(privado.agenda_inicio_permitido(testes.r6_sp('2033-03-11 09:00'), '2033-03-11 02:00:00+00'::timestamptz), true,
  '2h UTC de sexta ainda é quinta em São Paulo: quem decide o dia é o fuso da agenda');
select is(privado.agenda_inicio_permitido('2033-03-11 02:30:00+00'::timestamptz, testes.r6_sp('2033-03-10 12:00')), false,
  'horário que em UTC cai na sexta, mas em São Paulo ainda é quinta às 23h30, é o mesmo dia');

select is((agente.parametros_agenda() ->> 'antecedencia_dias')::integer, 1, 'parametros_agenda devolve antecedencia_dias');
select is(agente.parametros_agenda() ->> 'hora_minima', '09:00', 'parametros_agenda devolve hora_minima em HH:MM');
delete from parametro where chave = 'agenda_hora_minima';
select is(agente.parametros_agenda() ->> 'hora_minima', null, 'sem o parâmetro, hora_minima vem nula e vale só a faixa');
select is(privado.agenda_inicio_permitido(testes.r6_em(1, 7), now()), true, 'sem hora mínima, amanhã às 7h pode');
insert into parametro (chave, valor) values ('agenda_hora_minima', '"09:00"');

select is(agente.registrar_opcoes_horario(testes.r6_conv(1), to_jsonb(array[testes.r6_em(0, 23)]), now()) ->> 'erro', 'antecedencia',
  'registrar_opcoes_horario recusa opção para hoje');
select is(agente.registrar_opcoes_horario(testes.r6_conv(1), to_jsonb(array[testes.r6_em(1, 8)]), now()) ->> 'erro', 'antecedencia',
  'registrar_opcoes_horario recusa opção antes da hora mínima');
select is(agente.registrar_opcoes_horario(testes.r6_conv(1), to_jsonb(array[testes.r6_em(1, 10), testes.r6_em(0, 23)]), now()) ->> 'erro', 'antecedencia',
  'uma opção de hoje no meio da lista recusa a lista inteira');
select is((select count(*)::integer from sessao_venda_opcao where conversa_id = testes.r6_conv(1)), 0, 'nenhuma opção recusada foi gravada');
insert into t_r select 'opcoes_1', agente.registrar_opcoes_horario(testes.r6_conv(1), to_jsonb(array[testes.r6_em(1, 9), testes.r6_em(2, 10)]), now());
select is((select (r ->> 'ok')::boolean from t_r where chave = 'opcoes_1'), true, 'amanhã às 9h e depois de amanhã às 10h são gravadas');

-- segunda barreira: opção criada direto, para o mesmo dia da oferta
insert into sessao_venda_opcao (id, conversa_id, inicio, fim, consultada_em, valida_ate)
values ('e7500000-0000-4000-8000-000000000001', testes.r6_conv(2), now() + interval '5 minutes', now() + interval '35 minutes', now(), now() + interval '1 day');
select is(agente.validar_opcao_horario(testes.r6_conv(2), 'e7500000-0000-4000-8000-000000000001') ->> 'erro', 'antecedencia',
  'validar_opcao_horario recusa opção com a data do dia em que foi oferecida');
select is(agente.registrar_conferencia_horario(testes.r6_conv(2), 'e7500000-0000-4000-8000-000000000001', true) ->> 'erro', 'antecedencia',
  'a conferência também recusa');


-- -----------------------------------------------------------------------------
-- 3. Aviso à coordenadora
-- -----------------------------------------------------------------------------

select is(agente.aviso_coordenacao_reuniao(testes.r6_conv(1)) ->> 'erro', 'sem_reuniao', 'sem reunião marcada pela Isadora não há aviso');
select is(agente.aviso_coordenacao_reuniao('f7500000-0000-4000-8000-0000000000ff') ->> 'erro', 'conversa_nao_encontrada', 'conversa inexistente: erro, sem exceção');

insert into t_r select 'conferida_1', agente.registrar_conferencia_horario(testes.r6_conv(1), (select (r #>> '{opcoes,0,id_opcao}')::uuid from t_r where chave = 'opcoes_1'), true);
insert into t_r select 'reuniao_1', agente.registrar_reuniao(testes.r6_conv(1), (select (r #>> '{opcoes,0,id_opcao}')::uuid from t_r where chave = 'opcoes_1'),
  'evtrevisaodois1', 'https://meet.google.com/aaa-bbbb-ccc', 'mae.r6@exemplo.invalid');
select is((select (r ->> 'ok')::boolean from t_r where chave = 'reuniao_1'), true, 'a reunião de amanhã às 9h é registrada');
select ok((select r ->> 'mensagem_grupo' is not null from t_r where chave = 'reuniao_1'), 'o aviso ao grupo continua saindo');

select results_eq(
  $$ select (a ->> 'ok')::boolean, a ->> 'telefone', a ->> 'mensagem' from agente.aviso_coordenacao_reuniao(testes.r6_conv(1)) a $$,
  $$ values (true, null::text, null::text) $$,
  'telefone da coordenadora vazio: ok, sem telefone e sem mensagem (nada sai e nada quebra)');
update parametro set valor = '"11 90000-0000"' where chave = 'coordenacao_clinica_telefone';
select is(agente.aviso_coordenacao_reuniao(testes.r6_conv(1)) ->> 'telefone', null, 'telefone fora do E.164 conta como vazio');
update parametro set valor = '"+5500900000000"' where chave = 'coordenacao_clinica_telefone';
insert into t_r select 'aviso_1', agente.aviso_coordenacao_reuniao(testes.r6_conv(1));
select is((select r ->> 'telefone' from t_r where chave = 'aviso_1'), '+5500900000000', 'o aviso leva o telefone do parâmetro');
select ok((select r ->> 'mensagem' like '%' || privado.agenda_data(testes.r6_em(1, 9)) || '%'
              and r ->> 'mensagem' like '%' || privado.agenda_hora(testes.r6_em(1, 9)) || '%'
              and r ->> 'mensagem' like '%/familias/' || testes.r6_fam(1) || '%'
           from t_r where chave = 'aviso_1'),
  'o texto traz a data, a hora e o link da ficha');
select ok((select r ->> 'mensagem' not like '%Teste Revisão%' and r ->> 'mensagem' not like '%{%' from t_r where chave = 'aviso_1'),
  'o texto não leva nome de família nem variável sem trocar');
select is((select (r ->> 'aprovada')::boolean from t_r where chave = 'aviso_1'), false, 'texto em rascunho: sai (é interno) e volta marcado como não aprovado');

set local role n8n_agente;
select lives_ok($s$ select agente.aviso_coordenacao_reuniao('f7500000-0000-4000-8000-000000000001') $s$, 'n8n_agente chama a função do aviso');
reset role;
select testes.autenticar_authenticated('a7500000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select agente.aviso_coordenacao_reuniao('f7500000-0000-4000-8000-000000000001') $s$, '42501', null, 'o app não chama a função do aviso');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 4. Nutrição como destino padrão
-- -----------------------------------------------------------------------------

select is_empty(
  $$ select de from privado.transicao_permitida where maquina = 'p1' and para = 'nao_qualificado' and automatica $$,
  'nenhuma transição para nao_qualificado é automática: só pessoa da equipe move');
select is(agente.registrar_marco(testes.r6_conv(3), 'nao_qualificado', null) ->> 'erro', 'marco_desconhecido', 'nenhum marco leva a nao_qualificado');

insert into automacao_execucao (automacao_id, familia_id, agendada_para, status, payload) values
  ('followup_d1', testes.r6_fam(3), now(), 'agendada', '{}'),
  ('regua_nutricao', testes.r6_fam(3), now() + interval '7 days', 'agendada', '{}');
select is(agente.registrar_marco(testes.r6_conv(3), 'sem_interesse', null) ->> 'estagio', 'nutricao', 'sem_interesse leva o P1 para nutricao');
select is((select status::text from automacao_execucao where familia_id = testes.r6_fam(3) and automacao_id = 'followup_d1'), 'cancelada',
  'sem_interesse cancela o retorno da Isadora');
select is((select count(*)::integer from automacao_execucao where familia_id = testes.r6_fam(3) and automacao_id = 'regua_nutricao' and status = 'cancelada'), 0,
  'sem_interesse não cancela a régua de nutrição (tarefa humana)');
select is((select motivo_perda::text from oportunidade where familia_id = testes.r6_fam(3)), null, 'sem_interesse não grava motivo de perda');

select is(agente.registrar_marco(testes.r6_conv(4), 'fechou_com_outro', null) ->> 'estagio', 'perdido', 'fechou_com_outro leva o P1 para perdido');
select is((select motivo_perda::text from oportunidade where familia_id = testes.r6_fam(4)), 'optou_outro_servico',
  'fechou_com_outro grava o motivo optou_outro_servico');

insert into t_r select 'lead_6', agente.atualizar_lead(testes.r6_conv(6), '{"fechou_com_outro": true}'::jsonb);
select ok((select r -> 'campos_gravados' ? 'fechou_com_outro' and r ->> 'estagio' = 'perdido' from t_r where chave = 'lead_6'),
  'atualizar_lead aceita a chave fechou_com_outro e leva a perdido');

-- [0079] a máquina tem nutricao para perdido: o marco vai direto, sem passar por em_conversa_ia
select results_eq(
  $$ select a ->> 'estagio', a ->> 'aviso' from agente.registrar_marco(testes.r6_conv(5), 'fechou_com_outro', null) a $$,
  $$ values ('perdido', null::text) $$,
  'lead em nutrição que fechou com outra empresa vai para perdido, sem aviso da máquina');
select is((select motivo_perda::text from oportunidade where familia_id = testes.r6_fam(5)), 'optou_outro_servico',
  'e o motivo é optou_outro_servico');

-- -----------------------------------------------------------------------------
-- 5. Os retornos param de verdade e a cadência sem resposta termina em nutrição
-- -----------------------------------------------------------------------------
insert into parametro (chave, valor) values
  ('agente_cadencia_dias', '[1, 3, 14]'),
  ('agente_nutricao_apos_cadencia', 'true')
on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id in ('followup_d1', 'followup_d3_d14');

select ok((select qualificacao ? 'retornos_parados_em' from oportunidade where familia_id = testes.r6_fam(3)),
  'sem_interesse grava a marca retornos_parados_em');

-- 3 disse sem_interesse hoje; 7 é o controle, sem a marca; 2 tem a marca velha mas o estágio
-- andou por outra porta (está em qualificado). As três com um dia de silêncio.
update oportunidade set qualificacao = qualificacao || '{"retornos_parados_em": "2026-01-01T00:00:00Z"}'::jsonb
 where familia_id = testes.r6_fam(2);
update conversa set ultima_entrada_em = now() - interval '25 hours', ultima_saida_em = now() - interval '24 hours'
 where id in (testes.r6_conv(2), testes.r6_conv(3), testes.r6_conv(7));
insert into mensagem (conversa_id, direcao, enviado_por, conteudo) values
  (testes.r6_conv(7), 'entrada', 'cliente', 'Oi'), (testes.r6_conv(7), 'entrada', 'cliente', 'Tenho 30 semanas');
do $$ begin perform privado.agendar_followup_d1(); end $$;
select is((select count(*)::integer from automacao_execucao
           where familia_id = testes.r6_fam(3) and automacao_id in ('followup_d1', 'followup_d3_d14') and status = 'agendada'), 0,
  'sem_interesse dito hoje e um dia de silêncio: o motor não agenda retorno nenhum');
select is((select count(*)::integer from automacao_execucao
           where familia_id = testes.r6_fam(7) and automacao_id = 'followup_d1' and status = 'agendada'), 1,
  'controle: o lead sem a marca recebe o primeiro retorno');
select is((select count(*)::integer from automacao_execucao
           where familia_id = testes.r6_fam(2) and automacao_id = 'followup_d1' and status = 'agendada'), 1,
  'marca antiga com o P1 fora de nutricao e perdido não segura a cadência');

-- cadência de 7: etapas 1 e 2 enviadas, depois a 3
update automacao_execucao set status = 'executada', executada_em = now()
 where familia_id = testes.r6_fam(7) and automacao_id = 'followup_d1' and status = 'agendada';
insert into automacao_execucao (automacao_id, familia_id, agendada_para, executada_em, status, payload) values
  ('followup_d3_d14', testes.r6_fam(7), now(), now(), 'executada',
   jsonb_build_object('conversa_id', testes.r6_conv(7), 'ultima_entrada_em', (select ultima_entrada_em from conversa where id = testes.r6_conv(7)), 'etapa', 2));
do $$ begin perform privado.agendar_followup_d1(); end $$;
select is((select estagio_p1::text from oportunidade where familia_id = testes.r6_fam(7)), 'qualificado',
  'duas de três etapas enviadas: o lead continua onde estava');
insert into automacao_execucao (automacao_id, familia_id, agendada_para, executada_em, status, payload) values
  ('followup_d3_d14', testes.r6_fam(7), now(), now(), 'executada',
   jsonb_build_object('conversa_id', testes.r6_conv(7), 'ultima_entrada_em', (select ultima_entrada_em from conversa where id = testes.r6_conv(7)), 'etapa', 3));
update parametro set valor = 'false' where chave = 'agente_nutricao_apos_cadencia';
do $$ begin perform privado.agendar_followup_d1(); end $$;
select is((select estagio_p1::text from oportunidade where familia_id = testes.r6_fam(7)), 'qualificado',
  'cadência inteira sem resposta, parâmetro desligado: o lead continua onde estava');
update parametro set valor = 'true' where chave = 'agente_nutricao_apos_cadencia';
do $$ begin perform privado.agendar_followup_d1(); end $$;
select is((select estagio_p1::text from oportunidade where familia_id = testes.r6_fam(7)), 'nutricao',
  'cadência inteira sem resposta, parâmetro ligado: o lead vai para nutrição');

-- vai pensar ou achou caro: nutrição pela chave nutricao, sem parar a cadência
insert into t_r select 'lead_8', agente.atualizar_lead(testes.r6_conv(8), '{"nutricao": true}'::jsonb);
select ok((select r -> 'campos_gravados' ? 'nutricao' and r ->> 'estagio' = 'nutricao' from t_r where chave = 'lead_8'),
  'atualizar_lead aceita a chave nutricao e leva a nutricao');
select ok((select not (qualificacao ? 'retornos_parados_em') from oportunidade where familia_id = testes.r6_fam(8)),
  'a chave nutricao não grava a marca: os retornos da cadência continuam');

-- quem está em nutrição e volta a conversar reabre, e a marca sai
insert into t_r select 'lead_3', agente.atualizar_lead(testes.r6_conv(3), '{"dpp": "10/03/2033"}'::jsonb);
select is((select r ->> 'estagio' from t_r where chave = 'lead_3'), 'em_conversa_ia',
  'lead em nutrição que volta e informa a DPP reabre em em_conversa_ia');
select ok((select not (qualificacao ? 'retornos_parados_em') from oportunidade where familia_id = testes.r6_fam(3)),
  'a reabertura apaga a marca retornos_parados_em');

-- reunião para amanhã marcada depois da hora do lembrete: não há lembrete da véspera.
-- O fluxo 4 devolve lembrete falso e a Isadora não promete (n8n/fluxo-4.test.mjs).
update parametro set valor = '"00:00"' where chave = 'agenda_lembrete_hora';
select is(privado.agenda_lembrete_em(testes.r6_em(1, 9)), null,
  'véspera já passada na hora do lembrete: agenda_lembrete_em devolve nulo');

select * from finish();

rollback;
