-- =============================================================================
-- supabase/tests/172_pdf_contrato_legado.sql
--
-- Migration 0172 (lote D, caminho manual): PDF assinado da venda legada.
--   * acesso: só diretoria em AAL2; anon e service_role sem execute;
--   * travas: contrato inexistente, outra família, contrato comum (sem
--     assinado_fora_do_sistema), com documento da Autentique, não assinado,
--     sha256 inválido, objeto ausente no storage;
--   * anexa: pdf_path = contratos/<id>-assinado.pdf, status igual, nenhuma
--     cobrança, tarefa, mensagem, aviso ou chamada;
--   * repetição: mesmo arquivo devolve sucesso sem mudar nada; outro arquivo
--     recusa (pdf_divergente); contrato que já tinha PDF recusa.
-- A concorrência (duas sessões) é provada fora do pgTAP, no roteiro do
-- banco isolado. Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(23);

insert into auth.users (id, email) values
  ('a1720000-0000-4000-8000-000000000001', 'dir.p172@exemplo.invalid'),
  ('a1720000-0000-4000-8000-000000000002', 'com.p172@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1720000-0000-4000-8000-000000000001', 'Diretoria P172', 'dir.p172@exemplo.invalid', true),
  ('a1720000-0000-4000-8000-000000000002', 'Comercial P172', 'com.p172@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1720000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1720000-0000-4000-8000-000000000002', 'comercial');

create schema if not exists storage;
create table if not exists storage.objects (bucket_id text not null, name text not null, primary key (bucket_id, name));

create function testes.p172_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp table res (k text primary key, v text);
grant all on res to authenticated;
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
insert into res
  select 'f1', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Um P172', '+5511900001721', current_date + 30, 'assinado') r
  union all
  select 'f2', r ->> 'familia_id' from api.importar_cliente_legado('Cliente Dois P172', '+5511900001722', current_date + 30, 'assinado') r;
select testes.encerrar();
insert into res select 'k1', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f1')::uuid;
insert into res select 'k2', k.id::text from contrato k where k.familia_id = (select v from res where k = 'f2')::uuid;

create function testes.p172_v(k text) returns text language sql as $$ select v from res where res.k = $1 $$;
create function pg_temp.contar_efeitos() returns bigint language sql as $$
  select (select count(*) from tarefa) + (select count(*) from mensagem) + (select count(*) from notificacao)
       + (select count(*) from cobranca) + (select count(*) from net._chamadas) + (select count(*) from automacao_execucao) $$;
create function testes.p172_anexar(p_contrato text, p_familia text, p_sha text) returns text language sql as $$
  select testes.p172_erro(format('select api.anexar_pdf_contrato_legado(%L, %L, %L)', p_contrato, p_familia, p_sha)) $$;
insert into res values ('efeitos', pg_temp.contar_efeitos()::text);

-- 1. permissões
select ok(has_function_privilege('authenticated', 'api.anexar_pdf_contrato_legado(uuid,uuid,text)', 'EXECUTE')
      and not has_function_privilege('anon', 'api.anexar_pdf_contrato_legado(uuid,uuid,text)', 'EXECUTE')
      and not has_function_privilege('service_role', 'api.anexar_pdf_contrato_legado(uuid,uuid,text)', 'EXECUTE'),
  'só authenticated executa');
select ok((select p.prosecdef and array_to_string(p.proconfig, ',') = 'search_path=""'
             from pg_proc p where p.oid = 'api.anexar_pdf_contrato_legado(uuid,uuid,text)'::regprocedure),
  'security definer com search_path fixo');
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000002', 'aal2');
select matches(testes.p172_anexar(testes.p172_v('k1'), testes.p172_v('f1'), repeat('a', 64)), '^42501 ', 'comercial não anexa');
select testes.encerrar();
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal1');
select matches(testes.p172_anexar(testes.p172_v('k1'), testes.p172_v('f1'), repeat('a', 64)), '^42501 ', 'diretoria sem AAL2 não anexa');
select testes.encerrar();

-- 2. travas
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p172_anexar(gen_random_uuid()::text, testes.p172_v('f1'), repeat('a', 64)),
  '22023 anexar_pdf_contrato_legado: contrato_inexistente', 'contrato inexistente');
select is(testes.p172_anexar(testes.p172_v('k1'), testes.p172_v('f2'), repeat('a', 64)),
  '22023 anexar_pdf_contrato_legado: familia_divergente', 'contrato de outra família');
select is(testes.p172_anexar(testes.p172_v('k1'), testes.p172_v('f1'), 'abc'),
  '22023 anexar_pdf_contrato_legado: sha256_invalido', 'sha256 inválido');
select is(testes.p172_anexar(testes.p172_v('k1'), testes.p172_v('f1'), repeat('a', 64)),
  '22023 anexar_pdf_contrato_legado: objeto_ausente', 'objeto ainda não está no storage');
select testes.encerrar();

update contrato set assinado_fora_do_sistema = false where id = testes.p172_v('k2')::uuid;
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p172_anexar(testes.p172_v('k2'), testes.p172_v('f2'), repeat('a', 64)),
  '22023 anexar_pdf_contrato_legado: contrato_nao_legado', 'contrato comum (do fluxo normal): recusa');
select testes.encerrar();
update contrato set assinado_fora_do_sistema = true, autentique_doc_id = 'doc-sintetico-p172' where id = testes.p172_v('k2')::uuid;
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p172_anexar(testes.p172_v('k2'), testes.p172_v('f2'), repeat('a', 64)),
  '22023 anexar_pdf_contrato_legado: contrato_com_autentique', 'com documento da Autentique: recusa');
select testes.encerrar();
update contrato set autentique_doc_id = null, status = 'enviado' where id = testes.p172_v('k2')::uuid;
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p172_anexar(testes.p172_v('k2'), testes.p172_v('f2'), repeat('a', 64)),
  '22023 anexar_pdf_contrato_legado: contrato_nao_assinado', 'não assinado: recusa');
select testes.encerrar();
update contrato set status = 'assinado', pdf_path = 'contratos/' || id || '.pdf' where id = testes.p172_v('k2')::uuid;
insert into storage.objects values ('documentos', 'contratos/' || testes.p172_v('k2') || '-assinado.pdf');
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p172_anexar(testes.p172_v('k2'), testes.p172_v('f2'), repeat('a', 64)),
  '22023 anexar_pdf_contrato_legado: pdf_divergente', 'contrato que já tem PDF: não sobrescreve');
select testes.encerrar();

-- 3. anexa
insert into storage.objects values ('documentos', 'contratos/' || testes.p172_v('k1') || '-assinado.pdf');
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
select is(api.anexar_pdf_contrato_legado(testes.p172_v('k1')::uuid, testes.p172_v('f1')::uuid, repeat('a', 64)),
  testes.p172_v('k1')::uuid, 'anexa e devolve o id do contrato');
select testes.encerrar();
select is((select pdf_path from contrato where id = testes.p172_v('k1')::uuid),
  'contratos/' || testes.p172_v('k1') || '-assinado.pdf', 'pdf_path derivado no banco');
select is((select pdf_assinado_sha256 from contrato where id = testes.p172_v('k1')::uuid), repeat('a', 64), 'guarda o sha256');
select is((select status::text || '|' || assinado_fora_do_sistema from contrato where id = testes.p172_v('k1')::uuid),
  'assinado|true', 'status não muda');
select is(pg_temp.contar_efeitos()::text, testes.p172_v('efeitos'),
  'nenhuma cobrança, tarefa, mensagem, aviso, automação ou chamada HTTP');

-- 4. repetição
select testes.autenticar_authenticated('a1720000-0000-4000-8000-000000000001', 'aal2');
select is(api.anexar_pdf_contrato_legado(testes.p172_v('k1')::uuid, testes.p172_v('f1')::uuid, repeat('a', 64)),
  testes.p172_v('k1')::uuid, 'mesmo arquivo de novo: sucesso');
select is(testes.p172_anexar(testes.p172_v('k1'), testes.p172_v('f1'), repeat('b', 64)),
  '22023 anexar_pdf_contrato_legado: pdf_divergente', 'outro arquivo depois de anexado: revisão');
select testes.encerrar();
select is((select count(*)::int from log_auditoria where acao = 'contrato_pdf_legado_anexado' and entidade_id = testes.p172_v('k1')), 1,
  'uma linha no log: a repetição não grava de novo');
select is((select pdf_assinado_sha256 from contrato where id = testes.p172_v('k1')::uuid), repeat('a', 64), 'o sha256 não muda');

-- 5. o webhook normal não mudou e a coluna não é gravável pelo app
select ok(position('pdf_assinado_sha256' in pg_get_functiondef('public.contrato_registrar_assinatura(text,text)'::regprocedure)) = 0,
  'contrato_registrar_assinatura (webhook) intacta');
select ok(not has_column_privilege('authenticated', 'public.contrato', 'pdf_assinado_sha256', 'UPDATE')
      and not has_column_privilege('authenticated', 'public.contrato', 'pdf_path', 'UPDATE'),
  'o app não grava pdf_path nem o sha256 direto');

select * from finish();
rollback;
