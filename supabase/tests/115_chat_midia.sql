-- =============================================================================
-- supabase/tests/115_chat_midia.sql
--
-- Migration 0115_chat_midia.sql (R11, PRD D-41):
--   1. Estrutura: parâmetro e execute só para authenticated.
--   2. api.registrar_midia_conversa: papel, tipo em lista fechada, conversa
--      existente, legenda mascarada, autor, sem arquivo e sem duplicar.
--   3. api.conversa_midia_limites: o comercial lê o limite sem ler parametro.
--   4. Emoji: a máscara de documentos e as duas funções de registro devolvem
--      o emoji igual ao que entrou (ZWJ, tom de pele, tecla e bandeira).
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(17);

insert into auth.users (id, email) values
  ('a1150000-0000-4000-8000-000000000001', 'comercial.p115@exemplo.invalid'),
  ('a1150000-0000-4000-8000-000000000002', 'enfermeira.p115@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1150000-0000-4000-8000-000000000001', 'Perfil Teste P115 comercial',  'comercial.p115@exemplo.invalid',  true),
  ('a1150000-0000-4000-8000-000000000002', 'Perfil Teste P115 enfermeira', 'enfermeira.p115@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1150000-0000-4000-8000-000000000001', 'comercial'),
  ('a1150000-0000-4000-8000-000000000002', 'enfermeira');

insert into parametro (chave, valor) values
  ('agente_modo', '"producao"'),
  ('conversa_midia', '{"max_bytes": 1234567}')
on conflict (chave) do update set valor = excluded.valor;

insert into familia (id, nome_exibicao, dpp) values
  ('c1150000-0000-4000-8000-000000000001', 'Família Teste Mídia P115', current_date + 60);
insert into conversa (id, wa_jid, telefone_e164, familia_id, classificacao, iniciada_por) values
  ('e1150000-0000-4000-8000-000000000001', '5511900001151-teste@s.whatsapp.net', '+5511900001151',
   'c1150000-0000-4000-8000-000000000001', 'lead', 'cliente');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 1. Estrutura ---------------------------------------------------------------------

select ok(has_function_privilege('authenticated', 'api.registrar_midia_conversa(uuid, text, text, text)', 'execute')
          and has_function_privilege('authenticated', 'api.conversa_midia_limites()', 'execute'),
  'authenticated executa as duas funções');
select ok(not has_function_privilege('anon', 'api.registrar_midia_conversa(uuid, text, text, text)', 'execute')
          and not has_function_privilege('anon', 'api.conversa_midia_limites()', 'execute'),
  'anon não executa nenhuma');

-- 2. Registro da mídia ---------------------------------------------------------------

select testes.autenticar_authenticated('a1150000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(
  $$ select api.registrar_midia_conversa('e1150000-0000-4000-8000-000000000001', 'imagem', null, null) $$,
  '42501', null, 'enfermeira não registra mídia');
select throws_ok($$ select api.conversa_midia_limites() $$, '42501', null, 'enfermeira não lê o limite');

select testes.autenticar_authenticated('a1150000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $$ select api.registrar_midia_conversa('e1150000-0000-4000-8000-000000000001', 'video', null, null) $$,
  '22023', null, 'tipo fora da lista é recusado');
select throws_ok(
  $$ select api.registrar_midia_conversa('e1150000-0000-4000-8000-000000000001', 'texto', 'Texto sintético', null) $$,
  '22023', null, 'texto não entra por aqui');
select throws_ok(
  $$ select api.registrar_midia_conversa('e1150000-0000-4000-8000-0000000000ff', 'imagem', null, null) $$,
  'P0002', null, 'conversa que não existe é recusada');

insert into t_r select 'foto', api.registrar_midia_conversa('e1150000-0000-4000-8000-000000000001',
  'imagem', 'Legenda sintética 😊, CPF 529.982.247-25', 'wamid-foto-p115');
insert into t_r select 'foto2', api.registrar_midia_conversa('e1150000-0000-4000-8000-000000000001',
  'imagem', 'Legenda sintética', 'wamid-foto-p115');
insert into t_r select 'voz', api.registrar_midia_conversa('e1150000-0000-4000-8000-000000000001',
  'audio', '   ', 'wamid-voz-p115');
insert into t_r select 'doc', api.registrar_midia_conversa('e1150000-0000-4000-8000-000000000001',
  'documento');
insert into t_r select 'limites', api.conversa_midia_limites();
insert into t_r select 'emoji', api.registrar_resposta_conversa('e1150000-0000-4000-8000-000000000001',
  'Oi 👨‍👩‍👧 👍🏽 1️⃣ 🇧🇷 ❤️ tudo bem?', 'wamid-emoji-p115');
select testes.encerrar();

select is((select r ->> 'duplicada' from t_r where chave = 'foto'), 'false', 'a foto é gravada');
select is((select r ->> 'duplicada' from t_r where chave = 'foto2'), 'true', 'o mesmo wa_message_id não duplica');
select results_eq(
  $$ select tipo, enviado_por::text, direcao::text, enviada_por_perfil_id::text, midia_path is null,
            conteudo like 'Legenda sintética 😊%', conteudo not like '%529.982.247-25%'
       from mensagem where wa_message_id = 'wamid-foto-p115' $$,
  $$ values ('imagem', 'humano', 'saida', 'a1150000-0000-4000-8000-000000000001', true, true, true) $$,
  'a foto fica como imagem humana, com quem enviou, sem arquivo, com o emoji e o CPF mascarado');
select results_eq(
  $$ select tipo, conteudo is null from mensagem where wa_message_id = 'wamid-voz-p115' $$,
  $$ values ('audio', true) $$,
  'nota de voz sem legenda fica com o conteúdo nulo');
select is((select count(*)::int from mensagem
            where conversa_id = 'e1150000-0000-4000-8000-000000000001' and tipo = 'documento'
              and wa_message_id is null),
  1, 'documento sem id do provedor também é gravado');
select ok((select ultima_saida_em is not null from conversa where id = 'e1150000-0000-4000-8000-000000000001'),
  'a conversa marca a última saída');

-- 3. Limite --------------------------------------------------------------------------

select is((select r ->> 'max_bytes' from t_r where chave = 'limites'), '1234567',
  'o comercial lê o limite do parâmetro');

-- 4. Emoji ---------------------------------------------------------------------------

select is(privado.mascarar_documentos('Oi 👨‍👩‍👧 👍🏽 1️⃣ 🇧🇷 ❤️ tudo bem?'),
  'Oi 👨‍👩‍👧 👍🏽 1️⃣ 🇧🇷 ❤️ tudo bem?', 'a máscara de documentos não toca em emoji');
select is((select conteudo from mensagem where wa_message_id = 'wamid-emoji-p115'),
  'Oi 👨‍👩‍👧 👍🏽 1️⃣ 🇧🇷 ❤️ tudo bem?', 'a resposta de texto guarda o emoji igual ao digitado');
select is((select pg_catalog.octet_length(conteudo) from mensagem where wa_message_id = 'wamid-emoji-p115'),
  pg_catalog.octet_length('Oi 👨‍👩‍👧 👍🏽 1️⃣ 🇧🇷 ❤️ tudo bem?'), 'e byte a byte');

select * from finish();
rollback;
