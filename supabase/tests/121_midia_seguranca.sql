-- =============================================================================
-- supabase/tests/121_midia_seguranca.sql
--
-- Migration 0121_midia_seguranca.sql (R13, PRD D-41 e C-59):
--   1. Estrutura: execute só para authenticated; parâmetro com as chaves novas
--      e o max_bytes preservado.
--   2. api.abrir_midia_mensagem: papel, AAL2 pelo parâmetro, limite por
--      usuário, mensagem com arquivo, log sem conteúdo.
--   3. api.conferir_envio_midia: papel e limite por usuário.
--   4. privado.relacao_limite: trava por chave, para o teto valer também com
--      chamadas paralelas (uma com pg_locks, outra com duas conexões de verdade).
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(24);

insert into auth.users (id, email) values
  ('a1210000-0000-4000-8000-000000000001', 'comercial.p121@exemplo.invalid'),
  ('a1210000-0000-4000-8000-000000000002', 'enfermeira.p121@exemplo.invalid'),
  ('a1210000-0000-4000-8000-000000000003', 'comercial2.p121@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1210000-0000-4000-8000-000000000001', 'Perfil Teste P121 comercial',   'comercial.p121@exemplo.invalid',  true),
  ('a1210000-0000-4000-8000-000000000002', 'Perfil Teste P121 enfermeira',  'enfermeira.p121@exemplo.invalid', true),
  ('a1210000-0000-4000-8000-000000000003', 'Perfil Teste P121 comercial 2', 'comercial2.p121@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1210000-0000-4000-8000-000000000001', 'comercial'),
  ('a1210000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a1210000-0000-4000-8000-000000000003', 'comercial');

-- 1. Estrutura (antes de o teste mexer no parâmetro) ---------------------------------

select ok(has_function_privilege('authenticated', 'api.abrir_midia_mensagem(uuid)', 'execute')
          and has_function_privilege('authenticated', 'api.conferir_envio_midia()', 'execute'),
  'authenticated executa as duas funções');
select ok(not has_function_privilege('anon', 'api.abrir_midia_mensagem(uuid)', 'execute')
          and not has_function_privilege('anon', 'api.conferir_envio_midia()', 'execute')
          and not has_function_privilege('service_role', 'api.abrir_midia_mensagem(uuid)', 'execute'),
  'anon e service_role não executam');
select ok((select valor -> 'abrir_exige_mfa' = 'true'::jsonb
                  and jsonb_typeof(valor -> 'aberturas_por_minuto') = 'number'
                  and jsonb_typeof(valor -> 'envios_por_minuto') = 'number'
                  and jsonb_typeof(valor -> 'max_bytes') = 'number'
             from parametro where chave = 'conversa_midia'),
  'o parâmetro nasce com MFA ligado, os dois tetos e o max_bytes que já existia');

update parametro
   set valor = '{"max_bytes": 4000000, "abrir_exige_mfa": true, "aberturas_por_minuto": 3, "envios_por_minuto": 2}'
 where chave = 'conversa_midia';

insert into conversa (id, wa_jid, telefone_e164, classificacao, iniciada_por) values
  ('e1210000-0000-4000-8000-000000000001', '5511900001211-teste@s.whatsapp.net', '+5511900001211', 'lead', 'cliente');
insert into mensagem (id, conversa_id, direcao, enviado_por, tipo, conteudo, wa_message_id) values
  ('d1210000-0000-4000-8000-000000000001', 'e1210000-0000-4000-8000-000000000001', 'entrada', 'cliente', 'imagem',
   'Legenda sintética P121', 'wamid-foto-p121'),
  ('d1210000-0000-4000-8000-000000000002', 'e1210000-0000-4000-8000-000000000001', 'entrada', 'cliente', 'texto',
   'Texto sintético P121', 'wamid-texto-p121'),
  ('d1210000-0000-4000-8000-000000000003', 'e1210000-0000-4000-8000-000000000001', 'entrada', 'cliente', 'audio',
   null, null);

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 2. Abrir mídia ---------------------------------------------------------------------

select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($$ select api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001') $$,
  '42501', null, 'enfermeira não abre mídia da conversa');
select throws_ok($$ select api.conferir_envio_midia() $$, '42501', null, 'enfermeira não passa na conferência de envio');

-- comercial sem a verificação em duas etapas
select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000001', 'aal1');
insert into t_r select 'aal1', api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001');
select testes.encerrar();
select is((select r from t_r where chave = 'aal1'), '{"ok": false, "motivo": "exige_mfa"}'::jsonb,
  'comercial em AAL1 recebe exige_mfa, sem o id do provedor');
select is((select count(*)::int from log_auditoria where entidade = 'mensagem_midia'), 0,
  'recusa por MFA não grava abertura no log');

-- comercial em AAL2: texto, sem id do provedor e inexistente não abrem; a foto abre
select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'texto', api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000002');
insert into t_r select 'foto',  api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001');
insert into t_r select 'sem_id', api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000003');
-- quarta chamada no minuto, com teto 3
insert into t_r select 'limite', api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001');
select testes.encerrar();

select is((select r from t_r where chave = 'texto'), '{"ok": false, "motivo": "indisponivel"}'::jsonb,
  'mensagem de texto não abre');
select is((select r from t_r where chave = 'sem_id'), '{"ok": false, "motivo": "indisponivel"}'::jsonb,
  'mídia sem id do provedor não abre');
select is((select r from t_r where chave = 'foto'),
  '{"ok": true, "tipo": "imagem", "wa_message_id": "wamid-foto-p121"}'::jsonb,
  'em AAL2 a foto abre e a função devolve o tipo e o id do provedor');
select is((select r from t_r where chave = 'limite'), '{"ok": false, "motivo": "limite"}'::jsonb,
  'acima do teto por minuto a abertura é recusada');
select results_eq(
  $$ select usuario_id::text, acao, entidade_id, valor_antes is null, valor_depois is null
       from log_auditoria where entidade = 'mensagem_midia' $$,
  $$ values ('a1210000-0000-4000-8000-000000000001', 'leitura', 'd1210000-0000-4000-8000-000000000001', true, true) $$,
  'uma linha de log só para a abertura autorizada: quem, a ação e o id da mensagem');
select ok(not exists (select 1 from log_auditoria l where l.entidade = 'mensagem_midia'
                       and l::text ~ 'sintética|wamid|5511900001211'),
  'o log não leva legenda, id do provedor nem telefone');
select ok(not exists (select 1 from privado.limite_publico where chave_hmac like '%a1210000%'),
  'a chave do limite fica em HMAC, nunca o id do usuário');

-- o limite é por usuário: outro comercial abre no mesmo minuto
select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000003', 'aal2');
insert into t_r select 'outro', api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001');
select testes.encerrar();
select is((select r ->> 'ok' from t_r where chave = 'outro'), 'true', 'o teto de um usuário não trava o outro');

-- parâmetro desliga o MFA: AAL1 abre
update parametro set valor = valor || '{"abrir_exige_mfa": false}' where chave = 'conversa_midia';
select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000003', 'aal1');
insert into t_r select 'sem_mfa', api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001');
select testes.encerrar();
select is((select r ->> 'ok' from t_r where chave = 'sem_mfa'), 'true',
  'com abrir_exige_mfa falso o comercial em AAL1 abre');

-- chave do MFA ausente volta a exigir; teto ausente recusa (fail closed)
update parametro set valor = valor - 'abrir_exige_mfa' where chave = 'conversa_midia';
select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000003', 'aal1');
insert into t_r select 'mfa_ausente', api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001');
select testes.encerrar();
select is((select r ->> 'motivo' from t_r where chave = 'mfa_ausente'), 'exige_mfa',
  'sem a chave abrir_exige_mfa a abertura exige MFA');

update parametro set valor = valor - 'aberturas_por_minuto' where chave = 'conversa_midia';
select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($$ select api.abrir_midia_mensagem('d1210000-0000-4000-8000-000000000001') $$,
  '55000', null, 'sem o teto de aberturas a função recusa');
select testes.encerrar();
select is((select count(*)::int from log_auditoria where entidade = 'mensagem_midia'), 3,
  'três aberturas autorizadas, três linhas; nenhuma das recusas entrou');

-- 3. Conferência do envio ------------------------------------------------------------

select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000001', 'aal1');
insert into t_r select 'envio1', api.conferir_envio_midia();
insert into t_r select 'envio2', api.conferir_envio_midia();
insert into t_r select 'envio3', api.conferir_envio_midia();
select testes.encerrar();
select is((select r from t_r where chave = 'envio2'), '{"ok": true}'::jsonb,
  'o envio não exige MFA e passa dentro do teto');
select is((select r from t_r where chave = 'envio3'), '{"ok": false, "motivo": "limite"}'::jsonb,
  'acima do teto de envios por minuto a conferência recusa');

update parametro set valor = valor - 'envios_por_minuto' where chave = 'conversa_midia';
select testes.autenticar_authenticated('a1210000-0000-4000-8000-000000000001', 'aal1');
insert into t_r select 'envio_sem_teto', api.conferir_envio_midia();
select testes.encerrar();
select is((select r from t_r where chave = 'envio_sem_teto'), '{"ok": true}'::jsonb,
  'sem o teto de envios a conferência deixa passar, como o envio de texto');

-- 4. Chamadas paralelas ----------------------------------------------------------------
-- Sem trava, contar e inserir não é atômico: cada transação paralela não vê a
-- linha ainda não confirmada das outras e todas passam do teto.

create temp table t_trava (antes int, depois int) on commit drop;
insert into t_trava (antes)
  select count(*) from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted;
select privado.relacao_limite('midia_abrir', 'teste-trava-p121-a', 5, 1, true);
select privado.relacao_limite('midia_abrir', 'teste-trava-p121-a', 5, 1, true);
select privado.relacao_limite('midia_abrir', 'teste-trava-p121-b', 5, 1, true);
update t_trava set depois =
  (select count(*) from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted);
select is((select depois - antes from t_trava), 2,
  'cada chave do limite segura uma trava até o fim da transação (duas chaves, duas travas)');

-- Duas conexões de verdade, por dblink: a segunda chama enquanto a primeira
-- ainda não confirmou. Com teto 1, a segunda tem de esperar e ser recusada.
-- A chave é só deste trecho (a transação do teste nunca a toca, senão as
-- conexões esperariam por ela para sempre). Onde o dblink não conecta sem
-- senha (Supabase real: postgres não é superusuário), o trecho é pulado e
-- vale a conferência de cima.
create temp table t_dblink (ok boolean, segunda boolean) on commit drop;
do $do$
declare
  v_con text := pg_catalog.format('host=127.0.0.1 port=%s dbname=%s user=%s',
                  current_setting('port'), current_database(), current_user);
  v_chamada constant text :=
    $$ select privado.relacao_limite('midia_abrir', 'teste-paralelo-p121', 1, 1, true) $$;
  v_segunda boolean;
begin
  begin
    create extension if not exists dblink with schema extensions;
    perform extensions.dblink_connect('p121_a', v_con);
    perform extensions.dblink_connect('p121_b', v_con);
  exception when others then
    insert into t_dblink values (false, null);
    return;
  end;
  perform extensions.dblink_exec('p121_a', 'begin');
  perform * from extensions.dblink('p121_a', v_chamada) as t(r boolean);
  perform extensions.dblink_exec('p121_b', $$ set lock_timeout = '10s' $$);
  perform extensions.dblink_send_query('p121_b', v_chamada);
  perform pg_sleep(0.5);
  perform extensions.dblink_exec('p121_a', 'commit');
  select r into v_segunda from extensions.dblink_get_result('p121_b') as t(r boolean);
  -- As linhas das duas conexões foram confirmadas fora do rollback do teste.
  perform extensions.dblink_exec('p121_a',
    $$ delete from privado.limite_publico
        where chave_hmac = privado.hmac_auditoria('publico:midia_abrir:teste-paralelo-p121') $$);
  perform extensions.dblink_disconnect('p121_a');
  perform extensions.dblink_disconnect('p121_b');
  insert into t_dblink values (true, v_segunda);
end
$do$;
select case when (select ok from t_dblink)
  then is((select segunda from t_dblink), true,
         'duas conexões ao mesmo tempo, teto 1: a segunda espera a primeira confirmar e é recusada')
  else skip('dblink não conecta neste ambiente; a trava foi conferida por pg_locks') end;

select * from finish();
rollback;
