-- =============================================================================
-- supabase/tests/164_importar_cliente_nascida_enfermeira.sql
--
-- Migration 0164 (pedido da Camila, 19/12): a importação de clientes antigas
--   * aceita bebê já nascido (bebe_nasceu, aguardando_alta pedem a data do
--     nascimento; atendimento_liberado pede também a alta);
--   * traz a enfermeira titular (nome ou e-mail de uma única profissional
--     ativa; desconhecida ou ambígua recusa a linha);
--   * a chegada da enfermeira (0141) passa sem clique: contrato assinado fora
--     do sistema vale como pago. Contrato normal continua pedindo cobrança.
--   * NADA sai: conta TODAS as tabelas antes e depois (inclusive depois de
--     rodar o cron de designações); só família, pessoa, oportunidade,
--     contrato, linha do tempo, auditoria, acompanhamento e designação ganham
--     linhas.
--
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(36);

insert into auth.users (id, email) values
  ('a1640000-0000-4000-8000-000000000001', 'dir.p164@exemplo.invalid'),
  ('a1640000-0000-4000-8000-000000000002', 'ana.p164@exemplo.invalid'),
  ('a1640000-0000-4000-8000-000000000003', 'bia.p164@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1640000-0000-4000-8000-000000000001', 'Diretoria P164', 'dir.p164@exemplo.invalid', true),
  ('a1640000-0000-4000-8000-000000000002', 'Ana Enfermeira P164', 'ana.p164@exemplo.invalid', true),
  ('a1640000-0000-4000-8000-000000000003', 'Bia Enfermeira P164', 'bia.p164@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1640000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1640000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a1640000-0000-4000-8000-000000000003', 'enfermeira');
insert into parametro (chave, valor) values
  ('visita_registro_horario', '{"tolerancia_futuro_minutos":5,"max_atraso_horas":48}')
on conflict (chave) do update set valor = excluded.valor;
insert into profissional (id, usuario_id, nome, funcao, vinculo, ativa) values
  ('d1640000-0000-4000-8000-000000000001', 'a1640000-0000-4000-8000-000000000002', 'Ána Enfermeira P164', 'enfermeira_obstetrica', 'mei', true),
  ('d1640000-0000-4000-8000-000000000002', 'a1640000-0000-4000-8000-000000000003', 'Bia Enfermeira P164', 'enfermeira_obstetrica', 'mei', true),
  ('d1640000-0000-4000-8000-000000000003', null, 'Maria Repetida P164', 'enfermeira_obstetrica', 'mei', true),
  ('d1640000-0000-4000-8000-000000000004', null, 'Maria Repetida P164', 'enfermeira_neonatal', 'mei', true),
  ('d1640000-0000-4000-8000-000000000005', null, 'Coordenadora P164', 'coordenacao', 'mei', true),
  ('d1640000-0000-4000-8000-000000000006', null, 'Inativa P164', 'enfermeira_obstetrica', 'mei', false);
update perfil set profissional_id = 'd1640000-0000-4000-8000-000000000001' where id = 'a1640000-0000-4000-8000-000000000002';
update perfil set profissional_id = 'd1640000-0000-4000-8000-000000000002' where id = 'a1640000-0000-4000-8000-000000000003';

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

create function testes.p164_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- 1. a marca não é gravável pelo app (é ela que libera a chegada)
select ok(not has_column_privilege('authenticated', 'public.contrato', 'assinado_fora_do_sistema', 'INSERT')
          and not has_column_privilege('authenticated', 'public.contrato', 'assinado_fora_do_sistema', 'UPDATE'),
  'app não grava contrato.assinado_fora_do_sistema');

-- 2. validação de datas e enfermeira
select testes.autenticar_authenticated('a1640000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'bebe_nasceu') $$),
  'importar_cliente_legado: data_nascimento_obrigatoria', 'bebê nasceu sem a data do nascimento: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'aguardando_alta') $$),
  'importar_cliente_legado: data_nascimento_obrigatoria', 'aguardando alta sem a data do nascimento: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'atendimento_liberado', current_date - 3) $$),
  'importar_cliente_legado: data_alta_obrigatoria', 'atendimento liberado sem a alta: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'aguardando_nascimento', current_date - 3) $$),
  'importar_cliente_legado: nascimento_fora_da_etapa', 'nascimento em etapa de antes do parto: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'aguardando_alta', current_date - 3, current_date - 1) $$),
  'importar_cliente_legado: alta_fora_da_etapa', 'alta antes de atendimento liberado: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'bebe_nasceu', current_date + 2) $$),
  'importar_cliente_legado: data_nascimento_invalida', 'nascimento no futuro: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'atendimento_liberado', current_date - 3, current_date - 5) $$),
  'importar_cliente_legado: data_alta_invalida', 'alta antes do nascimento: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date - 150, 'bebe_nasceu', current_date - 85) $$),
  'importar_cliente_legado: dpp_invalida', 'DPP mais de 60 dias antes do nascimento: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date - 80, 'bebe_nasceu', current_date - 85, null, 'Fulana Inexistente') $$),
  'importar_cliente_legado: enfermeira_desconhecida', 'bebê nascido há 85 dias com DPP de 80 dias atrás passa da DPP (para só na enfermeira)');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'bebe_nasceu', current_date - 3, null, 'Fulana Inexistente') $$),
  'importar_cliente_legado: enfermeira_desconhecida', 'enfermeira que não existe: recusa');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'bebe_nasceu', current_date - 3, null, 'Maria Repetida P164') $$),
  'importar_cliente_legado: enfermeira_ambigua', 'duas enfermeiras com o mesmo nome: recusa, sem adivinhar');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'bebe_nasceu', current_date - 3, null, 'Coordenadora P164') $$),
  'importar_cliente_legado: enfermeira_desconhecida', 'coordenação não entra como enfermeira');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'bebe_nasceu', current_date - 3, null, 'Inativa P164') $$),
  'importar_cliente_legado: enfermeira_desconhecida', 'profissional inativa não entra');
select is(testes.p164_erro($$ select api.importar_cliente_legado('Cliente P164', '+5511900001641', current_date, 'assinado', null, null, 'Bia Enfermeira P164') $$),
  'importar_cliente_legado: enfermeira_antes_do_pagamento', 'enfermeira antes do pagamento: recusa, como no fluxo normal');
select testes.encerrar();

-- 3. importação: zero saída, inclusive depois do cron
select pg_temp.contar('antes');
select testes.autenticar_authenticated('a1640000-0000-4000-8000-000000000001', 'aal2');
create temp table res (k text primary key, r jsonb);
grant all on res to authenticated;
insert into res values
  ('alta', api.importar_cliente_legado('Cliente Alta P164', '+5511900001641', current_date - 5, 'atendimento_liberado',
                                       current_date - 5, current_date - 2, '  ANA.P164@EXEMPLO.INVALID ')),
  ('nasceu', api.importar_cliente_legado('Cliente Nasceu P164', '+5511900001642', current_date - 1, 'bebe_nasceu',
                                         current_date - 1, null, 'ana enfermeira p164')),
  ('antiga', api.importar_cliente_legado('Cliente Antiga P164', '+5511900001643', current_date + 30, 'aguardando_nascimento'));
select testes.encerrar();
select lives_ok($$ select privado.processar_designacoes() $$, 'cron de designações roda');
select pg_temp.contar('depois');

select is(
  (select coalesce(string_agg(tabela || ' +' || (depois - antes), ', ' order by tabela), '')
     from contagem
    where depois <> antes
      and tabela not in ('public.familia', 'public.pessoa', 'public.oportunidade', 'public.contrato',
                         'public.evento_familia', 'public.log_auditoria',
                         'public.acompanhamento', 'public.designacao')),
  '',
  'ZERO linhas novas fora de família, pessoa, oportunidade, contrato, linha do tempo, auditoria, acompanhamento e designação');
select is(
  (select coalesce(sum(depois - antes), 0)::int from contagem
    where tabela in ('public.mensagem', 'public.tarefa', 'public.cobranca', 'public.automacao_execucao',
                     'public.notificacao', 'public.visita', 'privado.fato_operacao', 'net._chamadas')),
  0, 'mensagem, tarefa, cobrança, automação, aviso, visita, fato de nascimento/alta e chamada HTTP: nada');
select is((select (depois - antes)::int from contagem where tabela = 'public.designacao'), 2, 'duas designações (as linhas com enfermeira)');

select is((select f.data_nascimento || '|' || f.data_alta from familia f, res where res.k = 'alta' and f.id = (r ->> 'familia_id')::uuid),
  (current_date - 5) || '|' || (current_date - 2), 'nascimento e alta gravados na família');
select is((select o.estagio_p2::text from oportunidade o, res where res.k = 'alta' and o.id = (r ->> 'oportunidade_id')::uuid),
  'atendimento_liberado', 'oportunidade em atendimento liberado (o cron não mexeu)');
select is((select o.estagio_p2::text from oportunidade o, res where res.k = 'nasceu' and o.id = (r ->> 'oportunidade_id')::uuid),
  'bebe_nasceu', 'oportunidade em bebê nasceu');
select is((select d.profissional_id::text || '|' || d.papel || '|' || d.status || '|' || d.direta
             from designacao d, res where res.k = 'alta' and d.id = (r ->> 'designacao_id')::uuid),
  'd1640000-0000-4000-8000-000000000001|titular|aceita|true', 'enfermeira achada pelo e-mail vira titular aceita');
select is((select d.profissional_id::text from designacao d, res where res.k = 'nasceu' and d.id = (r ->> 'designacao_id')::uuid),
  'd1640000-0000-4000-8000-000000000001', 'enfermeira achada pelo nome, sem acento e sem caixa');
select is((select a.estado::text || '|' || (a.contrato_id = (r ->> 'contrato_id')::uuid)
             from acompanhamento a, res where res.k = 'alta' and a.id = (r ->> 'acompanhamento_id')::uuid),
  'aguardando|true', 'acompanhamento em aguardando, do contrato importado');
select is((privado.op_designada((select (r ->> 'familia_id')::uuid from res where k = 'alta'), 'titular')).profissional_id,
  'd1640000-0000-4000-8000-000000000001'::uuid, 'o fluxo normal enxerga a titular (privado.op_designada)');
select is((select r ->> 'designacao_id' from res where k = 'antiga'), null, 'linha sem enfermeira: sem designação (como na 0161)');
select is(current_setting('app.importacao_legado', true), '', 'a marca de importação não fica ligada depois');

-- 4. chegada: passa para a importada sem clique; contrato normal sem cobrança continua barrado
select ok(privado.chegada_liberada((select (r ->> 'acompanhamento_id')::uuid from res where k = 'alta')),
  'contrato assinado fora do sistema libera a chegada');
insert into visita (id, acompanhamento_id, profissional_id, dia_numero, data, hora_prevista) values
  ('e1640000-0000-4000-8000-000000000001', (select (r ->> 'acompanhamento_id')::uuid from res where k = 'alta'),
   'd1640000-0000-4000-8000-000000000001', 1, (now() at time zone 'America/Sao_Paulo')::date, time '08:00');
select testes.autenticar_authenticated('a1640000-0000-4000-8000-000000000002', 'aal2');
select is(api.registrar_chegada('e1640000-0000-4000-8000-000000000001') ->> 'estado', 'iniciada',
  'a enfermeira importada registra a chegada sem liberação manual');
select testes.encerrar();
select ok(not exists (select 1 from privado.chegada_liberacao l, res
                       where res.k = 'alta' and l.acompanhamento_id = (r ->> 'acompanhamento_id')::uuid),
  'sem liberação manual gravada');

insert into familia (id, nome_exibicao, dpp) values ('f1640000-0000-4000-8000-000000000001', 'Família Normal P164', current_date);
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status) values
  ('c1640000-0000-4000-8000-000000000001', 'f1640000-0000-4000-8000-000000000001',
   (select id from pacote_versao order by id limit 1), 100, 'teste', 'assinado');
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, estado) values
  ('e1640000-0000-4000-8000-000000000002', 'c1640000-0000-4000-8000-000000000001',
   'f1640000-0000-4000-8000-000000000001', 6, 3.0, 'aguardando');
select ok(not privado.chegada_liberada('e1640000-0000-4000-8000-000000000002'),
  'contrato normal assinado sem cobrança paga: chegada continua barrada');
update contrato set assinado_fora_do_sistema = true, status = 'rascunho' where id = 'c1640000-0000-4000-8000-000000000001';
select ok(not privado.chegada_liberada('e1640000-0000-4000-8000-000000000002'),
  'marca sem contrato assinado não libera');

-- 5. parabéns: designação fora da importação continua abrindo a tarefa (0107)
update familia set data_nascimento = current_date - 1 where id = 'f1640000-0000-4000-8000-000000000001';
delete from privado.fato_operacao where familia_id = 'f1640000-0000-4000-8000-000000000001';
insert into designacao (acompanhamento_id, profissional_id, papel, status, oferecida_em)
  values ('e1640000-0000-4000-8000-000000000002', 'd1640000-0000-4000-8000-000000000002', 'titular', 'aceita', now());
select ok(not coalesce((select ativa from automacao where id = 'nascimento'), false)
          or exists (select 1 from tarefa where familia_id = 'f1640000-0000-4000-8000-000000000001'
                       and payload ->> 'mensagemChave' = 'parabens_nascimento'),
  'designação normal com nascimento ainda abre a tarefa dos parabéns');
select ok(not exists (select 1 from tarefa t, res where res.k in ('alta', 'nasceu') and t.familia_id = (r ->> 'familia_id')::uuid),
  'importadas com nascimento e enfermeira: nenhuma tarefa (nem a dos parabéns)');

select ok(has_function_privilege('authenticated', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE'),
  'importar_cliente_legado: só authenticated executa');

select * from finish();
rollback;
