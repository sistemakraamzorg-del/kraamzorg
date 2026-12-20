-- =============================================================================
-- supabase/tests/168_importar_visitas_alta.sql
--
-- Migration 0168 (ponto 3 da Camila): família importada já com alta traz
-- primeira_visita, dias_atendimento e periodo_visitas; as visitas saem por
-- privado.gerar_visitas (o caminho da alta), sem a tarefa que avisa a família.
--   * validação: os três ou nenhum; primeira visita entre a alta e +30 dias;
--     dias de um pacote ativo; manhã ou tarde; enfermeira obrigatória;
--   * fora de Atendimento liberado as colunas são ignoradas;
--   * sem as colunas, tudo como na 0164 (zero visita);
--   * com elas: D1..Dn na data e hora do período, da titular, acompanhamento
--     ativo, contrato do pacote de mesmos dias, aviso à titular e NENHUMA
--     tarefa, mensagem ou cobrança;
--   * gerar_visitas fora da importação continua criando a tarefa da família.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(26);

insert into auth.users (id, email) values
  ('a1680000-0000-4000-8000-000000000001', 'dir.p168@exemplo.invalid'),
  ('a1680000-0000-4000-8000-000000000002', 'ana.p168@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1680000-0000-4000-8000-000000000001', 'Diretoria P168', 'dir.p168@exemplo.invalid', true),
  ('a1680000-0000-4000-8000-000000000002', 'Ana Enfermeira P168', 'ana.p168@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1680000-0000-4000-8000-000000000001', 'diretoria'),
  ('a1680000-0000-4000-8000-000000000002', 'enfermeira');
insert into profissional (id, usuario_id, nome, funcao, vinculo, ativa) values
  ('d1680000-0000-4000-8000-000000000001', 'a1680000-0000-4000-8000-000000000002', 'Ana Enfermeira P168', 'enfermeira_obstetrica', 'mei', true);
update perfil set profissional_id = 'd1680000-0000-4000-8000-000000000001' where id = 'a1680000-0000-4000-8000-000000000002';
update automacao set ativa = true where id = 'alta';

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

create function testes.p168_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- 1. validação (alta há 2 dias, nascimento há 5)
select testes.autenticar_authenticated('a1680000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p168_erro($$ select api.importar_cliente_legado('C P168', '+5511900001681', current_date - 5, 'atendimento_liberado', current_date - 5, current_date - 2, 'Ana Enfermeira P168', current_date, null, null) $$),
  'importar_cliente_legado: visitas_incompletas', 'só a primeira visita, sem dias e período: recusa');
select is(testes.p168_erro($$ select api.importar_cliente_legado('C P168', '+5511900001681', current_date - 5, 'atendimento_liberado', current_date - 5, current_date - 2, 'Ana Enfermeira P168', current_date, 6, null) $$),
  'importar_cliente_legado: visitas_incompletas', 'sem o período: recusa');
select is(testes.p168_erro($$ select api.importar_cliente_legado('C P168', '+5511900001681', current_date - 5, 'atendimento_liberado', current_date - 5, current_date - 2, 'Ana Enfermeira P168', current_date - 3, 6, 'manha') $$),
  'importar_cliente_legado: primeira_visita_antes_da_alta', 'primeira visita antes da alta: recusa');
select is(testes.p168_erro($$ select api.importar_cliente_legado('C P168', '+5511900001681', current_date - 5, 'atendimento_liberado', current_date - 5, current_date - 2, 'Ana Enfermeira P168', current_date + 29, 6, 'manha') $$),
  'importar_cliente_legado: primeira_visita_invalida', 'primeira visita mais de 30 dias depois da alta: recusa');
select is(testes.p168_erro($$ select api.importar_cliente_legado('C P168', '+5511900001681', current_date - 5, 'atendimento_liberado', current_date - 5, current_date - 2, 'Ana Enfermeira P168', current_date, 8, 'manha') $$),
  'importar_cliente_legado: dias_sem_pacote', '8 dias sem pacote ativo de 8 dias: recusa');
select is(testes.p168_erro($$ select api.importar_cliente_legado('C P168', '+5511900001681', current_date - 5, 'atendimento_liberado', current_date - 5, current_date - 2, 'Ana Enfermeira P168', current_date, 6, 'noite_avaliar') $$),
  'importar_cliente_legado: periodo_invalido', 'período que não é manhã nem tarde: recusa');
select is(testes.p168_erro($$ select api.importar_cliente_legado('C P168', '+5511900001681', current_date - 5, 'atendimento_liberado', current_date - 5, current_date - 2, null, current_date, 6, 'manha') $$),
  'importar_cliente_legado: visitas_sem_enfermeira', 'visitas sem enfermeira: recusa');
select testes.encerrar();

-- 2. importação: com visitas (12 dias, tarde), sem as colunas, e sem alta com as colunas
select pg_temp.contar('antes');
select testes.autenticar_authenticated('a1680000-0000-4000-8000-000000000001', 'aal2');
create temp table res (k text primary key, r jsonb);
grant all on res to authenticated;
insert into res values
  ('visitas', api.importar_cliente_legado('Cliente Visitas P168', '+5511900001681', current_date - 5, 'atendimento_liberado',
                                          current_date - 5, current_date - 2, 'Ana Enfermeira P168', current_date + 1, 12, 'tarde')),
  ('sem', api.importar_cliente_legado('Cliente Sem P168', '+5511900001682', current_date - 5, 'atendimento_liberado',
                                      current_date - 5, current_date - 2, 'Ana Enfermeira P168')),
  ('nasceu', api.importar_cliente_legado('Cliente Nasceu P168', '+5511900001683', current_date - 1, 'bebe_nasceu',
                                         current_date - 1, null, 'Ana Enfermeira P168', current_date + 1, 6, 'manha'));
select testes.encerrar();
select pg_temp.contar('depois');

select is((select (r ->> 'visitas')::int from res where k = 'visitas'), 12, 'devolve 12 visitas');
select is((select count(*)::int from visita v, res where res.k = 'visitas' and v.acompanhamento_id = (r ->> 'acompanhamento_id')::uuid), 12,
  '12 visitas marcadas');
select is((select min(v.data) || '|' || max(v.data) || '|' || min(v.dia_numero) || '|' || max(v.dia_numero)
             from visita v, res where res.k = 'visitas' and v.acompanhamento_id = (r ->> 'acompanhamento_id')::uuid),
  (current_date + 1) || '|' || (current_date + 12) || '|1|12', 'D1 na primeira visita, um dia corrido por visita até D12');
select is((select string_agg(distinct v.hora_prevista::text || '|' || v.profissional_id || '|' || v.estado, ',')
             from visita v, res where res.k = 'visitas' and v.acompanhamento_id = (r ->> 'acompanhamento_id')::uuid),
  '14:00:00|d1680000-0000-4000-8000-000000000001|agendada', 'hora da tarde (parâmetro), da titular, agendadas');
select is((select a.estado::text || '|' || a.periodo || '|' || a.inicio_efetivo || '|' || a.dias_contratados
             from acompanhamento a, res where res.k = 'visitas' and a.id = (r ->> 'acompanhamento_id')::uuid),
  'ativo|tarde|' || (current_date + 1) || '|12', 'acompanhamento ativo, tarde, D1 e 12 dias');
select is((select p.dias from contrato k join pacote_versao pv on pv.id = k.pacote_versao_id join pacote p on p.id = pv.pacote_id, res
            where res.k = 'visitas' and k.id = (r ->> 'contrato_id')::uuid), 12, 'contrato no pacote de 12 dias');
select is((select f.data_inicio_efetivo from familia f, res where res.k = 'visitas' and f.id = (r ->> 'familia_id')::uuid),
  current_date + 1, 'família com o D1');
select is((select count(*)::int from notificacao n where n.titulo = 'Um acompanhamento seu foi liberado'
             and n.usuario_id = 'a1680000-0000-4000-8000-000000000002'), 1, 'a titular é avisada, como na alta');
select is((select coalesce(sum(depois - antes), 0)::int from contagem
            where tabela in ('public.tarefa', 'public.mensagem', 'public.cobranca', 'privado.fato_operacao', 'net._chamadas')),
  0, 'nenhuma tarefa (nem a que avisa a família), mensagem, cobrança, fato ou chamada HTTP');
select is((select (r ->> 'visitas') from res where k = 'sem'), null, 'sem as colunas: sem visitas (como na 0164)');
select is((select count(*)::int from visita v, res where res.k = 'sem' and v.acompanhamento_id = (r ->> 'acompanhamento_id')::uuid), 0,
  'sem as colunas: nenhuma visita');
select is((select a.estado::text from acompanhamento a, res where res.k = 'sem' and a.id = (r ->> 'acompanhamento_id')::uuid),
  'aguardando', 'sem as colunas: acompanhamento aguardando');
select is((select count(*)::int from visita v, res where res.k = 'nasceu' and v.acompanhamento_id = (r ->> 'acompanhamento_id')::uuid), 0,
  'sem alta: as colunas são ignoradas, nenhuma visita');
select is((select f.data_inicio_efetivo from familia f, res where res.k = 'nasceu' and f.id = (r ->> 'familia_id')::uuid), null,
  'sem alta: a família não guarda o D1');
select is((select (depois - antes)::int from contagem where tabela = 'public.visita'), 12, 'só as 12 visitas da linha com alta');
select is(current_setting('app.importacao_legado', true), '', 'a marca de importação não fica ligada depois');

-- 3. fora da importação, gerar_visitas continua criando a tarefa da família
update acompanhamento a set inicio_efetivo = current_date + 1, periodo = 'manha'
  from res where res.k = 'sem' and a.id = (r ->> 'acompanhamento_id')::uuid;
select is(privado.gerar_visitas((select (r ->> 'familia_id')::uuid from res where k = 'sem')), 6, 'gerar_visitas normal: 6 visitas');
select ok(not coalesce((select ativa from automacao where id = 'alta'), false)
          or exists (select 1 from tarefa t, res where res.k = 'sem' and t.familia_id = (r ->> 'familia_id')::uuid
                       and t.tipo = 'enviar_guia')
          or exists (select 1 from automacao_execucao e, res where res.k = 'sem' and e.familia_id = (r ->> 'familia_id')::uuid
                       and e.status::text like 'abortada%'),
  'gerar_visitas normal: a tarefa que avisa a família continua nascendo (ou o freio a barrou)');

select ok(has_function_privilege('authenticated', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.importar_cliente_legado(text,text,date,text,date,date,text,date,integer,periodo_visita,integer,date,text,text,integer,uuid,date,date,text,text)', 'EXECUTE'),
  'importar_cliente_legado: só authenticated executa');

select * from finish();
rollback;
