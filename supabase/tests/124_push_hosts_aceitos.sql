-- =============================================================================
-- supabase/tests/124_push_hosts_aceitos.sql
--
-- Migration 0124_push_hosts_aceitos.sql (REV-03):
--   1. Estrutura: parâmetro com a lista, execute só para authenticated.
--   2. Hosts aceitos: o próprio host e subdomínio, sem diferença de maiúscula.
--   3. Recusas: host fora da lista e as formas de burlar (sufixo colado, host
--      aceito no caminho, usuário no endereço, porta, barra invertida, http).
--   4. Parâmetro: item novo passa a valer; item sem forma de host ou sem ponto é ignorado;
--      lista vazia, que não é lista ou ausente recusa tudo (55000).
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(20);

insert into auth.users (id, email) values
  ('a1240000-0000-4000-8000-000000000001', 'comercial.p124@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1240000-0000-4000-8000-000000000001', 'Perfil Teste P124 comercial', 'comercial.p124@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1240000-0000-4000-8000-000000000001', 'comercial');

-- 1. Estrutura -----------------------------------------------------------------------

select ok((select jsonb_typeof(valor) = 'array' and jsonb_array_length(valor) > 0
                  and valor ? 'fcm.googleapis.com' and valor ? 'push.apple.com'
             from parametro where chave = 'push_hosts_aceitos'),
  'o parâmetro nasce como lista, com os serviços de partida');
select ok(has_function_privilege('authenticated', 'api.registrar_inscricao_push(text, jsonb)', 'execute')
          and not has_function_privilege('anon', 'api.registrar_inscricao_push(text, jsonb)', 'execute')
          and not has_function_privilege('service_role', 'api.registrar_inscricao_push(text, jsonb)', 'execute'),
  'só authenticated executa o registro');

update parametro set valor = '["fcm.googleapis.com", "push.apple.com", "notify.windows.com"]'
 where chave = 'push_hosts_aceitos';

-- 2. Aceitos -------------------------------------------------------------------------

select testes.autenticar_authenticated('a1240000-0000-4000-8000-000000000001', 'aal1');
select lives_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com/fcm/send/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$,
  'host igual ao da lista é aceito');
select lives_ok(
  $s$ select api.registrar_inscricao_push('https://web.push.apple.com/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$,
  'subdomínio de um host da lista é aceito');
select lives_ok(
  $s$ select api.registrar_inscricao_push('https://WNS2-Teste.Notify.Windows.COM/w/?token=sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$,
  'maiúscula no host não muda a conferência');

-- 3. Recusas -------------------------------------------------------------------------

select throws_ok(
  $s$ select api.registrar_inscricao_push('https://push.exemplo.invalid/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'host fora da lista é recusado');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com.exemplo.invalid/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'host aceito usado como prefixo de outro domínio é recusado');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://xfcm.googleapis.com/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'host que só termina igual, sem o ponto, é recusado');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://exemplo.invalid/fcm.googleapis.com', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'host aceito no caminho não vale');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://exemplo.invalid/?h=.fcm.googleapis.com', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'host aceito na consulta não vale');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com@exemplo.invalid/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'host aceito na parte de usuário do endereço é recusado');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://exemplo.invalid\@fcm.googleapis.com/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'barra invertida no endereço é recusada');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com:8443/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'endereço com porta é recusado');
select throws_ok(
  $s$ select api.registrar_inscricao_push('http://fcm.googleapis.com/sintetico-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'endereço sem https é recusado');
select testes.encerrar();
select is((select count(*)::int from privado.inscricao_push where endpoint like '%sintetico-p124%'), 3,
  'só as três inscrições aceitas foram gravadas');

-- 4. Parâmetro -----------------------------------------------------------------------

update parametro set valor = '["exemplo.invalid", "%", ".", 7, "com", "googleapis.com/"]' where chave = 'push_hosts_aceitos';
select testes.autenticar_authenticated('a1240000-0000-4000-8000-000000000001', 'aal1');
select lives_ok(
  $s$ select api.registrar_inscricao_push('https://push.exemplo.invalid/novo-p124', '{"p256dh":"a","auth":"b"}') $s$,
  'host acrescentado ao parâmetro passa a ser aceito, sem deploy');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com/fora-p124', '{"p256dh":"a","auth":"b"}') $s$, '23514', null,
  'host tirado do parâmetro deixa de ser aceito; item sem forma de host ou sem ponto não libera nada');
select testes.encerrar();

update parametro set valor = '[]' where chave = 'push_hosts_aceitos';
select testes.autenticar_authenticated('a1240000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com/vazia-p124', '{"p256dh":"a","auth":"b"}') $s$, '55000', null,
  'lista vazia recusa tudo');
select testes.encerrar();

update parametro set valor = '"fcm.googleapis.com"' where chave = 'push_hosts_aceitos';
select testes.autenticar_authenticated('a1240000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com/texto-p124', '{"p256dh":"a","auth":"b"}') $s$, '55000', null,
  'parâmetro que não é lista recusa tudo');
select testes.encerrar();

delete from parametro where chave = 'push_hosts_aceitos';
select testes.autenticar_authenticated('a1240000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $s$ select api.registrar_inscricao_push('https://fcm.googleapis.com/ausente-p124', '{"p256dh":"a","auth":"b"}') $s$, '55000', null,
  'sem o parâmetro ninguém inscreve aparelho');
select testes.encerrar();

select * from finish();
rollback;
