-- =============================================================================
-- supabase/tests/169_importar_vendas.sql
--
-- Migration 0169 (lote A, vendas antigas): api.importar_cliente_legado ganha
-- valor, data da venda, pacote, forma de pagamento, parcelas e a versão
-- esperada da prévia; a escolha do pacote é uma regra só
-- (privado.resolver_pacote_legado), na prévia e na gravação.
--   * CSV antigo (sem os parâmetros novos): valor 0, versão mais barata, sem
--     o pacote sob_medida ("teste" de 18/12);
--   * pacote pelo nome exato, vigência na data da venda (mudança de versão),
--     dias incompatíveis, desconhecido, sob_medida, sem vigência e empate
--     bloqueiam; versão esperada divergente bloqueia;
--   * pagamento: pix = 1, Nx = cartão e N, vazio = null e 1; combinações
--     incoerentes, zero, fração (não é integer) e data futura recusadas;
--   * assinado_em ao meio-dia de São Paulo da data da venda;
--   * duplicata, permissões, totais e NENHUM efeito externo.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(41);

insert into auth.users (id, email) values
  ('a1690000-0000-4000-8000-000000000001', 'dir.p169@exemplo.invalid'),
  ('a1690000-0000-4000-8000-000000000002', 'ana.p169@exemplo.invalid'),
  ('a1690000-0000-4000-8000-000000000003', 'com.p169@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1690000-0000-4000-8000-000000000001', 'Diretoria P169', 'dir.p169@exemplo.invalid', true),
  ('a1690000-0000-4000-8000-000000000002', 'Ana Enfermeira P169', 'ana.p169@exemplo.invalid', true),
  ('a1690000-0000-4000-8000-000000000003', 'Comercial P169', 'com.p169@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1690000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1690000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a1690000-0000-4000-8000-000000000003', 'comercial');
insert into profissional (id, usuario_id, nome, funcao, vinculo, ativa) values
  ('d1690000-0000-4000-8000-000000000001', 'a1690000-0000-4000-8000-000000000002', 'Ana Enfermeira P169', 'enfermeira_obstetrica', 'mei', true);
update perfil set profissional_id = 'd1690000-0000-4000-8000-000000000001' where id = 'a1690000-0000-4000-8000-000000000002';

-- o pacote "teste" de 18/12: sob_medida, nome em minúsculas, mais barato e
-- (aqui, de propósito) ativo; e dois pacotes de mesmo nome para o empate
insert into pacote (id, nome, dias, ativo, sob_medida) values
  ('b1690000-0000-4000-8000-000000000001', 'essencial', 6, true, true),
  ('b1690000-0000-4000-8000-000000000002', 'Duplo P169', 6, true, false),
  ('b1690000-0000-4000-8000-000000000003', 'Duplo P169', 6, true, false);
insert into pacote_versao (pacote_id, valor_centavos, horas_por_visita, vigencia_inicio) values
  ('b1690000-0000-4000-8000-000000000001', 100, 3, date '2025-01-01'),
  ('b1690000-0000-4000-8000-000000000002', 200000, 3, date '2025-01-01'),
  ('b1690000-0000-4000-8000-000000000003', 200000, 3, date '2025-01-01');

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

create function testes.p169_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

create temp table ids (k text primary key, v uuid);
insert into ids
select 'essencial_atual', pv.id from pacote_versao pv join pacote p on p.id = pv.pacote_id
 where p.nome = 'Essencial' and pv.vigencia_fim is null
union all
select 'essencial_antiga', pv.id from pacote_versao pv join pacote p on p.id = pv.pacote_id
 where p.nome = 'Essencial' and pv.vigencia_fim = date '2026-02-28'
union all
select 'continuado_atual', pv.id from pacote_versao pv join pacote p on p.id = pv.pacote_id
 where p.nome = 'Continuado' and pv.vigencia_fim is null;
grant all on ids to authenticated;

-- 1. permissões
select ok(has_function_privilege('authenticated', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE')
          and not has_function_privilege('service_role', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE'),
  'importar_cliente_legado: só authenticated executa (nem anon nem service_role)');
select ok(has_function_privilege('authenticated', 'api.previa_pacote_legado(text,integer,date)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.previa_pacote_legado(text,integer,date)', 'EXECUTE')
          and not has_function_privilege('service_role', 'api.previa_pacote_legado(text,integer,date)', 'EXECUTE'),
  'previa_pacote_legado: só authenticated executa');
select ok(not has_function_privilege('authenticated', 'privado.resolver_pacote_legado(text,integer,date)', 'EXECUTE')
          and not has_function_privilege('anon', 'privado.resolver_pacote_legado(text,integer,date)', 'EXECUTE'),
  'resolver_pacote_legado: sem grant');
select is((select count(*)::int from pg_proc where proname = 'importar_cliente_legado'
             and pronamespace = 'api'::regnamespace), 1, 'uma assinatura só (sem chamada ambígua)');
select is((select count(*)::int from pg_proc where proname in ('importar_cliente_legado', 'previa_pacote_legado', 'resolver_pacote_legado')
             and prosecdef = (proname <> 'resolver_pacote_legado')
             and proconfig @> array['search_path=""']), 3, 'search_path fixo; as duas de api são security definer');
select is(provolatile::text, 's', 'a prévia é somente leitura (stable)')
  from pg_proc where proname = 'previa_pacote_legado';

select testes.autenticar_authenticated('a1690000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($$ select api.previa_pacote_legado('Essencial', null, current_date) $$, '42501', null, 'comercial não vê a prévia');
select testes.encerrar();
select testes.autenticar_authenticated('a1690000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date, p_pacote => 'Essencial') $$, '42501', null, 'diretoria sem MFA não importa');
select testes.encerrar();

-- 2. prévia: a mesma regra que a gravação
select testes.autenticar_authenticated('a1690000-0000-4000-8000-000000000001', 'aal2');
select is((api.previa_pacote_legado('Essencial', null, current_date) ->> 'pacote_versao_id')::uuid,
  (select v from ids where k = 'essencial_atual'), 'prévia: Essencial hoje = versão vigente');
select is((api.previa_pacote_legado('  Essencial ', null, date '2026-02-15') ->> 'pacote_versao_id')::uuid,
  (select v from ids where k = 'essencial_antiga'), 'prévia: vigência na data da venda (versão anterior), nome com espaços');
select is(api.previa_pacote_legado('Essencial', null, current_date) - 'pacote_versao_id' - 'data_referencia' - 'vigencia_inicio',
  jsonb_build_object('nome', 'Essencial', 'dias', 6, 'vigencia_fim', null, 'valor_centavos', 420000,
                     'parcelas_max_sem_juros', 4, 'escolha', 'nome'),
  'prévia: nome, dias, vigência e preço de tabela');
select is(api.previa_pacote_legado('essencial', null, current_date) ->> 'erro', 'pacote_desconhecido', 'prévia: o pacote teste (sob_medida) não é escolhido pelo nome');
select is(api.previa_pacote_legado('ESSENCIAL', null, current_date) ->> 'erro', 'pacote_desconhecido', 'prévia: nome exato (sem ignorar maiúsculas)');
select is(api.previa_pacote_legado('Essencial', 12, current_date) ->> 'erro', 'pacote_dias_incompativeis', 'prévia: dias incompatíveis');
select is(api.previa_pacote_legado('Essencial', null, date '2024-06-01') ->> 'erro', 'pacote_sem_versao_vigente', 'prévia: sem versão na data');
select is(api.previa_pacote_legado('Duplo P169', null, current_date) ->> 'erro', 'pacote_ambiguo', 'prévia: empate bloqueia');
select is((api.previa_pacote_legado(null, null, null) ->> 'valor_centavos')::int || '|' || (api.previa_pacote_legado(null, null, null) ->> 'escolha'),
  '200000|mais_barato', 'prévia sem pacote (CSV antigo): a mais barata, sem o pacote teste de 100 centavos');

-- 3. validação da venda
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 0, p_data_venda => current_date) $$), 'importar_cliente_legado: valor_invalido', 'valor zero: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000) $$), 'importar_cliente_legado: venda_incompleta', 'valor sem data: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date + 2) $$), 'importar_cliente_legado: data_venda_invalida', 'data da venda no futuro: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date, p_forma_pagamento => 'boleto') $$), 'importar_cliente_legado: forma_pagamento_invalida', 'forma desconhecida: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date, p_forma_pagamento => 'pix', p_parcelas => 3) $$), 'importar_cliente_legado: pagamento_incoerente', 'pix em 3 parcelas: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date, p_parcelas => 2) $$), 'importar_cliente_legado: pagamento_incoerente', 'parcelas sem forma: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date, p_forma_pagamento => 'cartao', p_parcelas => 0) $$), 'importar_cliente_legado: parcelas_invalidas', 'zero parcelas: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_forma_pagamento => 'pix') $$), 'importar_cliente_legado: pagamento_sem_valor', 'forma sem valor: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date, p_pacote => 'Essencial', p_versao_esperada => (select v from ids where k = 'essencial_atual')) $$),
  null, 'versão esperada igual à da prévia: entra');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169 b', '+5511900001692', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => date '2026-02-15', p_pacote => 'Essencial', p_versao_esperada => (select v from ids where k = 'essencial_atual')) $$),
  'importar_cliente_legado: versao_divergente', 'mudança de versão entre a prévia e a data da venda: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169 c', '+5511900001693', current_date + 60, 'aguardando_nascimento',
  p_pacote => 'essencial') $$), 'importar_cliente_legado: pacote_desconhecido', 'pacote teste pelo nome: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169 c', '+5511900001693', current_date - 5, 'atendimento_liberado',
  current_date - 5, current_date - 2, 'Ana Enfermeira P169', current_date, 12, 'manha', p_pacote => 'Essencial') $$),
  'importar_cliente_legado: pacote_dias_incompativeis', 'Essencial com 12 dias de visitas: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169 c', '+5511900001693', current_date + 60, 'aguardando_nascimento',
  p_pacote => 'Duplo P169') $$), 'importar_cliente_legado: pacote_ambiguo', 'empate: recusa');
select is(testes.p169_erro($$ select api.importar_cliente_legado('C P169 d', '+5511900001691', current_date + 60, 'aguardando_nascimento',
  p_valor_centavos => 420000, p_data_venda => current_date, p_pacote => 'Essencial') $$),
  'importar_cliente_legado: telefone_ja_cadastrado', 'duplicata (mesmo telefone): recusa');
select testes.encerrar();

-- 4. gravação: CSV antigo, pix, cartão em 3x com enfermeira, sem forma
select pg_temp.contar('antes');
select testes.autenticar_authenticated('a1690000-0000-4000-8000-000000000001', 'aal2');
create temp table res (k text primary key, r jsonb);
grant all on res to authenticated;
insert into res values
  ('antigo', api.importar_cliente_legado('Cliente Antigo P169', '+5511900001694', current_date + 60, 'aguardando_nascimento')),
  ('pix', api.importar_cliente_legado('Cliente Pix P169', '+5511900001695', current_date + 40, 'aguardando_consulta_prenatal',
      p_valor_centavos => 399000, p_data_venda => date '2026-10-21', p_pacote => 'Essencial', p_forma_pagamento => 'pix', p_parcelas => 1,
      p_versao_esperada => (select v from ids where k = 'essencial_atual'))),
  ('cartao', api.importar_cliente_legado('Cliente Cartao P169', '+5511900001696', current_date + 20, 'enfermeira_designada',
      null, null, 'ana.p169@exemplo.invalid',
      p_valor_centavos => 810000, p_data_venda => current_date - 1, p_pacote => 'Continuado', p_forma_pagamento => 'cartao', p_parcelas => 3)),
  ('semforma', api.importar_cliente_legado('Cliente Sem Forma P169', '+5511900001697', current_date + 90, 'aguardando_consulta_prenatal',
      p_valor_centavos => 500000, p_data_venda => current_date, p_pacote => 'Essencial'));
select testes.encerrar();
select pg_temp.contar('depois');

select is((select k.valor_centavos || '|' || k.parcelas || '|' || coalesce(k.forma_pagamento, '-') || '|' || (k.pacote_versao_id = (privado.resolver_pacote_legado(null, null, null) ->> 'pacote_versao_id')::uuid)
             || '|' || (select p.sob_medida from pacote_versao pv join pacote p on p.id = pv.pacote_id where pv.id = k.pacote_versao_id)
             from contrato k, res where res.k = 'antigo' and k.id = (r ->> 'contrato_id')::uuid),
  '0|1|-|true|false', 'CSV antigo: valor 0, 1 parcela, sem forma, a mais barata sem o pacote teste (0168)');
select is((select k.assinado_em > now() - interval '1 minute' from contrato k, res where res.k = 'antigo' and k.id = (r ->> 'contrato_id')::uuid),
  true, 'CSV antigo: assinado_em = agora, como na 0168');
select is((select k.valor_centavos || '|' || k.parcelas || '|' || k.forma_pagamento || '|' || k.desconto_centavos || '|' || k.status || '|' || k.assinado_fora_do_sistema
             from contrato k, res where res.k = 'pix' and k.id = (r ->> 'contrato_id')::uuid),
  '399000|1|pix|0|assinado|true', 'pix: valor histórico sem recalcular desconto, 1 parcela');
select is((select k.assinado_em from contrato k, res where res.k = 'pix' and k.id = (r ->> 'contrato_id')::uuid),
  timestamptz '2026-10-21 12:00:00-03', 'assinado_em ao meio-dia de São Paulo da data da venda');
select is((select (r ->> 'pacote_versao_id')::uuid from res where k = 'pix'), (select v from ids where k = 'essencial_atual'),
  'devolve pacote_versao_id (o mesmo da prévia)');
select is((select k.valor_centavos || '|' || k.parcelas || '|' || k.forma_pagamento || '|' || (k.pacote_versao_id = (select v from ids where k = 'continuado_atual'))
             from contrato k, res where res.k = 'cartao' and k.id = (r ->> 'contrato_id')::uuid),
  '810000|3|cartao|true', 'cartão 3x no Continuado');
select is((select k.parcelas || '|' || coalesce(k.forma_pagamento, '-') from contrato k, res where res.k = 'semforma' and k.id = (r ->> 'contrato_id')::uuid),
  '1|-', 'sem forma: null e 1 parcela');
select is((select sum(k.valor_centavos)::int from contrato k, res where k.id = (r ->> 'contrato_id')::uuid), 1709000,
  'totais: soma dos valores das quatro linhas');
select is((select coalesce(sum(depois - antes), 0)::int from contagem
            where tabela in ('public.tarefa', 'public.mensagem', 'public.cobranca', 'public.notificacao', 'public.visita',
                             'privado.fato_operacao', 'net._chamadas')),
  0, 'nenhuma cobrança, recebível, tarefa, mensagem, aviso, visita, fato ou chamada HTTP');
select is((select string_agg(tabela, ',' order by tabela) from contagem where depois <> antes
            and tabela not in ('public.familia', 'public.pessoa', 'public.oportunidade', 'public.contrato', 'public.evento_familia',
                               'public.acompanhamento', 'public.designacao', 'public.log_auditoria')),
  null, 'só família, pessoa, oportunidade, contrato, linha do tempo, acompanhamento, designação e auditoria ganham linhas');

select * from finish();
rollback;
