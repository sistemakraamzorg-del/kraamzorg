-- =============================================================================
-- supabase/tests/122_texto_conversa_limite.sql
--
-- Migration 0122_texto_conversa_limite.sql (R14, PRD D-41):
--   1. Estrutura: execute só para authenticated; parâmetro com a chave nova e
--      as da 0121 preservadas; escopo novo aceito, escopo estranho recusado.
--   2. api.conferir_envio_texto: papel, limite por usuário, contador separado
--      do da mídia, teto ausente deixa passar, chave em HMAC.
--
-- A trava contra chamadas paralelas é de privado.relacao_limite e já está
-- conferida em 121_midia_seguranca.sql.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(12);

insert into auth.users (id, email) values
  ('a1220000-0000-4000-8000-000000000001', 'comercial.p122@exemplo.invalid'),
  ('a1220000-0000-4000-8000-000000000002', 'enfermeira.p122@exemplo.invalid'),
  ('a1220000-0000-4000-8000-000000000003', 'comercial2.p122@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1220000-0000-4000-8000-000000000001', 'Perfil Teste P122 comercial',   'comercial.p122@exemplo.invalid',  true),
  ('a1220000-0000-4000-8000-000000000002', 'Perfil Teste P122 enfermeira',  'enfermeira.p122@exemplo.invalid', true),
  ('a1220000-0000-4000-8000-000000000003', 'Perfil Teste P122 comercial 2', 'comercial2.p122@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1220000-0000-4000-8000-000000000001', 'comercial'),
  ('a1220000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a1220000-0000-4000-8000-000000000003', 'comercial');

-- 1. Estrutura (antes de o teste mexer no parâmetro) ---------------------------------

select ok(has_function_privilege('authenticated', 'api.conferir_envio_texto()', 'execute'),
  'authenticated executa a conferência do texto');
select ok(not has_function_privilege('anon', 'api.conferir_envio_texto()', 'execute')
          and not has_function_privilege('service_role', 'api.conferir_envio_texto()', 'execute'),
  'anon e service_role não executam');
select ok((select jsonb_typeof(valor -> 'textos_por_minuto') = 'number'
                  and jsonb_typeof(valor -> 'envios_por_minuto') = 'number'
                  and jsonb_typeof(valor -> 'aberturas_por_minuto') = 'number'
                  and jsonb_typeof(valor -> 'max_bytes') = 'number'
                  and valor ? 'abrir_exige_mfa'
             from parametro where chave = 'conversa_midia'),
  'o parâmetro ganha textos_por_minuto e mantém as chaves que já existiam');
select lives_ok($$ insert into privado.limite_publico (escopo, chave_hmac) values ('texto_enviar', 'hmac-sintetico-p122') $$,
  'o escopo texto_enviar é aceito');
select throws_ok($$ insert into privado.limite_publico (escopo, chave_hmac) values ('escopo_inventado', 'hmac-sintetico-p122') $$,
  '23514', null, 'escopo fora da lista continua recusado');

update parametro
   set valor = valor || '{"textos_por_minuto": 2, "envios_por_minuto": 2}'
 where chave = 'conversa_midia';

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 2. Conferência do envio de texto ---------------------------------------------------

select testes.autenticar_authenticated('a1220000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($$ select api.conferir_envio_texto() $$, '42501', null,
  'enfermeira não passa na conferência de envio de texto');

-- comercial em AAL1: o envio de texto não exige MFA
select testes.autenticar_authenticated('a1220000-0000-4000-8000-000000000001', 'aal1');
insert into t_r select 'texto1', api.conferir_envio_texto();
insert into t_r select 'texto2', api.conferir_envio_texto();
insert into t_r select 'texto3', api.conferir_envio_texto();
-- o contador da mídia é outro: ainda passa depois de o texto bater no teto
insert into t_r select 'midia1', api.conferir_envio_midia();
select testes.encerrar();
select is((select r from t_r where chave = 'texto2'), '{"ok": true}'::jsonb,
  'dentro do teto a conferência do texto passa');
select is((select r from t_r where chave = 'texto3'), '{"ok": false, "motivo": "limite"}'::jsonb,
  'acima do teto de textos por minuto a conferência recusa');
select is((select r from t_r where chave = 'midia1'), '{"ok": true}'::jsonb,
  'o teto do texto não gasta o da mídia');

-- o limite é por usuário
select testes.autenticar_authenticated('a1220000-0000-4000-8000-000000000003', 'aal1');
insert into t_r select 'outro', api.conferir_envio_texto();
select testes.encerrar();
select is((select r from t_r where chave = 'outro'), '{"ok": true}'::jsonb,
  'o teto de um usuário não trava o outro');
select ok(not exists (select 1 from privado.limite_publico where chave_hmac like '%a1220000%'),
  'a chave do limite fica em HMAC, nunca o id do usuário');

-- sem a chave, o texto segue sem teto
update parametro set valor = valor - 'textos_por_minuto' where chave = 'conversa_midia';
select testes.autenticar_authenticated('a1220000-0000-4000-8000-000000000001', 'aal1');
insert into t_r select 'sem_teto', api.conferir_envio_texto();
select testes.encerrar();
select is((select r from t_r where chave = 'sem_teto'), '{"ok": true}'::jsonb,
  'sem o teto de textos a conferência deixa passar');

select * from finish();
rollback;
