-- =============================================================================
-- supabase/tests/173_cobranca_contrato_fora_do_sistema.sql
--
-- Migration 0173: venda antiga (assinada fora do sistema) não gera cobrança.
--   * api.gerar_cobranca e privado.cobranca_gerar recusam com
--     venda:contrato_assinado_fora_do_sistema, sem criar cobrança;
--   * api.contrato_situacao devolve contrato.assinado_fora_do_sistema;
--   * o contrato comum continua passando pela trava (contrato_nao_assinado
--     segue valendo) e grants e security definer não mudam.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(9);

insert into auth.users (id, email) values
  ('a1730000-0000-4000-8000-000000000001', 'dir.p173@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1730000-0000-4000-8000-000000000001', 'Diretoria P173', 'dir.p173@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1730000-0000-4000-8000-000000000001', 'diretoria');

create temp table res (k text primary key, v text);
grant all on res to authenticated;
select testes.autenticar_authenticated('a1730000-0000-4000-8000-000000000001', 'aal2');
insert into res
  select 'f1', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Um P173', '+5511900001731', current_date + 30, 'assinado') r
  union all
  select 'f2', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Dois P173', '+5511900001732', current_date + 30, 'assinado') r;
select testes.encerrar();
insert into res select 'k1', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f1')::uuid;
insert into res select 'k2', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f2')::uuid;
create function testes.p173_v(k text) returns text language sql as $$ select v from res where res.k = $1 $$;
insert into res values ('cobrancas', (select count(*) from cobranca)::text);

-- 1. recusa pela tela e por qualquer caminho
select testes.autenticar_authenticated('a1730000-0000-4000-8000-000000000001', 'aal2');
select throws_like(format('select api.gerar_cobranca(%L)', testes.p173_v('k1')),
  '%venda:contrato_assinado_fora_do_sistema%', 'api.gerar_cobranca recusa a venda antiga');
select testes.encerrar();
select throws_like(format('select privado.cobranca_gerar(%L)', testes.p173_v('k1')),
  '%venda:contrato_assinado_fora_do_sistema%', 'privado.cobranca_gerar recusa (cobre pedido e webhook)');
select is((select count(*) from cobranca)::text, testes.p173_v('cobrancas'), 'nenhuma cobrança criada');

-- 2. a trava de assinatura continua antes
update contrato set assinado_fora_do_sistema = false, status = 'enviado' where id = testes.p173_v('k2')::uuid;
select throws_like(format('select privado.cobranca_gerar(%L)', testes.p173_v('k2')),
  '%venda:contrato_nao_assinado%', 'contrato comum não assinado: recusa de antes');

-- 3. a tela recebe a marca
select testes.autenticar_authenticated('a1730000-0000-4000-8000-000000000001', 'aal2');
select is(api.contrato_situacao(testes.p173_v('f1')::uuid) #>> '{contrato,assinado_fora_do_sistema}', 'true',
  'contrato_situacao: venda antiga marcada');
select is(api.contrato_situacao(testes.p173_v('f2')::uuid) #>> '{contrato,assinado_fora_do_sistema}', 'false',
  'contrato_situacao: contrato comum sem a marca');
select testes.encerrar();

-- 4. nada mais mudou
select ok(has_function_privilege('authenticated', 'api.gerar_cobranca(uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'api.gerar_cobranca(uuid)', 'EXECUTE')
      and has_function_privilege('authenticated', 'api.contrato_situacao(uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'api.contrato_situacao(uuid)', 'EXECUTE'),
  'grants iguais');
select ok(not has_function_privilege('authenticated', 'privado.cobranca_gerar(uuid)', 'EXECUTE'),
  'privado.cobranca_gerar segue fora do app');
select ok((select p.prosecdef from pg_proc p where p.oid = 'api.contrato_situacao(uuid)'::regprocedure),
  'contrato_situacao segue security definer');

select * from finish();
rollback;
