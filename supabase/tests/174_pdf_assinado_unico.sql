-- =============================================================================
-- supabase/tests/174_pdf_assinado_unico.sql
-- 0174: o mesmo PDF (sha256) não liga em dois contratos legados, nem pela
-- função da 0172; o mesmo contrato com o mesmo PDF continua idempotente.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================
begin;
select plan(27);

insert into auth.users (id, email) values ('a1740000-0000-4000-8000-000000000001', 'dir.p174@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values ('a1740000-0000-4000-8000-000000000001', 'Diretoria P174', 'dir.p174@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values ('a1740000-0000-4000-8000-000000000001', 'diretoria');
insert into auth.users (id, email) values ('a1740000-0000-4000-8000-000000000002', 'dir2.p174@exemplo.invalid'),
                                        ('a1740000-0000-4000-8000-000000000003', 'fin.p174@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values ('a1740000-0000-4000-8000-000000000002', 'Diretoria Dois P174', 'dir2.p174@exemplo.invalid', true),
                                                 ('a1740000-0000-4000-8000-000000000003', 'Financeiro P174', 'fin.p174@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values ('a1740000-0000-4000-8000-000000000002', 'diretoria'),
                                                    ('a1740000-0000-4000-8000-000000000003', 'financeiro');
create schema if not exists storage;
create table if not exists storage.objects (bucket_id text not null, name text not null, primary key (bucket_id, name));

create temp table res (k text primary key, v text);
grant all on res to authenticated;
select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
insert into res
  select 'f1', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Um P174', '+5511900001741', current_date + 30, 'assinado') r
  union all
  select 'f2', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Dois P174', '+5511900001742', current_date + 30, 'assinado') r
  union all
  select 'f3', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Tres P174', '+5511900001743', current_date + 30, 'assinado') r
  union all
  select 'f4', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Quatro P174', '+5511900001744', current_date + 30, 'assinado') r;
select testes.encerrar();
insert into res select 'k1', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f1')::uuid;
insert into res select 'k2', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f2')::uuid;
insert into res select 'k3', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f3')::uuid;
insert into res select 'k4', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f4')::uuid;
create function testes.p174_v(k text) returns text language sql as $$ select v from res where res.k = $1 $$;
insert into storage.objects values ('documentos', 'contratos/' || testes.p174_v('k1') || '-assinado.pdf'),
                                   ('documentos', 'contratos/' || testes.p174_v('k2') || '-assinado.pdf'),
                                   ('documentos', 'contratos/' || testes.p174_v('k3') || '-assinado.pdf');

select ok(exists (select 1 from pg_indexes where indexname = 'contrato_pdf_assinado_sha256_unico'), 'índice único existe');
select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
select is(api.anexar_pdf_contrato_legado(testes.p174_v('k1')::uuid, testes.p174_v('f1')::uuid, repeat('c', 64)),
  testes.p174_v('k1')::uuid, 'primeiro contrato liga o PDF');
select throws_ok(format('select api.anexar_pdf_contrato_legado(%L, %L, %L)', testes.p174_v('k2'), testes.p174_v('f2'), repeat('c', 64)),
  '23505', null, 'o mesmo PDF não liga no segundo contrato');
select is(api.anexar_pdf_contrato_legado(testes.p174_v('k1')::uuid, testes.p174_v('f1')::uuid, repeat('c', 64)),
  testes.p174_v('k1')::uuid, 'mesmo contrato e mesmo PDF: continua idempotente');
select testes.encerrar();

-- ---- reserva, ligação e volta (revisão do Analisador) ----------------------
create function testes.p174_doc(n int) returns text language sql as $$ select repeat(n::text, 64) $$;
create function testes.p174_sha(n int) returns text language sql as $$ select repeat(chr(96 + n), 64) $$;
insert into res select 'cob0', count(*)::text from cobranca;

select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000003', 'aal2');
select throws_ok(format('select api.reservar_pdf_legado_autentique(%L, %L, %L, %L, %L)', testes.p174_v('k3'), testes.p174_v('f3'), testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5)),
  '42501', null, 'financeiro não reserva');
select throws_ok('select count(*) from privado.reserva_pdf_legado', '42501', null, 'manifesto fechado para o app');
select testes.encerrar();

select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
insert into res select 'r3', (api.reservar_pdf_legado_autentique(testes.p174_v('k3')::uuid, testes.p174_v('f3')::uuid, testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5))) ->> 'reserva_id';
select ok(testes.p174_v('r3') is not null, 'reserva o contrato 3 antes do upload');
select throws_ok(format('select api.reservar_pdf_legado_autentique(%L, %L, %L, %L, %L)', testes.p174_v('k4'), testes.p174_v('f4'), testes.p174_doc(3), testes.p174_sha(6), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: ja_reservado', 'mesmo documento externo em outro contrato: recusa, mesmo com outros bytes');
select throws_ok(format('select api.reservar_pdf_legado_autentique(%L, %L, %L, %L, %L)', testes.p174_v('k4'), testes.p174_v('f4'), testes.p174_doc(7), testes.p174_sha(4), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: ja_reservado', 'mesmo PDF em outro contrato: recusa');
select throws_ok(format('select api.reservar_pdf_legado_autentique(%L, %L, %L, %L, %L)', testes.p174_v('k1'), testes.p174_v('f1'), testes.p174_doc(8), testes.p174_sha(8), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: contrato_com_pdf', 'contrato que já tem PDF não reserva');
select throws_ok(format('select api.reservar_pdf_legado_autentique(%L, %L, %L, %L, %L)', testes.p174_v('k4'), testes.p174_v('f3'), testes.p174_doc(8), testes.p174_sha(8), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: familia_divergente', 'família trocada: recusa');
select is(api.ligar_pdf_legado_autentique(testes.p174_v('r3')::uuid, testes.p174_v('k3')::uuid, testes.p174_v('f3')::uuid, testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5), true),
  testes.p174_v('k3')::uuid, 'confere antes do upload sem gravar');
select is((select pdf_path from contrato where id = testes.p174_v('k3')::uuid), null, 'conferir não grava');
select throws_ok(format('select api.ligar_pdf_legado_autentique(%L, %L, %L, %L, %L, %L, false)', testes.p174_v('r3'), testes.p174_v('k3'), testes.p174_v('f3'), testes.p174_doc(3), testes.p174_sha(9), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: reserva_divergente', 'PDF diferente do revisado: recusa');
select throws_ok(format('select api.ligar_pdf_legado_autentique(%L, %L, %L, %L, %L, %L, false)', testes.p174_v('r3'), testes.p174_v('k3'), testes.p174_v('f3'), testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(9)),
  '22023', 'reserva_pdf_legado: reserva_divergente', 'detalhe do documento diferente do conferido: recusa');
select testes.encerrar();

select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(format('select api.ligar_pdf_legado_autentique(%L, %L, %L, %L, %L, %L, false)', testes.p174_v('r3'), testes.p174_v('k3'), testes.p174_v('f3'), testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: reserva_inexistente', 'outra sessão não usa a reserva');
select testes.encerrar();

update pessoa set nome = nome || ' X' where familia_id = testes.p174_v('f3')::uuid and papel = 'mae';
select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(format('select api.ligar_pdf_legado_autentique(%L, %L, %L, %L, %L, %L, false)', testes.p174_v('r3'), testes.p174_v('k3'), testes.p174_v('f3'), testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: cadastro_mudou', 'mãe do cadastro mudou depois da revisão: recusa');
select testes.encerrar();
update pessoa set nome = left(nome, length(nome) - 2) where familia_id = testes.p174_v('f3')::uuid and papel = 'mae';

update privado.reserva_pdf_legado set expira_em = now() - interval '1 second' where id = testes.p174_v('r3')::uuid;
select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(format('select api.ligar_pdf_legado_autentique(%L, %L, %L, %L, %L, %L, false)', testes.p174_v('r3'), testes.p174_v('k3'), testes.p174_v('f3'), testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5)),
  '22023', 'reserva_pdf_legado: reserva_vencida', 'reserva vencida: recusa');
-- reserva vencida não segura o documento: outra reserva no lugar
delete from res where k = 'r3';
insert into res select 'r3', (api.reservar_pdf_legado_autentique(testes.p174_v('k3')::uuid, testes.p174_v('f3')::uuid, testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5))) ->> 'reserva_id';
select is(api.ligar_pdf_legado_autentique(testes.p174_v('r3')::uuid, testes.p174_v('k3')::uuid, testes.p174_v('f3')::uuid, testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5), false),
  testes.p174_v('k3')::uuid, 'liga o PDF reservado');
select is(api.ligar_pdf_legado_autentique(testes.p174_v('r3')::uuid, testes.p174_v('k3')::uuid, testes.p174_v('f3')::uuid, testes.p174_doc(3), testes.p174_sha(4), testes.p174_sha(5), false),
  testes.p174_v('k3')::uuid, 'repetir depois de resposta perdida: idempotente');
select testes.encerrar();
select is((select pdf_path || ' ' || pdf_assinado_sha256 || ' ' || status from contrato where id = testes.p174_v('k3')::uuid),
  'contratos/' || testes.p174_v('k3') || '-assinado.pdf ' || testes.p174_sha(4) || ' assinado', 'contrato aponta para o PDF; status igual');
select is((select estado from privado.reserva_pdf_legado where id = testes.p174_v('r3')::uuid), 'ligada', 'manifesto marca ligada');
select is((select count(*)::text from cobranca), testes.p174_v('cob0'), 'nenhuma cobrança criada');
select ok(exists (select 1 from log_auditoria where acao = 'contrato_pdf_legado_anexado' and entidade_id = testes.p174_v('k3')), 'auditoria da ligação');

select testes.autenticar_authenticated('a1740000-0000-4000-8000-000000000001', 'aal2');
select is(api.desfazer_pdf_legado_autentique(testes.p174_v('r3')::uuid), 'contratos/' || testes.p174_v('k3') || '-assinado.pdf', 'volta seletiva devolve o caminho do objeto');
select throws_ok(format('select api.desfazer_pdf_legado_autentique(%L)', testes.p174_v('r3')),
  '22023', 'reserva_pdf_legado: fora_do_manifesto', 'volta só uma vez');
select testes.encerrar();
select is((select coalesce(pdf_path, 'nulo') || ' ' || coalesce(pdf_assinado_sha256, 'nulo') from contrato where id = testes.p174_v('k3')::uuid), 'nulo nulo', 'contrato sem PDF depois da volta');

select * from finish();
rollback;
