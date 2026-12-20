-- =============================================================================
-- supabase/tests/170_importar_prenatal.sql
--
-- Migration 0170 (lote B): a importação traz a entrevista pré-natal já feita
-- (data_entrevista, dpp_ficha, maternidade, tipo_de_parto) e cria a
-- consulta_prenatal realizada (DOC1_ENTREVISTA vigente, bloco B).
--   * sem os quatro: nenhuma consulta (consulta_id nulo), como na 0169;
--   * com os quatro: uma consulta realizada, ficha {"B": {...}}, criada pelo
--     operador, sem profissional, meio-dia de São Paulo, etapa preservada;
--   * grupo incompleto, data futura, tipo inválido, etapa antes de
--     consulta_realizada, DPP conflitante e DOC 1 sem versão vigente
--     recusam sem criar NADA (falha atômica);
--   * repetição (mesmo telefone) recusa e não duplica a consulta;
--   * acesso e filas (tarefa, mensagem, cobrança, aviso, fato, HTTP,
--     execução de automação) inalteradas.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(24);

insert into auth.users (id, email) values
  ('a1700000-0000-4000-8000-000000000001', 'dir.p170@exemplo.invalid'),
  ('a1700000-0000-4000-8000-000000000002', 'com.p170@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1700000-0000-4000-8000-000000000001', 'Diretoria P170', 'dir.p170@exemplo.invalid', true),
  ('a1700000-0000-4000-8000-000000000002', 'Comercial P170', 'com.p170@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1700000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1700000-0000-4000-8000-000000000002', 'comercial');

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

create function testes.p170_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- 1. acesso e assinatura
select ok(has_function_privilege('authenticated', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE')
          and not has_function_privilege('service_role', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE'),
  'só authenticated executa (nem anon nem service_role)');
select is((select count(*)::int from pg_proc where proname = 'importar_cliente_legado' and pronamespace = 'api'::regnamespace), 1,
  'uma assinatura só (sem sobrecarga)');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc where proname = 'importar_cliente_legado'),
  'security definer com search_path fixo');
select testes.autenticar_authenticated('a1700000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_nascimento',
  p_data_entrevista => current_date - 10, p_dpp_ficha => current_date + 30, p_maternidade => 'Maternidade Exemplo', p_tipo_de_parto => 'vaginal') $$,
  '42501', null, 'comercial não importa');
select testes.encerrar();

-- 2. recusas, todas antes de criar a família (falha atômica)
select pg_temp.contar('antes');
select testes.autenticar_authenticated('a1700000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p170_erro($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_nascimento',
  p_data_entrevista => current_date - 10, p_dpp_ficha => current_date + 30, p_maternidade => 'Maternidade Exemplo') $$),
  'importar_cliente_legado: prenatal_incompleto', 'três dos quatro campos: recusa');
select is(testes.p170_erro($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_nascimento',
  p_maternidade => '  ', p_tipo_de_parto => 'vaginal') $$),
  'importar_cliente_legado: prenatal_incompleto', 'maternidade em branco conta como vazia: recusa');
select is(testes.p170_erro($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_nascimento',
  p_data_entrevista => current_date + 1, p_dpp_ficha => current_date + 30, p_maternidade => 'Maternidade Exemplo', p_tipo_de_parto => 'vaginal') $$),
  'importar_cliente_legado: data_entrevista_invalida', 'entrevista no futuro: recusa');
select is(testes.p170_erro($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_nascimento',
  p_data_entrevista => current_date - 10, p_dpp_ficha => current_date + 30, p_maternidade => 'Maternidade Exemplo', p_tipo_de_parto => 'cesárea, entre 8 e 18/01') $$),
  'importar_cliente_legado: tipo_de_parto_invalido', 'tipo de parto com texto livre: recusa');
select is(testes.p170_erro($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_consulta_prenatal',
  p_data_entrevista => current_date - 10, p_dpp_ficha => current_date + 30, p_maternidade => 'Maternidade Exemplo', p_tipo_de_parto => 'vaginal') $$),
  'importar_cliente_legado: etapa_sem_consulta', 'consulta numa etapa antes de consulta_realizada: recusa');
select is(testes.p170_erro($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_nascimento',
  p_data_entrevista => current_date - 10, p_dpp_ficha => current_date + 47, p_maternidade => 'Maternidade Exemplo', p_tipo_de_parto => 'vaginal') $$),
  'importar_cliente_legado: dpp_conflitante', 'DPP da ficha diferente da DPP da linha: recusa');
select testes.encerrar();
update instrumento set vigente = false where codigo = 'DOC1_ENTREVISTA';
select testes.autenticar_authenticated('a1700000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p170_erro($$ select api.importar_cliente_legado('C P170', '+5511900001701', current_date + 30, 'aguardando_nascimento',
  p_data_entrevista => current_date - 10, p_dpp_ficha => current_date + 30, p_maternidade => 'Maternidade Exemplo', p_tipo_de_parto => 'vaginal') $$),
  'importar_cliente_legado: doc1_sem_versao_vigente', 'sem DOC 1 vigente: recusa');
select testes.encerrar();
update instrumento set vigente = true where codigo = 'DOC1_ENTREVISTA' and versao = 'v1-2026-09';
select pg_temp.contar('depois');
select is((select string_agg(tabela, ',' order by tabela) from contagem where depois <> antes and tabela not in ('public.instrumento', 'public.log_auditoria')), null,
  'nenhuma recusa deixou família, contrato, consulta ou qualquer linha (só a auditoria da troca de vigência do teste)');

-- 3. gravação: com a entrevista (cesárea com acento), sem ela, e a repetição
delete from contagem;
select pg_temp.contar('antes');
select testes.autenticar_authenticated('a1700000-0000-4000-8000-000000000001', 'aal2');
create temp table res (k text primary key, r jsonb);
grant all on res to authenticated;
insert into res values
  ('com', api.importar_cliente_legado('Cliente Ficha P170', '+5511900001702', current_date + 30, 'aguardando_nascimento',
      p_valor_centavos => 420000, p_data_venda => current_date - 40, p_pacote => 'Essencial', p_forma_pagamento => 'cartao', p_parcelas => 3,
      p_data_entrevista => date '2026-12-12', p_dpp_ficha => current_date + 30, p_maternidade => ' Maternidade Exemplo ', p_tipo_de_parto => 'Cesárea')),
  ('sem', api.importar_cliente_legado('Cliente Sem Ficha P170', '+5511900001703', current_date + 60, 'consulta_realizada',
      p_valor_centavos => 399000, p_data_venda => current_date - 40, p_pacote => 'Essencial', p_forma_pagamento => 'pix'));
select is(testes.p170_erro($$ select api.importar_cliente_legado('Cliente Ficha P170', '+5511900001702', current_date + 30, 'aguardando_nascimento',
      p_data_entrevista => date '2026-12-12', p_dpp_ficha => current_date + 30, p_maternidade => 'Maternidade Exemplo', p_tipo_de_parto => 'vaginal') $$),
  'importar_cliente_legado: telefone_ja_cadastrado', 'repetição da mesma linha: recusa');
select testes.encerrar();
select pg_temp.contar('depois');

select is((select (r ->> 'consulta_id') from res where k = 'sem'), null, 'sem os quatro campos: consulta_id nulo');
select is((select count(*)::int from consulta_prenatal cp, res where res.k = 'sem' and cp.familia_id = (r ->> 'familia_id')::uuid), 0,
  'sem os quatro campos: nenhuma consulta');
select is((select count(*)::int from consulta_prenatal cp, res where res.k = 'com' and cp.familia_id = (r ->> 'familia_id')::uuid
             and cp.id = (r ->> 'consulta_id')::uuid), 1, 'com os quatro: uma consulta, da família devolvida');
select is((select cp.status || '|' || cp.instrumento_versao || '|' || coalesce(cp.conduzida_por::text, '-') || '|' || cp.criado_por
             from consulta_prenatal cp, res where res.k = 'com' and cp.id = (r ->> 'consulta_id')::uuid),
  'realizada|' || (select versao from instrumento where codigo = 'DOC1_ENTREVISTA' and vigente) || '|-|a1700000-0000-4000-8000-000000000001',
  'realizada, versão vigente do DOC 1, sem profissional, criada pelo operador');
select is((select cp.realizada_em from consulta_prenatal cp, res where res.k = 'com' and cp.id = (r ->> 'consulta_id')::uuid),
  timestamptz '2026-12-12 12:00:00-03', 'realizada_em ao meio-dia de São Paulo da data da entrevista');
select is((select cp.ficha from consulta_prenatal cp, res where res.k = 'com' and cp.id = (r ->> 'consulta_id')::uuid),
  jsonb_build_object('B', jsonb_build_object('data_da_entrevista', '2026-12-12', 'data_provavel_do_parto', (current_date + 30)::text,
                                             'local_maternidade', 'Maternidade Exemplo', 'tipo_de_parto_esperado', 'cesarea')),
  'ficha: bloco B com data ISO, DPP, maternidade e a opção cesarea do DOC 1');
select is((select o.estagio_p2::text from oportunidade o, res where res.k = 'com' and o.id = (r ->> 'oportunidade_id')::uuid),
  'aguardando_nascimento', 'etapa preservada (não avança)');
select is((select o.estagio_p2::text from oportunidade o, res where res.k = 'sem' and o.id = (r ->> 'oportunidade_id')::uuid),
  'consulta_realizada', 'sem ficha em consulta_realizada: entra sem consulta');
select is((select (depois - antes)::int from contagem where tabela = 'public.consulta_prenatal'), 1, 'só uma consulta nova (a repetição não duplicou)');
select is((select coalesce(sum(depois - antes), 0)::int from contagem
            where tabela in ('public.tarefa', 'public.mensagem', 'public.cobranca', 'public.notificacao', 'public.visita',
                             'public.automacao_execucao', 'privado.fato_operacao', 'net._chamadas')),
  0, 'filas inalteradas: nenhuma tarefa, mensagem, cobrança, aviso, visita, execução, fato ou chamada HTTP');
select is((select string_agg(tabela, ',' order by tabela) from contagem where depois <> antes
            and tabela not in ('public.familia', 'public.pessoa', 'public.oportunidade', 'public.contrato', 'public.evento_familia',
                               'public.consulta_prenatal', 'public.log_auditoria')),
  null, 'só família, pessoa, oportunidade, contrato, linha do tempo, consulta e auditoria ganham linhas');

select * from finish();
rollback;
