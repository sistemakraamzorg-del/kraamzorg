-- =============================================================================
-- supabase/tests/161_importar_cliente_legado.sql
--
-- Migration 0161 (item 4, aprovado pelo Gabriel em 18/12): importação de
-- clientes que já assinaram fora do sistema.
--   * api.importar_cliente_legado: só diretoria (AAL2), valida a entrada.
--   * cria família + pessoa + oportunidade direto na etapa real + contrato
--     assinado com a marca "assinado fora do sistema".
--   * NADA sai: nenhuma linha nova em mensagem, tarefa, cobrança, execução
--     de automação, notificação, fila, chamada HTTP... (a prova conta TODAS
--     as tabelas do banco antes e depois).
--   * família importada nasce com automacoes_dpp_ativas = false: o motor
--     (processar_automacoes, via pode_executar) pula as regras de DPP para
--     ela e segue rodando para a família normal.
--
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(23);

insert into auth.users (id, email) values
  ('a1610000-0000-4000-8000-000000000001', 'dir.p161@exemplo.invalid'),
  ('a1610000-0000-4000-8000-000000000002', 'com.p161@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1610000-0000-4000-8000-000000000001', 'Diretoria P161', 'dir.p161@exemplo.invalid', true),
  ('a1610000-0000-4000-8000-000000000002', 'Comercial P161', 'com.p161@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1610000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1610000-0000-4000-8000-000000000002', 'comercial');

-- foto de quantas linhas tem cada tabela do banco (todas as do projeto e as
-- do pg_net simulado), para provar depois que nada novo saiu
create temp table contagem (tabela text primary key, antes bigint, depois bigint);
create function pg_temp.contar(coluna text) returns void language plpgsql as $$
declare r record; n bigint;
begin
  for r in
    select format('%I.%I', n.nspname, c.relname) as t
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p')
      and n.nspname in ('public', 'privado', 'agente', 'assistencial', 'net', 'cron')
  loop
    execute 'select count(*) from ' || r.t into n;
    if coluna = 'antes' then
      insert into contagem (tabela, antes) values (r.t, n);
    else
      update contagem set depois = n where tabela = r.t;
    end if;
  end loop;
end $$;
grant all on contagem to authenticated;

-- 1. coluna da marca e da flag
select has_column('public', 'contrato', 'assinado_fora_do_sistema', 'contrato tem a marca assinado_fora_do_sistema');
select has_column('public', 'familia', 'automacoes_dpp_ativas', 'familia tem automacoes_dpp_ativas');
select is((select count(*)::int from familia where automacoes_dpp_ativas is distinct from true), 0,
  'famílias existentes seguem com as automações de DPP ligadas');

-- 2. comercial (não diretoria) é recusado
select testes.autenticar_authenticated('a1610000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(
  $$select api.importar_cliente_legado('Cliente Teste Um', '+5511900001611', current_date + 60, 'aguardando_nascimento')$$,
  '42501', null, 'comercial não importa cliente');
select testes.encerrar();

-- diretoria sem MFA também não
select testes.autenticar_authenticated('a1610000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  $$select api.importar_cliente_legado('Cliente Teste Um', '+5511900001611', current_date + 60, 'aguardando_nascimento')$$,
  '42501', null, 'diretoria sem MFA não importa');
select testes.encerrar();

-- 3. validação
select testes.autenticar_authenticated('a1610000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(
  $$select api.importar_cliente_legado('Cliente Teste Um', '11900001611', current_date + 60, 'aguardando_nascimento')$$,
  '22023', 'importar_cliente_legado: telefone_invalido', 'telefone fora do E.164 é recusado');
select throws_ok(
  $$select api.importar_cliente_legado('Cliente Teste Um', '+5511900001611', current_date + 60, 'ganho')$$,
  '22023', 'importar_cliente_legado: etapa_invalida', 'etapa antes da assinatura é recusada');
select throws_ok(
  $$select api.importar_cliente_legado(' ', '+5511900001611', current_date + 60, 'aguardando_nascimento')$$,
  '22023', 'importar_cliente_legado: nome_obrigatorio', 'nome vazio é recusado');
select throws_ok(
  $$select api.importar_cliente_legado('Cliente Teste Um', '+5511900001611', current_date + 900, 'aguardando_nascimento')$$,
  '22023', 'importar_cliente_legado: dpp_invalida', 'DPP absurda é recusada');
select testes.encerrar();

-- 4. importação da diretoria: zero saída
select pg_temp.contar('antes');
select testes.autenticar_authenticated('a1610000-0000-4000-8000-000000000001', 'aal2');
create temp table resultado as
  select api.importar_cliente_legado('Cliente Teste Um', '+5511900001611', current_date + 60, 'aguardando_nascimento') as r;
select throws_ok(
  $$select api.importar_cliente_legado('Cliente Teste Dois', '+5511900001611', current_date + 30, 'assinado')$$,
  '22023', 'importar_cliente_legado: telefone_ja_cadastrado', 'telefone repetido é recusado');
select testes.encerrar();
select pg_temp.contar('depois');

select is(
  (select coalesce(string_agg(tabela || ' +' || (depois - antes), ', ' order by tabela), '')
     from contagem
    where depois <> antes
      and tabela not in ('public.familia', 'public.pessoa', 'public.oportunidade', 'public.contrato',
                         'public.evento_familia', 'public.log_auditoria')),
  '',
  'ZERO linhas novas fora de família, pessoa, oportunidade, contrato, linha do tempo e auditoria');
select is(
  (select coalesce(sum(depois - antes), 0)::int from contagem
    where tabela in ('public.mensagem', 'public.tarefa', 'public.cobranca', 'public.automacao_execucao',
                     'public.notificacao', 'public.ocorrencia', 'public.fila_sincronizacao',
                     'privado.mensagem_status', 'privado.sync_item', 'net._chamadas')),
  0, 'mensagem, tarefa, cobrança, automação, notificação, fila e chamada HTTP: nenhuma linha nova');
select is(
  (select (depois - antes)::int from contagem where tabela = 'public.familia'), 1, 'uma família nova');

select is((select f.automacoes_dpp_ativas from familia f, resultado where f.id = (r ->> 'familia_id')::uuid),
  false, 'família importada nasce com automações de DPP desligadas');
select is((select f.dpp from familia f, resultado where f.id = (r ->> 'familia_id')::uuid),
  current_date + 60, 'DPP gravada');
select is((select p.telefone_e164 || '|' || p.papel || '|' || p.contato_principal
             from pessoa p, resultado where p.familia_id = (r ->> 'familia_id')::uuid),
  '+5511900001611|mae|true', 'mãe com telefone, contato principal');
select is((select o.pipeline || '|' || o.estagio_p2 from oportunidade o, resultado where o.id = (r ->> 'oportunidade_id')::uuid),
  '2|aguardando_nascimento', 'oportunidade direto na etapa real, no pipeline 2');
select is((select k.status::text || '|' || k.assinado_fora_do_sistema || '|' || (k.assinado_em is not null)
             from contrato k, resultado where k.id = (r ->> 'contrato_id')::uuid),
  'assinado|true|true', 'contrato assinado, com a marca e a data');
select is((select e.dados ->> 'motivo' from evento_familia e, resultado
            where e.familia_id = (r ->> 'familia_id')::uuid and e.tipo = 'estagio'),
  'importação', 'linha do tempo registra a etapa com motivo importação');

-- 5. motor: a regra de DPP pula a importada e roda na normal
insert into familia (id, nome_exibicao, dpp) values
  ('f1610000-0000-4000-8000-000000000002', 'Família Normal P161', current_date + 5);
insert into automacao_execucao (id, automacao_id, familia_id, agendada_para, status) values
  ('e1610000-0000-4000-8000-000000000001', 'dpp_sem_confirmacao', (select (r ->> 'familia_id')::uuid from resultado), now() - interval '1 minute', 'agendada'),
  ('e1610000-0000-4000-8000-000000000002', 'dpp_sem_confirmacao', 'f1610000-0000-4000-8000-000000000002', now() - interval '1 minute', 'agendada');
select lives_ok($$select privado.processar_automacoes()$$, 'motor roda');
select is((select status::text || '|' || coalesce(motivo_aborto, '') from automacao_execucao
            where id = 'e1610000-0000-4000-8000-000000000001'),
  'abortada_freio|automacoes_dpp_desligadas', 'regra de DPP pulada na família importada');
select is((select status::text from automacao_execucao where id = 'e1610000-0000-4000-8000-000000000002'),
  'executada', 'regra de DPP segue rodando na família normal');
select ok(privado.pode_executar((select (r ->> 'familia_id')::uuid from resultado), 'pagamento_confirmado'),
  'automação que não é de DPP continua liberada para a importada');

select * from finish();
rollback;
