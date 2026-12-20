-- =============================================================================
-- supabase/tests/171_familia_anexo.sql
--
-- Migration 0171 (lote C): PDF anexado à família.
--   * acesso: só diretoria em AAL2; anon e service_role sem execute; tabela
--     sem leitura direta;
--   * registrar: família inexistente, tamanho, sha256, objeto ausente no
--     storage, duplicata (mesmo arquivo na família; mesmo id), mesmo arquivo
--     em outra família aceito;
--   * listar: metadados sem caminho; obter: família trocada recusa;
--   * nenhum efeito fora da tabela e do log.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(27);

insert into auth.users (id, email) values
  ('a1710000-0000-4000-8000-000000000001', 'dir.p171@exemplo.invalid'),
  ('a1710000-0000-4000-8000-000000000002', 'com.p171@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1710000-0000-4000-8000-000000000001', 'Diretoria P171', 'dir.p171@exemplo.invalid', true),
  ('a1710000-0000-4000-8000-000000000002', 'Comercial P171', 'com.p171@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1710000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1710000-0000-4000-8000-000000000002', 'comercial');

create schema if not exists storage;
-- sem storage.objects não há como conferir: recusa (item 3)
alter schema storage rename to storage_p171;
select is(privado.objeto_documento_existe('familias/x/y.pdf'), false,
  'sem storage.objects a conferência recusa');
alter schema storage_p171 rename to storage;

-- storage mínimo para provar a conferência do objeto (o pg isolado não tem)
create table if not exists storage.objects (bucket_id text not null, name text not null, primary key (bucket_id, name));

create function testes.p171_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp table res (k text primary key, v text);
grant all on res to authenticated;

select testes.autenticar_authenticated('a1710000-0000-4000-8000-000000000001', 'aal2');
insert into res
  select 'f1', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Um P171', '+5511900001711', current_date + 30, 'assinado') r
  union all
  select 'f2', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Dois P171', '+5511900001712', current_date + 30, 'assinado') r;
select testes.encerrar();

create function testes.p171_v(k text) returns text language sql as $$ select v from res where res.k = $1 $$;
create function pg_temp.contar_efeitos() returns bigint language sql as $$
  select (select count(*) from tarefa) + (select count(*) from mensagem) + (select count(*) from notificacao)
       + (select count(*) from cobranca) + (select count(*) from net._chamadas) $$;
insert into res values ('efeitos', pg_temp.contar_efeitos()::text);

-- 1. permissões
select ok(has_function_privilege('authenticated', 'api.registrar_familia_anexo(uuid,uuid,integer,text)', 'EXECUTE')
      and has_function_privilege('authenticated', 'api.listar_familia_anexos(uuid)', 'EXECUTE')
      and has_function_privilege('authenticated', 'api.obter_familia_anexo(uuid,uuid)', 'EXECUTE'),
  'authenticated executa as três funções');
select ok(not has_function_privilege('anon', 'api.registrar_familia_anexo(uuid,uuid,integer,text)', 'EXECUTE')
      and not has_function_privilege('anon', 'api.listar_familia_anexos(uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'api.obter_familia_anexo(uuid,uuid)', 'EXECUTE')
      and not has_function_privilege('service_role', 'api.registrar_familia_anexo(uuid,uuid,integer,text)', 'EXECUTE')
      and not has_function_privilege('service_role', 'api.obter_familia_anexo(uuid,uuid)', 'EXECUTE'),
  'anon e service_role não executam');
select ok(not has_table_privilege('authenticated', 'public.familia_anexo', 'SELECT')
      and not has_table_privilege('anon', 'public.familia_anexo', 'SELECT')
      and not has_table_privilege('service_role', 'public.familia_anexo', 'SELECT')
      and (select relrowsecurity from pg_class where oid = 'public.familia_anexo'::regclass),
  'tabela sem leitura direta e com RLS');
select ok((select bool_and(p.prosecdef and array_to_string(p.proconfig, ',') = 'search_path=""')
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'api' and p.proname in ('registrar_familia_anexo', 'listar_familia_anexos', 'obter_familia_anexo')),
  'security definer com search_path fixo');

-- 2. papel e AAL
select testes.autenticar_authenticated('a1710000-0000-4000-8000-000000000002', 'aal2');
select matches(testes.p171_erro(format($$ select api.listar_familia_anexos(%L) $$, testes.p171_v('f1'))),
  '^42501 ', 'comercial não lista');
select matches(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, gen_random_uuid(), 10, repeat('a', 64)) $$, testes.p171_v('f1'))),
  '^42501 ', 'comercial não registra');
select testes.encerrar();
select testes.autenticar_authenticated('a1710000-0000-4000-8000-000000000001', 'aal1');
select matches(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, gen_random_uuid(), 10, repeat('a', 64)) $$, testes.p171_v('f1'))),
  '^42501 ', 'diretoria sem AAL2 não registra');
select testes.encerrar();

-- 3. validação
insert into res values ('a1', 'b1710000-0000-4000-8000-000000000001'), ('a2', 'b1710000-0000-4000-8000-000000000002'),
                       ('a3', 'b1710000-0000-4000-8000-000000000003');
select testes.autenticar_authenticated('a1710000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p171_erro($$ select api.registrar_familia_anexo(gen_random_uuid(), gen_random_uuid(), 10, repeat('a', 64)) $$),
  '22023 registrar_familia_anexo: familia_inexistente', 'família inexistente');
select is(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, %L, 0, repeat('a', 64)) $$, testes.p171_v('f1'), testes.p171_v('a1'))),
  '22023 registrar_familia_anexo: tamanho_invalido', 'tamanho zero');
select is(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, %L, 4194305, repeat('a', 64)) $$, testes.p171_v('f1'), testes.p171_v('a1'))),
  '22023 registrar_familia_anexo: tamanho_invalido', 'acima de 4 MB');
select is(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, %L, 10, repeat('A', 64)) $$, testes.p171_v('f1'), testes.p171_v('a1'))),
  '22023 registrar_familia_anexo: sha256_invalido', 'sha256 fora do formato');
select is(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, %L, 10, repeat('a', 64)) $$, testes.p171_v('f1'), testes.p171_v('a1'))),
  '22023 registrar_familia_anexo: objeto_ausente', 'objeto ainda não está no storage');
select testes.encerrar();

-- 4. registrar e duplicata
insert into storage.objects values
  ('documentos', 'familias/' || testes.p171_v('f1') || '/' || testes.p171_v('a1') || '.pdf'),
  ('documentos', 'familias/' || testes.p171_v('f1') || '/' || testes.p171_v('a2') || '.pdf'),
  ('documentos', 'familias/' || testes.p171_v('f2') || '/' || testes.p171_v('a3') || '.pdf');
select testes.autenticar_authenticated('a1710000-0000-4000-8000-000000000001', 'aal2');
select is(api.registrar_familia_anexo(testes.p171_v('f1')::uuid, testes.p171_v('a1')::uuid, 1234, repeat('a', 64)),
  testes.p171_v('a1')::uuid, 'registra e devolve o id');
select is(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, %L, 1234, repeat('a', 64)) $$, testes.p171_v('f1'), testes.p171_v('a2'))),
  '22023 registrar_familia_anexo: anexo_duplicado', 'mesmo arquivo de novo na família: duplicata');
select is(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, %L, 1234, repeat('b', 64)) $$, testes.p171_v('f1'), testes.p171_v('a1'))),
  '22023 registrar_familia_anexo: anexo_duplicado', 'mesmo id de anexo de novo: duplicata');
select is(api.registrar_familia_anexo(testes.p171_v('f2')::uuid, testes.p171_v('a3')::uuid, 1234, repeat('a', 64)),
  testes.p171_v('a3')::uuid, 'o mesmo arquivo em outra família é aceito');
select is(testes.p171_erro(format($$ select api.registrar_familia_anexo(%L, %L, 1234, repeat('c', 64)) $$, testes.p171_v('f2'), testes.p171_v('a2'))),
  '22023 registrar_familia_anexo: objeto_ausente', 'objeto de uma família não liga em outra (caminho derivado da família)');

-- 5. listar e obter
select is(jsonb_array_length(api.listar_familia_anexos(testes.p171_v('f1')::uuid)), 1, 'lista o anexo da família');
select is((api.listar_familia_anexos(testes.p171_v('f1')::uuid) -> 0) ?| array['caminho'], false, 'a lista não traz o caminho');
select is(((api.listar_familia_anexos(testes.p171_v('f1')::uuid) -> 0) ->> 'bytes')::int, 1234, 'a lista traz os bytes');
select is(api.obter_familia_anexo(testes.p171_v('f1')::uuid, testes.p171_v('a1')::uuid),
  'familias/' || testes.p171_v('f1') || '/' || testes.p171_v('a1') || '.pdf', 'obtém o caminho do anexo da família');
select is(testes.p171_erro(format($$ select api.obter_familia_anexo(%L, %L) $$, testes.p171_v('f2'), testes.p171_v('a1'))),
  '22023 obter_familia_anexo: anexo_inexistente', 'família trocada: recusa');
select is(testes.p171_erro($$ select count(*) from public.familia_anexo $$),
  '42501 permission denied for table familia_anexo', 'leitura direta da tabela recusada');
select testes.encerrar();

-- 6. log e nenhum efeito
select is((select count(*)::int from log_auditoria where acao = 'familia_anexo_registrado'
                                   and valor_depois ->> 'familia_id' in (testes.p171_v('f1'), testes.p171_v('f2'))), 2, 'cada registro no log');
select is((select count(*)::int from log_auditoria where acao = 'familia_anexo_aberto' and entidade_id = testes.p171_v('a1')), 1,
  'a abertura fica no log');
select is(pg_temp.contar_efeitos()::text, testes.p171_v('efeitos'), 'nenhuma tarefa, mensagem, aviso, cobrança ou chamada HTTP');

select * from finish();
rollback;
