-- =============================================================================
-- supabase/tests/174_pdf_assinado_unico.sql
-- 0174: o mesmo PDF (sha256) não liga em dois contratos legados, nem pela
-- função da 0172; o mesmo contrato com o mesmo PDF continua idempotente.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================
begin;
select plan(4);

insert into auth.users (id, email) values ('a1740000-0000-4000-8000-000000000001', 'dir.p174@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values ('a1740000-0000-4000-8000-000000000001', 'Diretoria P174', 'dir.p174@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values ('a1740000-0000-4000-8000-000000000001', 'diretoria');
create schema if not exists storage;
create table if not exists storage.objects (bucket_id text not null, name text not null, primary key (bucket_id, name));

create temp table res (k text primary key, v text);
grant all on res to authenticated;
select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
insert into res
  select 'f1', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Um P174', '+5511900001741', current_date + 30, 'assinado') r
  union all
  select 'f2', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Dois P174', '+5511900001742', current_date + 30, 'assinado') r;
select testes.encerrar();
insert into res select 'k1', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f1')::uuid;
insert into res select 'k2', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f2')::uuid;
create function testes.p174_v(k text) returns text language sql as $$ select v from res where res.k = $1 $$;
insert into storage.objects values ('documentos', 'contratos/' || testes.p174_v('k1') || '-assinado.pdf'),
                                   ('documentos', 'contratos/' || testes.p174_v('k2') || '-assinado.pdf');

select ok(exists (select 1 from pg_indexes where indexname = 'contrato_pdf_assinado_sha256_unico'), 'índice único existe');
select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
select is(api.anexar_pdf_contrato_legado(testes.p174_v('k1')::uuid, testes.p174_v('f1')::uuid, repeat('c', 64)),
  testes.p174_v('k1')::uuid, 'primeiro contrato liga o PDF');
select throws_ok(format('select api.anexar_pdf_contrato_legado(%L, %L, %L)', testes.p174_v('k2'), testes.p174_v('f2'), repeat('c', 64)),
  '23505', null, 'o mesmo PDF não liga no segundo contrato');
select is(api.anexar_pdf_contrato_legado(testes.p174_v('k1')::uuid, testes.p174_v('f1')::uuid, repeat('c', 64)),
  testes.p174_v('k1')::uuid, 'mesmo contrato e mesmo PDF: continua idempotente');
select testes.encerrar();

select * from finish();
rollback;
