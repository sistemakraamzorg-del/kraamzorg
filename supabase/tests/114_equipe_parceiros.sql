-- =============================================================================
-- supabase/tests/114_equipe_parceiros.sql
--
-- Migrations 0113 e 0114 (PRD D-40): coluna "Equipe e parceiros".
--   1. Privilégios das funções novas.
--   2. Reconhecimento automático pelo telefone da profissional (gatilho na
--      conversa e na profissional), sem tocar em conversa de família.
--   3. Modo da Isadora: enfermeira e prestador são nao_lead (nunca vendas) e
--      o envio é recusado.
--   4. api.marcar_equipe e api.voltar_para_leads: papéis, categorias, recusa
--      de cliente, nenhuma etapa movida, nenhuma mensagem criada, log.
--   5. api.pipeline_equipe: só as conversas marcadas, com a categoria.
--   6. Leitura de etapa (D-39) não lista conversa marcada.
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;
select plan(39);

-- 1. privilégios ------------------------------------------------------------------
select is(has_function_privilege('authenticated', 'api.marcar_equipe(text, uuid, uuid)', 'execute'), true, 'authenticated chama marcar_equipe');
select is(has_function_privilege('anon', 'api.marcar_equipe(text, uuid, uuid)', 'execute'), false, 'anon não chama marcar_equipe');
select is(has_function_privilege('anon', 'api.pipeline_equipe()', 'execute'), false, 'anon não lê a coluna');
select is(has_function_privilege('authenticated', 'privado.classificar_contato(uuid, public.classificacao_contato)', 'execute'), false, 'authenticated não chama a função interna');
select is(has_function_privilege('n8n_agente', 'api.marcar_equipe(text, uuid, uuid)', 'execute'), false, 'n8n_agente não marca equipe');

-- preparação ------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a1140000-0000-4000-8000-000000000001', 'comercial.r11@exemplo.invalid'),
  ('a1140000-0000-4000-8000-000000000002', 'enfermeira.r11@exemplo.invalid'),
  ('a1140000-0000-4000-8000-000000000003', 'financeiro.r11@exemplo.invalid'),
  ('a1140000-0000-4000-8000-000000000004', 'coordenacao.r11@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1140000-0000-4000-8000-000000000001', 'Perfil Teste R11 comercial',   'comercial.r11@exemplo.invalid',   true),
  ('a1140000-0000-4000-8000-000000000002', 'Perfil Teste R11 enfermeira',  'enfermeira.r11@exemplo.invalid',  true),
  ('a1140000-0000-4000-8000-000000000003', 'Perfil Teste R11 financeiro',  'financeiro.r11@exemplo.invalid',  true),
  ('a1140000-0000-4000-8000-000000000004', 'Perfil Teste R11 coordenacao', 'coordenacao.r11@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1140000-0000-4000-8000-000000000001', 'comercial'),
  ('a1140000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a1140000-0000-4000-8000-000000000003', 'financeiro'),
  ('a1140000-0000-4000-8000-000000000004', 'coordenacao');

update parametro set valor = '"producao"' where chave = 'agente_modo';

insert into profissional (id, nome, funcao, telefone_e164, ativa) values
  ('b1140000-0000-4000-8000-000000000001', 'Profissional Teste R11', 'enfermeira_obstetrica', '+5511911140001', true),
  ('b1140000-0000-4000-8000-000000000002', 'Profissional Teste R11 inativa', 'enfermeira_obstetrica', '+5511911140002', false);

insert into familia (id, nome_exibicao) values
  ('f1140000-0000-4000-8000-000000000001', 'Família Teste R11 lead'),
  ('f1140000-0000-4000-8000-000000000002', 'Família Teste R11 cliente'),
  ('f1140000-0000-4000-8000-000000000003', 'Família Teste R11 da profissional');
insert into oportunidade (id, familia_id, pipeline, estagio_p1) values
  ('e1140000-0000-4000-8000-000000000001', 'f1140000-0000-4000-8000-000000000001', 1, 'novo');

-- 2. reconhecimento automático ------------------------------------------------------
insert into conversa (id, wa_jid, telefone_e164, iniciada_por) values
  ('c1140000-0000-4000-8000-000000000001', 'r11-1@s.whatsapp.net', '+55 11 91114-0001', 'cliente'),
  ('c1140000-0000-4000-8000-000000000002', 'r11-2@s.whatsapp.net', '+5511911140002', 'cliente'),
  ('c1140000-0000-4000-8000-000000000003', 'r11-3@s.whatsapp.net', '+5511911140003', 'cliente'),
  ('c1140000-0000-4000-8000-000000000004', 'r11-4@s.whatsapp.net', '+5511911140004', 'cliente');
insert into conversa (id, wa_jid, telefone_e164, iniciada_por, familia_id, classificacao) values
  ('c1140000-0000-4000-8000-000000000005', 'r11-5@s.whatsapp.net', '+5511911140005', 'cliente', 'f1140000-0000-4000-8000-000000000001', 'lead'),
  ('c1140000-0000-4000-8000-000000000006', 'r11-6@s.whatsapp.net', '+5511911140006', 'cliente', 'f1140000-0000-4000-8000-000000000002', 'cliente'),
  ('c1140000-0000-4000-8000-000000000007', 'r11-7@s.whatsapp.net', '+5511911140001', 'cliente', 'f1140000-0000-4000-8000-000000000003', 'nao_classificado');

select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000001'), 'enfermeira',
  'conversa nova com telefone de profissional ativa nasce enfermeira (telefone com máscara)');
select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000002'), 'nao_classificado',
  'profissional inativa não é reconhecida');
select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000003'), 'nao_classificado',
  'telefone desconhecido fica sem classificação');
select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000007'), 'nao_classificado',
  'conversa já ligada a uma família não é reclassificada sozinha');

update profissional set ativa = true where id = 'b1140000-0000-4000-8000-000000000002';
select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000002'), 'enfermeira',
  'ativar a profissional reconhece a conversa que já existia');
insert into profissional (nome, funcao, telefone_e164, ativa) values ('Profissional Teste R11 nova', 'enfermeira_neonatal', '+5511911140003', true);
select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000003'), 'enfermeira',
  'cadastrar a profissional reconhece a conversa que já existia');
select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000005'), 'lead',
  'lead não muda por causa do cadastro de profissionais');

-- 3. modo da Isadora ----------------------------------------------------------------
update conversa set classificacao = 'prestador' where id = 'c1140000-0000-4000-8000-000000000004';
select is(privado.agente_estado_conversa('c1140000-0000-4000-8000-000000000004') ->> 'modo', 'nao_lead',
  'prestador: modo nao_lead, nunca vendas');
select is(privado.agente_estado_conversa('c1140000-0000-4000-8000-000000000004') ->> 'motivo', 'prestador',
  'prestador: o motivo é a categoria');
update conversa set classificacao = 'enfermeira' where id = 'c1140000-0000-4000-8000-000000000004';
select is(privado.agente_estado_conversa('c1140000-0000-4000-8000-000000000004') ->> 'modo', 'nao_lead',
  'enfermeira sem cadastro de profissional: modo nao_lead');
select is(privado.agente_estado_conversa('c1140000-0000-4000-8000-000000000001') ->> 'modo', 'silencio',
  'número de profissional ativa continua no silêncio de sempre');
set local role n8n_agente;
select is(agente.pode_responder('c1140000-0000-4000-8000-000000000004') ->> 'modo', 'nao_lead',
  'pode_responder devolve nao_lead para a enfermeira marcada');
reset role;
update conversa set classificacao = 'nao_classificado' where id = 'c1140000-0000-4000-8000-000000000004';

-- 4. marcação manual ----------------------------------------------------------------
insert into mensagem (conversa_id, direcao, enviado_por, tipo, conteudo)
values ('c1140000-0000-4000-8000-000000000005', 'entrada', 'cliente', 'texto', 'Oi, sou fornecedora de fraldas.');
create temp table antes on commit drop as select count(*) as n from mensagem;
grant select on antes to public;

select testes.autenticar_authenticated('a1140000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($$ select api.marcar_equipe('fornecedor', 'c1140000-0000-4000-8000-000000000004') $$,
  '42501', null, 'enfermeira não marca equipe');
select throws_ok($$ select * from api.pipeline_equipe() $$, '42501', null, 'enfermeira não lê a coluna');
select testes.autenticar_authenticated('a1140000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($$ select api.voltar_para_leads('c1140000-0000-4000-8000-000000000004') $$,
  '42501', null, 'financeiro não devolve para leads');

select testes.autenticar_authenticated('a1140000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($$ select api.marcar_equipe('cliente', 'c1140000-0000-4000-8000-000000000004') $$,
  '22023', null, 'categoria fora da lista é recusada');
select throws_ok($$ select api.marcar_equipe('fornecedor') $$,
  '22023', null, 'sem conversa nem família é recusado');
select throws_ok($$ select api.marcar_equipe('fornecedor', 'c1140000-0000-4000-8000-000000000006') $$,
  'P0001', 'equipe:conversa_de_cliente', 'conversa de quem já contratou não é marcada');
select is(api.marcar_equipe('prestador', 'c1140000-0000-4000-8000-000000000004') ->> 'conversas', '1',
  'comercial marca a conversa sem família como prestador');
-- pelo cartão do quadro: a família do lead
select is(api.marcar_equipe('fornecedor', null, 'f1140000-0000-4000-8000-000000000001') ->> 'conversas', '1',
  'comercial marca pela família do cartão');
select testes.encerrar();

select is((select classificacao::text from conversa where id = 'c1140000-0000-4000-8000-000000000005'), 'fornecedor',
  'a conversa da família ficou como fornecedor');
select is((select estagio_p1::text from oportunidade where id = 'e1140000-0000-4000-8000-000000000001'), 'novo',
  'marcar não move a etapa da oportunidade');
select is((select count(*) from mensagem), (select n from antes), 'marcar não cria mensagem');
select is((select count(*)::integer from log_auditoria where acao = 'contato_classificado'
            and entidade_id = 'c1140000-0000-4000-8000-000000000005'), 1, 'a marcação fica no log de auditoria');
select is(privado.agente_estado_conversa('c1140000-0000-4000-8000-000000000005') ->> 'modo', 'nao_lead',
  'lead marcado como fornecedor: a Isadora para de responder como lead');

set local role n8n_agente;
select is(agente.pode_enviar('c1140000-0000-4000-8000-000000000005', 'conteudo') ->> 'motivo', 'nao_lead',
  'conteúdo e follow-up não saem para contato marcado como equipe');
reset role;

-- 6. leitura de etapa (D-39) ---------------------------------------------------------
update parametro set valor = '"nativo"' where chave = 'agente_motor';
update parametro set valor = jsonb_set(valor, '{ativo}', 'true') where chave = 'agente_leitura_etapa';
set local role n8n_agente;
select is((select count(*)::integer from jsonb_array_elements(agente.conversas_para_leitura(500, true, null) -> 'itens') i
           where i ->> 'conversa_id' = 'c1140000-0000-4000-8000-000000000005'), 0,
  'conversa marcada como equipe não entra na leitura de etapa');
reset role;

-- 5. a coluna -------------------------------------------------------------------------
select testes.autenticar_authenticated('a1140000-0000-4000-8000-000000000004', 'aal2');
select is((select categoria from api.pipeline_equipe() where conversa_id = 'c1140000-0000-4000-8000-000000000005'), 'fornecedor',
  'a coluna traz a conversa marcada, com a categoria');
select is((select familia_id from api.pipeline_equipe() where conversa_id = 'c1140000-0000-4000-8000-000000000005'),
  'f1140000-0000-4000-8000-000000000001'::uuid, 'e a família ligada, para o quadro tirar o cartão de lead');
select is((select nome || '|' || automatico from api.pipeline_equipe() where conversa_id = 'c1140000-0000-4000-8000-000000000001'),
  'Profissional Teste R11|true', 'profissional reconhecida aparece com o nome do cadastro');
select is((select count(*)::integer from api.pipeline_equipe()
           where conversa_id in ('c1140000-0000-4000-8000-000000000006', 'c1140000-0000-4000-8000-000000000007')), 0,
  'cliente e conversa de família não classificada ficam fora da coluna');

-- voltar para leads
select throws_ok($$ select api.voltar_para_leads('c1140000-0000-4000-8000-000000000001') $$,
  'P0001', 'equipe:numero_de_profissional', 'número de profissional ativa não volta para leads');
select is(api.voltar_para_leads('c1140000-0000-4000-8000-000000000005') ->> 'classificacao', 'lead',
  'com oportunidade aberta, volta como lead');
select is(api.voltar_para_leads('c1140000-0000-4000-8000-000000000004') ->> 'classificacao', 'nao_classificado',
  'sem família, volta sem classificação');
select testes.encerrar();

select * from finish();
rollback;
