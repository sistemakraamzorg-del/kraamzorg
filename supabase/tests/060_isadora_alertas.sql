-- =============================================================================
-- supabase/tests/060_isadora_alertas.sql
--
-- Migration 0060_isadora_alertas.sql (Auditoria 2, 02/11):
--   1. Item 40 / A-01: assumiu, a Isadora não volta. Transferência assumida e
--      "Assumir conversa" põem a conversa em humano_comercial
--      (assumida_pela_equipe); resolver não devolve; mensagem nova abre um
--      'outro', não um 'reuniao_realizada'; só "Devolver à Isadora" desfaz.
--   2. O-02: alerta imediato com acionamento e sem conduta escala, uma vez.
--   3. Item 32: a ficha de visita lê o telefone da coordenação.
--   4. Item 21: base de conhecimento sem "até 3".
--   5. Item 36: aviso das 34 semanas com whatsapp_interno e sem nome.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(24);

insert into auth.users (id, email) values
  ('a6000000-0000-4000-8000-000000000001', 'comercial.p60@exemplo.invalid'),
  ('a6000000-0000-4000-8000-000000000002', 'enfermeira.p60@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a6000000-0000-4000-8000-000000000001', 'Perfil Teste P60 comercial',  'comercial.p60@exemplo.invalid',  true),
  ('a6000000-0000-4000-8000-000000000002', 'Perfil Teste P60 enfermeira', 'enfermeira.p60@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a6000000-0000-4000-8000-000000000001', 'comercial'),
  ('a6000000-0000-4000-8000-000000000002', 'enfermeira');

insert into parametro (chave, valor) values ('agente_modo', '"producao"')
on conflict (chave) do update set valor = excluded.valor;

insert into familia (id, nome_exibicao, dpp) values
  ('c6000000-0000-4000-8000-000000000001', 'Família Teste Assumida P60', current_date + 60),
  ('c6000000-0000-4000-8000-000000000002', 'Família Teste Sem Transf P60', current_date + 60);
insert into conversa (id, wa_jid, telefone_e164, familia_id, classificacao, iniciada_por) values
  ('e6000000-0000-4000-8000-000000000001', '5511900000961-teste@s.whatsapp.net', '+5511900000961',
   'c6000000-0000-4000-8000-000000000001', 'lead', 'cliente'),
  ('e6000000-0000-4000-8000-000000000002', '5511900000962-teste@s.whatsapp.net', '+5511900000962',
   'c6000000-0000-4000-8000-000000000002', 'lead', 'cliente');
insert into handoff (id, conversa_id, familia_id, motivo, destino, prioridade, resumo, status, sla_vence_em) values
  ('f6000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000001',
   'c6000000-0000-4000-8000-000000000001', 'pediu_humano', 'comercial', 'alta',
   'Pedido sintético de falar com a equipe', 'aberto', now() + interval '1 hour');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 1. Assumiu, a Isadora não volta -------------------------------------------------

select is(privado.agente_estado_conversa('e6000000-0000-4000-8000-000000000001') ->> 'agente_encerrado_em', null,
  'transferência aberta, ainda não assumida: a Isadora não saiu');

select testes.autenticar_authenticated('a6000000-0000-4000-8000-000000000001', 'aal1');
update handoff set status = 'assumido', assumido_por = auth.uid(), assumido_em = now()
 where id = 'f6000000-0000-4000-8000-000000000001' and status = 'aberto';
select testes.encerrar();

select results_eq(
  $$ select agente_encerrado_em is not null, agente_encerrado_motivo from conversa where id = 'e6000000-0000-4000-8000-000000000001' $$,
  $$ values (true, 'assumida_pela_equipe') $$,
  'assumir a transferência tira a Isadora da conversa de vez');
select is(privado.agente_estado_conversa('e6000000-0000-4000-8000-000000000001') ->> 'modo', 'humano_comercial',
  'conversa assumida fica em humano_comercial, mesmo sem pausa gravada');
select ok(exists (select 1 from log_auditoria where acao = 'agente_encerrado'
                    and entidade_id = 'e6000000-0000-4000-8000-000000000001'
                    and usuario_id = 'a6000000-0000-4000-8000-000000000001'),
  'log agente_encerrado com quem assumiu');

update handoff set status = 'resolvido', resolvido_em = now() where id = 'f6000000-0000-4000-8000-000000000001';
select is(agente.pode_responder('e6000000-0000-4000-8000-000000000001') ->> 'modo', 'humano_comercial',
  'resolver a transferência não devolve a conversa à Isadora');

insert into t_r select 'depois', agente.registrar_handoff('e6000000-0000-4000-8000-000000000001', 'pediu_humano', '',
  'Oi, tudo bem?', '{"_fluxo3":{"acrescentar_ao_aberto":true}}', 'sistema', 'Oi, tudo bem?');
select is((select h.motivo::text from handoff h where h.id = (select (r ->> 'handoff_id')::uuid from t_r where chave = 'depois')),
  'outro', 'mensagem nova numa conversa assumida abre um outro, não um reuniao_realizada');
select ok((select coalesce(r ->> 'mensagem_grupo', '') not like '%REUNIÃO REALIZADA%' from t_r where chave = 'depois'),
  'o aviso ao grupo não diz que a reunião aconteceu');

select testes.autenticar_authenticated('a6000000-0000-4000-8000-000000000001', 'aal1');
select is(api.retomar_agente('e6000000-0000-4000-8000-000000000001') ->> 'estava_em', 'humano_comercial',
  'Devolver à Isadora traz a conversa de volta');
select testes.encerrar();
select is(privado.agente_estado_conversa('e6000000-0000-4000-8000-000000000001') ->> 'agente_encerrado_em', null,
  'devolvida, a conversa sai de humano_comercial');

-- "Assumir conversa" sem transferência
select testes.autenticar_authenticated('a6000000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($$ select api.assumir_conversa('e6000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'enfermeira não assume conversa da Isadora');
select testes.autenticar_authenticated('a6000000-0000-4000-8000-000000000001', 'aal1');
select is(api.assumir_conversa('e6000000-0000-4000-8000-000000000002') ->> 'encerrada', 'true',
  'comercial assume a conversa sem transferência');
select is(api.assumir_conversa('e6000000-0000-4000-8000-000000000002') ->> 'encerrada', 'false',
  'assumir de novo não muda nada');
select throws_ok($$ select api.assumir_conversa('e6000000-0000-4000-8000-0000000000ff') $$,
  'P0002', null, 'conversa que não existe é recusada');
select testes.encerrar();
select results_eq(
  $$ select agente_encerrado_motivo, agente_pausado_ate is null from conversa where id = 'e6000000-0000-4000-8000-000000000002' $$,
  $$ values ('assumida_pela_equipe', true) $$,
  'assumir conversa é saída sem prazo, não pausa');

-- 2. Alerta imediato acionado e sem conduta (O-02) ---------------------------------

insert into alerta_clinico (id, familia_id, regra_id, instrumento_versao, severidade, conduta, acionado_em)
select 'b6000000-0000-4000-8000-000000000001', 'c6000000-0000-4000-8000-000000000001',
       r.id, r.instrumento_versao, 'imediato', 'Conduta sintética', now() - interval '5 hours'
from regra_alerta r limit 1;
delete from notificacao where titulo = 'Alerta clínico imediato sem conduta registrada';

select is((privado.escalonar_pendencias() ->> 'alertas_sem_conduta')::integer >= 1, true,
  'alerta imediato acionado há 5 horas sem conduta escala');
select is((select count(*)::integer from notificacao
            where link = '/alertas-clinicos?alerta=b6000000-0000-4000-8000-000000000001'
              and titulo = 'Alerta clínico imediato sem conduta registrada'
              and prioridade = 'maxima' and 'whatsapp_interno' = any(canais)
              and corpo not like '%Família Teste%'),
  2, 'aviso máximo à coordenação e à diretoria, pelo WhatsApp interno, sem nome de família');
select lives_ok($$ select privado.escalonar_pendencias() $$, 'segunda rodada');
select is((select count(*)::integer from notificacao
            where link = '/alertas-clinicos?alerta=b6000000-0000-4000-8000-000000000001'
              and titulo = 'Alerta clínico imediato sem conduta registrada'),
  2, 'uma vez por alerta');

-- 3. Ficha de visita liga para a coordenação ----------------------------------------

select ok(pg_get_functiondef('api.checklist_visita(uuid)'::regprocedure) like '%coordenacao_clinica_telefone%'
          and pg_get_functiondef('api.checklist_visita(uuid)'::regprocedure) not like '%supervisao_medica_telefone%',
  'a ficha de visita traz o telefone da coordenação, não o da supervisão');

-- 4. Base de conhecimento ------------------------------------------------------------

select is((select count(*)::integer from agente.base_conhecimento
            where texto like '%até 3 %' or texto like '%3 vezes%' or texto like '%a não ser que a equipe devolva%'),
  0, 'a base não fala mais em 3x, em 3 famílias nem em devolução pela equipe');
select ok((select texto like '%4 vezes sem juros%' and texto like '%6 dias%' and texto not like '%R$%'
             from agente.base_conhecimento where titulo = 'Posso parcelar o pagamento?'),
  'parcelamento em 4x e taxa a cada 6 dias, sem valor de taxa (C-17)');

-- 5. Aviso das 34 semanas -------------------------------------------------------------

insert into familia (id, nome_exibicao, dpp) values
  ('c6000000-0000-4000-8000-000000000003', 'Família Teste Trinta e Quatro P60', current_date + 30);
insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2)
values ('d6000000-0000-4000-8000-000000000003', 'c6000000-0000-4000-8000-000000000003', 2, null, 'pagamento_confirmado');
delete from automacao_execucao where automacao_id = 'alerta_34s';
delete from notificacao where titulo = 'Uma família chegou às 34 semanas';
select lives_ok($$ select privado.recalculo_alerta_34s() $$, 'a etapa das 34 semanas roda');
select is((select count(*)::integer from notificacao n
            where n.titulo = 'Uma família chegou às 34 semanas'
              and exists (select 1 from familia f where n.corpo like '%' || f.nome_exibicao || '%')),
  0, 'o aviso das 34 semanas sai sem nome de família');
-- [0133] O WhatsApp interno sai direto por privado.whatsapp_interno_enviar (0130), não por notificacao.canais.
select results_eq(
  $$ select corpo like 'Gestação com %', papel = 'coordenacao' from notificacao
     where titulo = 'Uma família chegou às 34 semanas' and link = '/familias/c6000000-0000-4000-8000-000000000003' $$,
  $$ values (true, true) $$,
  'a família com 35 semanas e contrato recebe o aviso, com as semanas e sem o nome');

select * from finish();
rollback;
