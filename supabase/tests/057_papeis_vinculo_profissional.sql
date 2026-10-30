-- =============================================================================
-- supabase/tests/057_papeis_vinculo_profissional.sql
--
-- Revisão 1, item 9 (reunião de 15/10): vários papéis por pessoa, a enfermeira
-- só vê a família designada a ela, coordenação e diretoria veem tudo, e a
-- designação parte do cadastro de equipe. Migration 0057. Prova:
--   1. A enfermeira não vê a família não designada em nenhuma tabela de public
--      que leve familia_id, acompanhamento_id ou visita_id, nem pelas funções
--      de api da enfermeira; vê a dela. Coordenação e diretoria veem as duas.
--   2. Dois papéis somam: enfermeira + coordenação vê tudo; enfermeira +
--      comercial vê a família pelo lado comercial, mas o assistencial continua
--      só o designado.
--   3. Designação nova (aceita) abre o acesso na hora; cancelada fecha.
--   4. api.usuarios_para_vincular_profissional: lista, papel e AAL.
--   5. api.salvar_profissional: login sem papel de visita recusado; trocar ou
--      tirar login já ligado só a diretoria, com log; tirar o login fecha.
--   6. api.definir_papeis: só a diretoria, ninguém tira de si a diretoria,
--      tirar o papel fecha o acesso, log de cada mudança.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(58);

-- -----------------------------------------------------------------------------
-- 0. Preparação
--
-- Usuários (...57000000-...0x):
--   01 enfermeira (P1, designada à F1)   02 enfermeira 2 (P2, designada à F2)
--   03 coordenação   04 diretoria   05 enfermeira + coordenação (sem cadastro)
--   06 enfermeira + comercial (P6, sem designação)   07 comercial
--   08 enfermeira nova (sem cadastro de profissional)
-- -----------------------------------------------------------------------------

create temp table u57 (chave text primary key, id uuid not null) on commit drop;
insert into u57 values
  ('enf',       'a5700000-0000-4000-8000-000000000001'),
  ('enf2',      'a5700000-0000-4000-8000-000000000002'),
  ('coord',     'a5700000-0000-4000-8000-000000000003'),
  ('dir',       'a5700000-0000-4000-8000-000000000004'),
  ('enf_coord', 'a5700000-0000-4000-8000-000000000005'),
  ('enf_com',   'a5700000-0000-4000-8000-000000000006'),
  ('com',       'a5700000-0000-4000-8000-000000000007'),
  ('enf_novo',  'a5700000-0000-4000-8000-000000000008');
grant select on u57 to authenticated;

create function testes.u57(p_chave text) returns uuid
  language sql stable as $$ select id from u57 where chave = p_chave $$;
grant execute on function testes.u57(text) to authenticated;

insert into auth.users (id, email) select id, chave || '.057@exemplo.invalid' from u57;
insert into perfil (id, nome, email) select id, 'Perfil Teste 057 ' || chave, chave || '.057@exemplo.invalid' from u57;
insert into usuario_papel (usuario_id, papel) values
  (testes.u57('enf'), 'enfermeira'), (testes.u57('enf2'), 'enfermeira'),
  (testes.u57('coord'), 'coordenacao'), (testes.u57('dir'), 'diretoria'),
  (testes.u57('enf_coord'), 'enfermeira'), (testes.u57('enf_coord'), 'coordenacao'),
  (testes.u57('enf_com'), 'enfermeira'), (testes.u57('enf_com'), 'comercial'),
  (testes.u57('com'), 'comercial'), (testes.u57('enf_novo'), 'enfermeira');

insert into regiao (id, nome, praca, limite_familias_semana)
  values ('b5700000-0000-4000-8000-000000000001', 'Região Teste 057', 'Praça Teste', 5);
insert into pacote (id, nome, dias) values ('b5700000-0000-4000-8000-000000000002', 'Pacote Teste 057', 6);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b5700000-0000-4000-8000-000000000003', 'b5700000-0000-4000-8000-000000000002', 100, 6, '2020-01-01');

insert into familia (id, nome_exibicao, origem) values
  ('c5700000-0000-4000-8000-000000000001', 'Família Teste Um 057', 'site'),
  ('c5700000-0000-4000-8000-000000000002', 'Família Teste Dois 057', 'site');
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao) values
  ('c5700000-0000-4000-8000-000000000011', 'c5700000-0000-4000-8000-000000000001', 'b5700000-0000-4000-8000-000000000003', 100, 'teste'),
  ('c5700000-0000-4000-8000-000000000012', 'c5700000-0000-4000-8000-000000000002', 'b5700000-0000-4000-8000-000000000003', 100, 'teste');

insert into profissional (id, usuario_id, nome, funcao, regioes) values
  ('d5700000-0000-4000-8000-000000000001', testes.u57('enf'),     'Enfermeira Teste Um 057',   'enfermeira_obstetrica', array['b5700000-0000-4000-8000-000000000001'::uuid]),
  ('d5700000-0000-4000-8000-000000000002', testes.u57('enf2'),    'Enfermeira Teste Dois 057', 'enfermeira_neonatal',   array['b5700000-0000-4000-8000-000000000001'::uuid]),
  ('d5700000-0000-4000-8000-000000000006', testes.u57('enf_com'), 'Enfermeira Teste Seis 057', 'enfermeira_neonatal',   array['b5700000-0000-4000-8000-000000000001'::uuid]);

insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita) values
  ('e5700000-0000-4000-8000-000000000001', 'c5700000-0000-4000-8000-000000000011', 'c5700000-0000-4000-8000-000000000001', 6, 6),
  ('e5700000-0000-4000-8000-000000000002', 'c5700000-0000-4000-8000-000000000012', 'c5700000-0000-4000-8000-000000000002', 6, 6);
insert into designacao (acompanhamento_id, profissional_id, papel, status) values
  ('e5700000-0000-4000-8000-000000000001', 'd5700000-0000-4000-8000-000000000001', 'titular', 'aceita'),
  ('e5700000-0000-4000-8000-000000000002', 'd5700000-0000-4000-8000-000000000002', 'titular', 'aceita');
insert into visita (id, acompanhamento_id, profissional_id, dia_numero, data) values
  ('e5700000-0000-4000-8000-000000000011', 'e5700000-0000-4000-8000-000000000001', 'd5700000-0000-4000-8000-000000000001', 1,
   (now() at time zone 'America/Sao_Paulo')::date),
  ('e5700000-0000-4000-8000-000000000012', 'e5700000-0000-4000-8000-000000000002', 'd5700000-0000-4000-8000-000000000002', 1,
   (now() at time zone 'America/Sao_Paulo')::date);
insert into evento_familia (familia_id, tipo, titulo, restrito) values
  ('c5700000-0000-4000-8000-000000000001', 'teste', 'Evento teste um', false),
  ('c5700000-0000-4000-8000-000000000002', 'teste', 'Evento teste dois', false);

-- Linhas da família, do acompanhamento ou da visita que o usuário vê em cada
-- tabela de public com essas colunas (select direto). -1 = permissão negada.
create function testes.linhas_057(p_sub uuid, p_familia uuid, p_acomp uuid, p_visita uuid)
  returns table (tabela text, n bigint)
  language plpgsql
  as $$
declare
  t record;
  v_cond text;
begin
  for t in
    select c.oid::regclass::text as nome,
           bool_or(a.attname = 'familia_id') as tem_f,
           bool_or(a.attname = 'acompanhamento_id') as tem_a,
           bool_or(a.attname = 'visita_id') as tem_v
    from pg_class c
    join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and not a.attisdropped
                       and a.attname in ('familia_id', 'acompanhamento_id', 'visita_id')
    where c.relkind in ('r', 'p', 'v')
    group by c.oid
    order by 1
  loop
    v_cond := concat_ws(' or ',
      case when t.tem_f then format('familia_id = %L', p_familia) end,
      case when t.tem_a then format('acompanhamento_id = %L', p_acomp) end,
      case when t.tem_v then format('visita_id = %L', p_visita) end);
    tabela := t.nome;
    perform testes.autenticar_authenticated(p_sub, 'aal2');
    begin
      execute format('select count(*) from %s where %s', t.nome, v_cond) into n;
    exception when insufficient_privilege then
      n := -1;
    end;
    perform testes.encerrar();
    return next;
  end loop;
end;
$$;

-- Também as tabelas-base, com chave id
create function testes.ve_057(p_sub uuid, p_sql text) returns bigint
  language plpgsql
  as $$
declare
  v_n bigint;
begin
  perform testes.autenticar_authenticated(p_sub, 'aal2');
  begin
    execute p_sql into v_n;
  exception when insufficient_privilege then
    v_n := -1;
  end;
  perform testes.encerrar();
  return v_n;
end;
$$;


-- -----------------------------------------------------------------------------
-- 1. Enfermeira: só a família designada, em tabela e em função
-- -----------------------------------------------------------------------------

select is_empty(
  $$ select tabela || ' = ' || n from testes.linhas_057(testes.u57('enf'),
       'c5700000-0000-4000-8000-000000000002', 'e5700000-0000-4000-8000-000000000002',
       'e5700000-0000-4000-8000-000000000012') where n > 0 $$,
  'enfermeira: nenhuma linha da família não designada em nenhuma tabela de public com familia_id, acompanhamento_id ou visita_id');
select is(testes.ve_057(testes.u57('enf'), $$ select count(*) from familia where id = 'c5700000-0000-4000-8000-000000000002' $$),
  0::bigint, 'enfermeira não lê a família não designada na tabela familia');

select ok((select count(*) from testes.linhas_057(testes.u57('enf'),
       'c5700000-0000-4000-8000-000000000001', 'e5700000-0000-4000-8000-000000000001',
       'e5700000-0000-4000-8000-000000000011') where tabela in ('acompanhamento', 'visita', 'designacao') and n > 0) = 3,
  'enfermeira vê a própria família em acompanhamento, visita e designação');

select testes.autenticar_authenticated(testes.u57('enf'), 'aal2');
select lives_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000001') $$,
  'enfermeira abre a ficha assistencial da família designada');
select throws_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$, '42501', null,
  'enfermeira não abre a ficha assistencial da família não designada');
select throws_ok($$ select api.checklist_visita('e5700000-0000-4000-8000-000000000012') $$, '42501', null,
  'enfermeira não abre o checklist da visita da família não designada');
select throws_ok($$ select api.registrar_anexo_audio('e5700000-0000-4000-8000-000000000012', 'teste', 10) $$, '42501', null,
  'enfermeira não anexa áudio na visita da família não designada');
select throws_ok($$ select api.base_evolucao('e5700000-0000-4000-8000-000000000002') $$, '42501', null,
  'enfermeira não lê a base da evolução da família não designada');
select throws_like($$ select api.tarefa_criar('Tarefa teste 057', null, null, 'c5700000-0000-4000-8000-000000000002', null, 'normal') $$,
  '%familia_fora_do_alcance%', 'enfermeira não cria tarefa na família não designada');
select ok(api.portal_familias()::text like '%c5700000-0000-4000-8000-000000000001%'
          and api.portal_familias()::text not like '%c5700000-0000-4000-8000-000000000002%',
  'portal_familias: só a família designada');
select is((select count(*)::integer from api.familias_do_dia(null) where familia_id = 'c5700000-0000-4000-8000-000000000002'), 0,
  'familias_do_dia: nenhuma visita da família não designada');
select is((select count(*)::integer from api.familias_do_dia(null) where familia_id = 'c5700000-0000-4000-8000-000000000001'), 1,
  'familias_do_dia: a visita da família designada');
select ok(api.alertas_clinicos('todos', 'c5700000-0000-4000-8000-000000000002')::text not like '%c5700000-0000-4000-8000-000000000002%',
  'alertas_clinicos: nada da família não designada');
select testes.encerrar();

-- coordenação e diretoria veem as duas
select ok((select count(*) from testes.linhas_057(testes.u57('coord'),
       'c5700000-0000-4000-8000-000000000002', 'e5700000-0000-4000-8000-000000000002',
       'e5700000-0000-4000-8000-000000000012') where tabela in ('acompanhamento', 'visita', 'designacao') and n > 0) = 3,
  'coordenação vê a família de outra enfermeira em acompanhamento, visita e designação');
select ok((select count(*) from testes.linhas_057(testes.u57('dir'),
       'c5700000-0000-4000-8000-000000000002', 'e5700000-0000-4000-8000-000000000002',
       'e5700000-0000-4000-8000-000000000012') where tabela in ('acompanhamento', 'visita', 'designacao') and n > 0) = 3,
  'diretoria vê a família de outra enfermeira em acompanhamento, visita e designação');

select testes.autenticar_authenticated(testes.u57('coord'), 'aal2');
select lives_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$,
  'coordenação abre a ficha assistencial de qualquer família');
select lives_ok($$ select api.checklist_visita('e5700000-0000-4000-8000-000000000012') $$,
  'coordenação abre o checklist de qualquer visita');
select testes.encerrar();

select testes.autenticar_authenticated(testes.u57('dir'), 'aal2');
select lives_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$,
  'diretoria abre a ficha assistencial de qualquer família');
select lives_ok($$ select api.checklist_visita('e5700000-0000-4000-8000-000000000012') $$,
  'diretoria abre o checklist de qualquer visita');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 2. Dois papéis somam os acessos
-- -----------------------------------------------------------------------------

select ok((select count(*) from testes.linhas_057(testes.u57('enf_coord'),
       'c5700000-0000-4000-8000-000000000002', 'e5700000-0000-4000-8000-000000000002',
       'e5700000-0000-4000-8000-000000000012') where tabela in ('acompanhamento', 'visita', 'designacao') and n > 0) = 3,
  'enfermeira + coordenação, sem designação nenhuma: vê tudo pela coordenação');
select testes.autenticar_authenticated(testes.u57('enf_coord'), 'aal2');
select lives_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$,
  'enfermeira + coordenação abre a ficha assistencial de qualquer família');
select testes.encerrar();

select is(testes.ve_057(testes.u57('enf_com'), $$ select count(*) from familia where id = 'c5700000-0000-4000-8000-000000000002' $$),
  1::bigint, 'enfermeira + comercial lê a família pelo lado comercial');
select testes.autenticar_authenticated(testes.u57('enf_com'), 'aal2');
select throws_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$, '42501', null,
  'enfermeira + comercial: o assistencial continua só o designado');
select throws_ok($$ select api.checklist_visita('e5700000-0000-4000-8000-000000000012') $$, '42501', null,
  'enfermeira + comercial não abre checklist de visita de outra');
select ok(api.portal_familias()::text not like '%c5700000-0000-4000-8000-000000000002%',
  'enfermeira + comercial: o portal não mostra família não designada');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 3. Designação nova abre, cancelada fecha
-- -----------------------------------------------------------------------------

insert into designacao (id, acompanhamento_id, profissional_id, papel, status) values
  ('e5700000-0000-4000-8000-000000000021', 'e5700000-0000-4000-8000-000000000002',
   'd5700000-0000-4000-8000-000000000001', 'backup', 'oferecida');
select is(testes.ve_057(testes.u57('enf'), $$ select count(*) from acompanhamento where familia_id = 'c5700000-0000-4000-8000-000000000002' $$),
  0::bigint, 'designação só oferecida ainda não abre o acesso');

update designacao set status = 'aceita', respondida_em = now() where id = 'e5700000-0000-4000-8000-000000000021';
select is(testes.ve_057(testes.u57('enf'), $$ select count(*) from acompanhamento where familia_id = 'c5700000-0000-4000-8000-000000000002' $$),
  1::bigint, 'designação aceita abre o acompanhamento da família');
select testes.autenticar_authenticated(testes.u57('enf'), 'aal2');
select lives_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$,
  'designação aceita abre a ficha assistencial na hora');
select testes.encerrar();

update designacao set status = 'cancelada' where id = 'e5700000-0000-4000-8000-000000000021';
select is(testes.ve_057(testes.u57('enf'), $$ select count(*) from acompanhamento where familia_id = 'c5700000-0000-4000-8000-000000000002' $$),
  0::bigint, 'designação cancelada fecha o acompanhamento');
select testes.autenticar_authenticated(testes.u57('enf'), 'aal2');
select throws_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$, '42501', null,
  'designação cancelada fecha a ficha assistencial na hora');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 4. api.usuarios_para_vincular_profissional
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated(testes.u57('coord'), 'aal2');
select ok(exists (select 1 from api.usuarios_para_vincular_profissional() where usuario_id = testes.u57('enf_novo')),
  'lista: enfermeira sem cadastro entra');
select ok(exists (select 1 from api.usuarios_para_vincular_profissional() where usuario_id = testes.u57('enf_coord')),
  'lista: coordenação sem cadastro entra (quem coordena e faz visita)');
select ok(not exists (select 1 from api.usuarios_para_vincular_profissional() where usuario_id = testes.u57('com')),
  'lista: só comercial não entra');
select ok(not exists (select 1 from api.usuarios_para_vincular_profissional() where usuario_id = testes.u57('enf')),
  'lista: quem já tem cadastro não entra');
select ok(exists (select 1 from api.usuarios_para_vincular_profissional('d5700000-0000-4000-8000-000000000001') where usuario_id = testes.u57('enf')),
  'lista do cadastro P1: o login já ligado a ele entra');
select testes.encerrar();

select testes.autenticar_authenticated(testes.u57('coord'), 'aal1');
select throws_ok($$ select * from api.usuarios_para_vincular_profissional() $$, '42501', null, 'lista: coordenação em aal1 recusada');
select testes.encerrar();
select testes.autenticar_authenticated(testes.u57('com'), 'aal2');
select throws_ok($$ select * from api.usuarios_para_vincular_profissional() $$, '42501', null, 'lista: comercial recusado');
select testes.encerrar();
select testes.autenticar_authenticated(testes.u57('enf'), 'aal2');
select throws_ok($$ select * from api.usuarios_para_vincular_profissional() $$, '42501', null, 'lista: enfermeira recusada');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 5. api.salvar_profissional: regras do vínculo
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated(testes.u57('coord'), 'aal2');
select throws_like($$ select api.salvar_profissional(null, 'Profissional Teste 057', 'enfermeira_obstetrica', null, null, null,
         array['b5700000-0000-4000-8000-000000000001'::uuid], 'mei', 100, 0, true, testes.u57('com')) $$,
  'equipe:usuario_sem_papel_de_visita%', 'login sem papel de enfermeira nem coordenação é recusado');
select lives_ok($$ select api.salvar_profissional('d5700000-0000-4000-8000-000000000008', 'Profissional Teste Nova 057', 'enfermeira_obstetrica',
         null, null, null, array['b5700000-0000-4000-8000-000000000001'::uuid], 'mei', 100, 0, true, testes.u57('enf_novo')) $$,
  'coordenação liga um login de enfermeira a um cadastro novo');
select lives_ok($$ select api.salvar_profissional('d5700000-0000-4000-8000-000000000001', 'Enfermeira Teste Um 057', 'enfermeira_obstetrica',
         null, null, null, array['b5700000-0000-4000-8000-000000000001'::uuid], 'mei', 100, 0, true, testes.u57('enf')) $$,
  'coordenação altera o cadastro mantendo o mesmo login');
select throws_like($$ select api.salvar_profissional('d5700000-0000-4000-8000-000000000001', 'Enfermeira Teste Um 057', 'enfermeira_obstetrica',
         null, null, null, array['b5700000-0000-4000-8000-000000000001'::uuid], 'mei', 100, 0, true, testes.u57('enf_coord')) $$,
  'equipe:troca_de_login_so_diretoria%', 'coordenação não troca o login já ligado');
select throws_like($$ select api.salvar_profissional('d5700000-0000-4000-8000-000000000001', 'Enfermeira Teste Um 057', 'enfermeira_obstetrica',
         null, null, null, array['b5700000-0000-4000-8000-000000000001'::uuid], 'mei', 100, 0, true, null) $$,
  'equipe:troca_de_login_so_diretoria%', 'coordenação não tira o login já ligado');
select testes.encerrar();
select is((select usuario_id from profissional where id = 'd5700000-0000-4000-8000-000000000001'), testes.u57('enf'),
  'depois das recusas o login de P1 continua o mesmo');

select testes.autenticar_authenticated(testes.u57('dir'), 'aal2');
select lives_ok($$ select api.salvar_profissional('d5700000-0000-4000-8000-000000000001', 'Enfermeira Teste Um 057', 'enfermeira_obstetrica',
         null, null, null, array['b5700000-0000-4000-8000-000000000001'::uuid], 'mei', 100, 0, true, null) $$,
  'diretoria tira o login de P1');
select testes.encerrar();
select ok(exists (select 1 from log_auditoria l
                  where l.entidade = 'profissional' and l.entidade_id = 'd5700000-0000-4000-8000-000000000001'
                    and l.acao = 'update' and l.usuario_id = testes.u57('dir')
                    and l.valor_antes ->> 'usuario_id' = testes.u57('enf')::text
                    and l.valor_depois ? 'usuario_id' and l.valor_depois ->> 'usuario_id' is null),
  'o log grava quem tirou o login, com antes e depois');
select testes.autenticar_authenticated(testes.u57('enf'), 'aal2');
select throws_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000001') $$, '42501', null,
  'sem o login ligado, a enfermeira perde a própria família na hora');
select is((select count(*)::integer from acompanhamento), 0, 'sem o login ligado, a enfermeira não vê acompanhamento nenhum');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 6. api.definir_papeis
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated(testes.u57('coord'), 'aal2');
select throws_ok($$ select api.definir_papeis(testes.u57('enf_novo'), array['diretoria']::papel_usuario[]) $$, '42501', null,
  'coordenação não define papéis');
select testes.encerrar();
select testes.autenticar_authenticated(testes.u57('dir'), 'aal1');
select throws_ok($$ select api.definir_papeis(testes.u57('enf_novo'), array['enfermeira']::papel_usuario[]) $$, '42501', null,
  'diretoria em aal1 não define papéis');
select testes.encerrar();

select testes.autenticar_authenticated(testes.u57('dir'), 'aal2');
select lives_ok($$ select api.definir_papeis(testes.u57('enf2'), array['enfermeira', 'coordenacao', 'enfermeira']::papel_usuario[]) $$,
  'diretoria soma o papel coordenação à enfermeira 2');
select testes.encerrar();
select set_eq($$ select papel::text from usuario_papel where usuario_id = testes.u57('enf2') $$,
  array['enfermeira', 'coordenacao'], 'enfermeira 2 fica com os dois papéis, sem repetição');
select testes.autenticar_authenticated(testes.u57('enf2'), 'aal2');
select lives_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000001') $$,
  'com coordenação somada, a enfermeira 2 abre a ficha de família que não é dela');
select testes.encerrar();

select testes.autenticar_authenticated(testes.u57('dir'), 'aal2');
select lives_ok($$ select api.definir_papeis(testes.u57('enf2'), '{}'::papel_usuario[]) $$,
  'diretoria tira todos os papéis da enfermeira 2');
select throws_like($$ select api.definir_papeis(testes.u57('dir'), array['enfermeira']::papel_usuario[]) $$,
  'equipe:papel_proprio_diretoria%', 'ninguém tira de si o papel diretoria');
select testes.encerrar();
select is((select count(*)::integer from usuario_papel where usuario_id = testes.u57('enf2')), 0, 'enfermeira 2 sem papel nenhum');
select ok((select count(*) from log_auditoria l where l.entidade = 'usuario_papel' and l.usuario_id = testes.u57('dir')
             and l.entidade_id like testes.u57('enf2')::text || '%') >= 3,
  'cada inclusão e exclusão de papel fica no log');
select testes.autenticar_authenticated(testes.u57('enf2'), 'aal2');
select throws_ok($$ select api.ficha_assistencial('c5700000-0000-4000-8000-000000000002') $$, '42501', null,
  'sem o papel, nem a família designada abre');
select testes.encerrar();

select * from finish();
rollback;
