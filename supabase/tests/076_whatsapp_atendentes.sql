-- =============================================================================
-- supabase/tests/076_whatsapp_atendentes.sql
--
-- Migration 0076_whatsapp_atendentes.sql (Revisão 2, ação 12; PRD v4.8, D-29):
--   1. Estrutura: colunas novas, tabela de menções com RLS e sem grant, nota
--      como coluna sensível, execute só para authenticated.
--   2. Assumir (conversa ou transferência) põe quem assumiu na etiqueta.
--   3. Menção: só entre quem lê conversas; troca a etiqueta, avisa o colega,
--      guarda a nota mascarada e não muda o modo da conversa.
--   4. Resposta pelo sistema fica com o autor; wa_message_id repetido não
--      duplica; autor só em mensagem humana.
--   5. Leituras da tela e etiqueta limpa ao devolver à Isadora.
--   6. Etiqueta que sobrou de pausa vencida pelo relógio não vale: leituras
--      escondem, a menção não a conta e a pausa nova a limpa; com
--      transferência aberta a pausa de data passada continua valendo.
--   7. Menção recusada sem o texto do aviso no parâmetro.
--
-- ESCRITO, NÃO RODADO nesta sessão (a etapa de pgTAP roda depois).
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(49);

insert into auth.users (id, email) values
  ('a7600000-0000-4000-8000-000000000001', 'comercial.p76@exemplo.invalid'),
  ('a7600000-0000-4000-8000-000000000002', 'coordenacao.p76@exemplo.invalid'),
  ('a7600000-0000-4000-8000-000000000003', 'enfermeira.p76@exemplo.invalid'),
  ('a7600000-0000-4000-8000-000000000004', 'inativo.p76@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a7600000-0000-4000-8000-000000000001', 'Perfil Teste P76 comercial',   'comercial.p76@exemplo.invalid',   true),
  ('a7600000-0000-4000-8000-000000000002', 'Perfil Teste P76 coordenacao', 'coordenacao.p76@exemplo.invalid', true),
  ('a7600000-0000-4000-8000-000000000003', 'Perfil Teste P76 enfermeira',  'enfermeira.p76@exemplo.invalid',  true),
  ('a7600000-0000-4000-8000-000000000004', 'Perfil Teste P76 inativo',     'inativo.p76@exemplo.invalid',     false);
insert into usuario_papel (usuario_id, papel) values
  ('a7600000-0000-4000-8000-000000000001', 'comercial'),
  ('a7600000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a7600000-0000-4000-8000-000000000003', 'enfermeira'),
  ('a7600000-0000-4000-8000-000000000004', 'comercial');

insert into parametro (chave, valor) values
  ('agente_modo', '"producao"'),
  ('conversa_resposta_canal', '"manual"'),
  ('comercial_resposta_no_app', 'true'),
  ('conversa_mencao', '{"nota_max": 60, "aviso_titulo": "Aviso sintético de menção", "aviso_corpo": "Corpo sintético do aviso.", "evento_titulo": "Evento sintético de passagem", "canais": ["app", "push", "canal_que_nao_existe"]}')
on conflict (chave) do update set valor = excluded.valor;

insert into familia (id, nome_exibicao, dpp) values
  ('c7600000-0000-4000-8000-000000000001', 'Família Teste Menção P76', current_date + 60);
insert into conversa (id, wa_jid, telefone_e164, familia_id, classificacao, iniciada_por) values
  ('e7600000-0000-4000-8000-000000000001', '5511900000761-teste@s.whatsapp.net', '+5511900000761',
   'c7600000-0000-4000-8000-000000000001', 'lead', 'cliente'),
  ('e7600000-0000-4000-8000-000000000002', '5511900000762-teste@s.whatsapp.net', '+5511900000762',
   null, 'lead', 'cliente');
insert into handoff (id, conversa_id, familia_id, motivo, destino, prioridade, resumo, status, sla_vence_em) values
  ('f7600000-0000-4000-8000-000000000001', 'e7600000-0000-4000-8000-000000000001',
   'c7600000-0000-4000-8000-000000000001', 'pediu_humano', 'comercial', 'alta',
   'Pedido sintético de falar com a equipe', 'aberto', now() + interval '1 hour');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 1. Estrutura ---------------------------------------------------------------------

select col_type_is('public', 'mensagem', 'enviada_por_perfil_id', 'uuid', 'mensagem guarda quem da equipe escreveu');
select col_type_is('public', 'conversa', 'atendente_perfil_id', 'uuid', 'conversa guarda a etiqueta de quem atende');
select ok((select relrowsecurity from pg_class where oid = 'privado.conversa_mencao'::regclass),
  'privado.conversa_mencao tem RLS ligada');
select ok(not has_table_privilege('authenticated', 'privado.conversa_mencao', 'select')
          and not has_table_privilege('anon', 'privado.conversa_mencao', 'select')
          and not has_table_privilege('authenticated', 'privado.conversa_mencao', 'insert'),
  'ninguém lê nem grava a tabela de menções direto');
select ok(exists (select 1 from privado.auditoria_coluna_sensivel
                   where entidade = 'privado.conversa_mencao' and coluna = 'nota'),
  'a nota da menção é coluna sensível no log (ADR 0002)');
select ok(has_function_privilege('authenticated', 'api.transferir_conversa(uuid, uuid, text)', 'execute')
          and has_function_privilege('authenticated', 'api.registrar_resposta_conversa(uuid, text, text)', 'execute')
          and has_function_privilege('authenticated', 'api.atendimento_conversas()', 'execute')
          and has_function_privilege('authenticated', 'api.atendimento_conversa(uuid)', 'execute'),
  'authenticated executa as quatro funções de api');
select ok(not has_function_privilege('anon', 'api.transferir_conversa(uuid, uuid, text)', 'execute')
          and not has_function_privilege('anon', 'api.registrar_resposta_conversa(uuid, text, text)', 'execute')
          and not has_function_privilege('anon', 'api.atendimento_conversas()', 'execute')
          and not has_function_privilege('anon', 'api.atendimento_conversa(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'privado.pode_atender_conversa(uuid)', 'execute'),
  'anon não executa nenhuma, e a função interna não tem grant');
select ok(not has_column_privilege('authenticated', 'public.conversa', 'atendente_perfil_id', 'update'),
  'a etiqueta não é gravável direto: só por função');
select throws_ok(
  $$ insert into mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_por_perfil_id)
     values ('e7600000-0000-4000-8000-000000000001', 'saida', 'ia', 'texto', 'Texto sintético',
             'a7600000-0000-4000-8000-000000000001') $$,
  '23514', null, 'autor só em mensagem humana');

-- 2. Assumir põe quem assumiu na etiqueta -------------------------------------------

select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000001', 'aal1');
select is(api.assumir_conversa('e7600000-0000-4000-8000-000000000002') ->> 'atendente_perfil_id',
  'a7600000-0000-4000-8000-000000000001', 'assumir a conversa devolve quem assumiu');
update handoff set status = 'assumido', assumido_por = auth.uid(), assumido_em = now()
 where id = 'f7600000-0000-4000-8000-000000000001' and status = 'aberto';
select testes.encerrar();

select results_eq(
  $$ select id::text, atendente_perfil_id::text from conversa
      where id in ('e7600000-0000-4000-8000-000000000001', 'e7600000-0000-4000-8000-000000000002') order by id $$,
  $$ values ('e7600000-0000-4000-8000-000000000001', 'a7600000-0000-4000-8000-000000000001'),
            ('e7600000-0000-4000-8000-000000000002', 'a7600000-0000-4000-8000-000000000001') $$,
  'quem assume a conversa ou a transferência vira a etiqueta');

-- 3. Menção --------------------------------------------------------------------------

select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000003', 'aal2');
select throws_ok(
  $$ select api.transferir_conversa('e7600000-0000-4000-8000-000000000001', 'a7600000-0000-4000-8000-000000000002', null) $$,
  '42501', null, 'enfermeira não transfere conversa');
select throws_ok($$ select api.atendimento_conversas() $$, '42501', null, 'enfermeira não lê o atendimento das conversas');
select throws_ok($$ select api.atendimento_conversa('e7600000-0000-4000-8000-000000000001') $$,
  '42501', null, 'enfermeira não lê as menções');
select throws_ok(
  $$ select api.registrar_resposta_conversa('e7600000-0000-4000-8000-000000000001', 'Texto sintético', null) $$,
  '42501', null, 'enfermeira não registra resposta');

select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $$ select api.transferir_conversa('e7600000-0000-4000-8000-000000000001', 'a7600000-0000-4000-8000-000000000001', null) $$,
  '22023', null, 'marcar a si mesmo é recusado');
select throws_ok(
  $$ select api.transferir_conversa('e7600000-0000-4000-8000-000000000001', 'a7600000-0000-4000-8000-000000000003', null) $$,
  '22023', null, 'a menção não cria permissão: enfermeira não recebe conversa');
select throws_ok(
  $$ select api.transferir_conversa('e7600000-0000-4000-8000-000000000001', 'a7600000-0000-4000-8000-000000000004', null) $$,
  '22023', null, 'perfil inativo não recebe conversa');
select throws_ok(
  $$ select api.transferir_conversa('e7600000-0000-4000-8000-0000000000ff', 'a7600000-0000-4000-8000-000000000002', null) $$,
  'P0002', null, 'conversa que não existe é recusada');
select throws_ok(
  $$ select api.transferir_conversa('e7600000-0000-4000-8000-000000000001', 'a7600000-0000-4000-8000-000000000002',
                                    repeat('x', 61)) $$,
  '22023', null, 'nota maior que nota_max é recusada');

insert into t_r select 'mencao', api.transferir_conversa('e7600000-0000-4000-8000-000000000001',
  'a7600000-0000-4000-8000-000000000002', '  Recado sintético, CPF 529.982.247-25  ');
insert into t_r select 'repetida', api.transferir_conversa('e7600000-0000-4000-8000-000000000001',
  'a7600000-0000-4000-8000-000000000002', 'Outro recado sintético');
select testes.encerrar();

-- outra escrita de status numa transferência já assumida não desfaz a menção
update handoff set status = 'assumido' where id = 'f7600000-0000-4000-8000-000000000001';

select is((select r ->> 'alterado' from t_r where chave = 'mencao'), 'true', 'a menção troca a etiqueta');
select is((select r ->> 'alterado' from t_r where chave = 'repetida'), 'false',
  'marcar quem já está na etiqueta não muda nada');
select results_eq(
  $$ select atendente_perfil_id::text, agente_encerrado_motivo, agente_encerrado_em is not null
       from conversa where id = 'e7600000-0000-4000-8000-000000000001' $$,
  $$ values ('a7600000-0000-4000-8000-000000000002', 'assumida_pela_equipe', true) $$,
  'o colega vira a etiqueta, o modo não muda e regravar a transferência assumida não desfaz a menção');
select results_eq(
  $$ select de_perfil_id::text, para_perfil_id::text, criado_por::text from privado.conversa_mencao
      where conversa_id = 'e7600000-0000-4000-8000-000000000001' $$,
  $$ values ('a7600000-0000-4000-8000-000000000001', 'a7600000-0000-4000-8000-000000000002',
             'a7600000-0000-4000-8000-000000000001') $$,
  'uma menção só, de quem estava na etiqueta para o colega, com quem marcou');
select ok((select nota like 'Recado sintético%' and nota not like '%529.982.247-25%'
             from privado.conversa_mencao where conversa_id = 'e7600000-0000-4000-8000-000000000001'),
  'a nota é guardada sem espaço sobrando e com o CPF mascarado');
select results_eq(
  $$ select titulo, corpo, link, canais, prioridade::text from notificacao
      where usuario_id = 'a7600000-0000-4000-8000-000000000002'
        and criado_por = 'a7600000-0000-4000-8000-000000000001' $$,
  $$ values ('Aviso sintético de menção', 'Corpo sintético do aviso.',
             '/conversas/e7600000-0000-4000-8000-000000000001', array['app', 'push'], 'normal') $$,
  'um aviso só, para a pessoa marcada, com o texto do parâmetro, sem a nota e sem canal desconhecido');
select ok(exists (select 1 from evento_familia
                   where familia_id = 'c7600000-0000-4000-8000-000000000001'
                     and tipo = 'conversa_transferida' and titulo = 'Evento sintético de passagem'
                     and dados ->> 'para_perfil_id' = 'a7600000-0000-4000-8000-000000000002'
                     and dados::text not like '%Recado%'),
  'a troca fica na linha do tempo da família, sem a nota');
select ok(exists (select 1 from log_auditoria where entidade = 'privado.conversa_mencao')
          and not exists (select 1 from log_auditoria
                           where entidade = 'privado.conversa_mencao'
                             and (coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '')) like '%Recado sintético%'),
  'o log registra a menção sem copiar a nota');

-- 4. Resposta pelo sistema ----------------------------------------------------------

select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(
  $$ select api.registrar_resposta_conversa('e7600000-0000-4000-8000-000000000001', '   ', null) $$,
  '22023', null, 'resposta vazia é recusada');
select throws_ok(
  $$ select api.registrar_resposta_conversa('e7600000-0000-4000-8000-0000000000ff', 'Texto sintético', null) $$,
  'P0002', null, 'resposta em conversa que não existe é recusada');
insert into t_r select 'resposta', api.registrar_resposta_conversa('e7600000-0000-4000-8000-000000000001',
  'Resposta sintética, CPF 529.982.247-25', 'wamid-sintetico-p76');
insert into t_r select 'duplicada', api.registrar_resposta_conversa('e7600000-0000-4000-8000-000000000001',
  'Resposta sintética, CPF 529.982.247-25', 'wamid-sintetico-p76');
select testes.encerrar();

select is((select r ->> 'duplicada' from t_r where chave = 'resposta'), 'false', 'a primeira resposta é gravada');
select is((select r ->> 'duplicada' from t_r where chave = 'duplicada'), 'true', 'o mesmo wa_message_id não duplica');
select results_eq(
  $$ select enviado_por::text, direcao::text, enviada_por_perfil_id::text, conteudo not like '%529.982.247-25%'
       from mensagem where wa_message_id = 'wamid-sintetico-p76' $$,
  $$ values ('humano', 'saida', 'a7600000-0000-4000-8000-000000000002', true) $$,
  'a resposta fica como humana, com quem escreveu e o CPF mascarado');
select ok((select ultima_saida_em is not null from conversa where id = 'e7600000-0000-4000-8000-000000000001'),
  'a conversa marca a última saída');

-- 5. Leituras da tela e volta à Isadora ----------------------------------------------

select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000001', 'aal1');
insert into t_r select 'geral', api.atendimento_conversas();
insert into t_r select 'conversa', api.atendimento_conversa('e7600000-0000-4000-8000-000000000001');
select testes.encerrar();

select is((select r -> 'config' from t_r where chave = 'geral'),
  '{"canal": "manual", "nota_max": 60, "resposta_no_app": true}'::jsonb,
  'a configuração da resposta sai dos parâmetros, mesmo para quem não lê parametro');
select ok((select r -> 'atendentes' @> '[{"id": "a7600000-0000-4000-8000-000000000002", "pode_atender": true}]'::jsonb
                  and r -> 'atendentes' @> '[{"id": "a7600000-0000-4000-8000-000000000004", "pode_atender": false}]'::jsonb
                  and not (r -> 'atendentes' @> '[{"id": "a7600000-0000-4000-8000-000000000003"}]'::jsonb)
             from t_r where chave = 'geral'),
  'a lista traz quem lê conversas (inativo marcado) e deixa a enfermeira de fora');
select is((select r -> 'conversas' ->> 'e7600000-0000-4000-8000-000000000001' from t_r where chave = 'geral'),
  'a7600000-0000-4000-8000-000000000002', 'a etiqueta de cada conversa vem na leitura geral');
select ok((select r ->> 'atendente_perfil_id' = 'a7600000-0000-4000-8000-000000000002'
                  and jsonb_array_length(r -> 'mencoes') = 1
                  and r -> 'mencoes' -> 0 ->> 'por_perfil_id' = 'a7600000-0000-4000-8000-000000000001'
                  and (select count(*) from jsonb_object_keys(r -> 'autores')) = 1
             from t_r where chave = 'conversa'),
  'a conversa aberta traz etiqueta, a menção e o autor da resposta: o colega lê o mesmo histórico');

select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000001', 'aal1');
select is(api.retomar_agente('e7600000-0000-4000-8000-000000000001') ->> 'estava_em', 'humano_comercial',
  'Devolver à Isadora continua funcionando');
select testes.encerrar();
select is((select atendente_perfil_id from conversa where id = 'e7600000-0000-4000-8000-000000000001'), null,
  'devolvida à Isadora, a etiqueta é limpa');

-- 6. Etiqueta que sobrou de pausa vencida -------------------------------------------
-- A conversa 2 (sem transferência) está assumida pelo comercial. Vira pausa
-- valendo e depois a data da pausa passa, como o relógio faria sem UPDATE.

select ok(not has_function_privilege('authenticated', 'privado.isadora_conduz(uuid, timestamptz, timestamptz)', 'execute'),
  'a conta de quem conduz não tem grant');

update conversa set agente_encerrado_em = null, agente_encerrado_motivo = null,
                    agente_pausado_ate = now() + interval '1 hour'
 where id = 'e7600000-0000-4000-8000-000000000002';
update conversa set agente_pausado_ate = now() - interval '1 minute'
 where id = 'e7600000-0000-4000-8000-000000000002';
select is((select atendente_perfil_id::text from conversa where id = 'e7600000-0000-4000-8000-000000000002'),
  'a7600000-0000-4000-8000-000000000001', 'pausa valendo mantém a etiqueta; o vencimento não gera UPDATE que a limpe');

select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000002', 'aal2');
insert into t_r select 'vencida_geral', api.atendimento_conversas();
insert into t_r select 'vencida_conversa', api.atendimento_conversa('e7600000-0000-4000-8000-000000000002');
-- marcar justamente quem sobrou na etiqueta: antes devolvia alterado falso
insert into t_r select 'vencida_mencao', api.transferir_conversa('e7600000-0000-4000-8000-000000000002',
  'a7600000-0000-4000-8000-000000000001', null);
select testes.encerrar();

select ok((select not (r -> 'conversas' ? 'e7600000-0000-4000-8000-000000000002') from t_r where chave = 'vencida_geral')
          and (select r ->> 'atendente_perfil_id' is null from t_r where chave = 'vencida_conversa'),
  'com a Isadora conduzindo de novo, as leituras não mostram a etiqueta que sobrou');
select ok((select r ->> 'alterado' = 'true' and r ->> 'de_perfil_id' is null from t_r where chave = 'vencida_mencao'),
  'a etiqueta que sobrou não conta: a menção vale e sai de ninguém');

update conversa set agente_pausado_ate = now() + interval '1 hour'
 where id = 'e7600000-0000-4000-8000-000000000002';
select is((select atendente_perfil_id from conversa where id = 'e7600000-0000-4000-8000-000000000002'), null,
  'pausa nova sobre a Isadora conduzindo limpa a etiqueta que sobrou');

select ok(privado.isadora_conduz('e7600000-0000-4000-8000-000000000002', null, now() - interval '1 minute'),
  'pausa vencida sem transferência: a Isadora conduz');
-- sobra de novo (a etiqueta gravada no mesmo UPDATE fica) e chega uma transferência
update conversa set agente_pausado_ate = now() - interval '1 minute',
                    atendente_perfil_id = 'a7600000-0000-4000-8000-000000000001'
 where id = 'e7600000-0000-4000-8000-000000000002';
insert into handoff (id, conversa_id, familia_id, motivo, destino, prioridade, resumo, status, sla_vence_em) values
  ('f7600000-0000-4000-8000-000000000002', 'e7600000-0000-4000-8000-000000000002',
   null, 'pediu_humano', 'comercial', 'alta',
   'Pedido sintético com pausa de data passada', 'aberto', now() + interval '1 hour');
select is((select atendente_perfil_id from conversa where id = 'e7600000-0000-4000-8000-000000000002'), null,
  'transferência nova não ressuscita a etiqueta que sobrou');
select ok(not privado.isadora_conduz('e7600000-0000-4000-8000-000000000002', null, now() - interval '1 minute'),
  'com transferência aberta a pausa de data passada continua valendo (0053)');

-- 7. Sem o texto do aviso, a menção é recusada ---------------------------------------

update parametro set valor = valor - 'aviso_titulo' where chave = 'conversa_mencao';
select testes.autenticar_authenticated('a7600000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $$ select api.transferir_conversa('e7600000-0000-4000-8000-000000000002', 'a7600000-0000-4000-8000-000000000002', null) $$,
  '22023', null, 'sem aviso_titulo no parâmetro a menção é recusada, em vez de sair com a chave técnica');
select testes.encerrar();

select * from finish();
rollback;
