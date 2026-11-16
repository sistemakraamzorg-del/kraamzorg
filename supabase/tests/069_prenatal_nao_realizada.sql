-- 0069: O-07 (consulta pré-natal que não aconteceu), perguntas do Forms e aviso
-- dos parceiros aprovado.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('a6900000-0000-4000-8000-000000000001', 'coordenacao.p69@exemplo.invalid'),
  ('a6900000-0000-4000-8000-000000000002', 'comercial.p69@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a6900000-0000-4000-8000-000000000001', 'Coordenação Teste 069', 'coordenacao.p69@exemplo.invalid', true),
  ('a6900000-0000-4000-8000-000000000002', 'Comercial Teste 069', 'comercial.p69@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a6900000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a6900000-0000-4000-8000-000000000002', 'comercial');

insert into familia (id, nome_exibicao, dpp)
  values ('c6900000-0000-4000-8000-000000000001', 'Família Teste 069', current_date + 60);
insert into consulta_prenatal (id, familia_id, instrumento_versao, status, agendada_para, ficha)
  values ('e6900000-0000-4000-8000-000000000001', 'c6900000-0000-4000-8000-000000000001', 'v1', 'agendada',
          now() + interval '2 days', '{"A":{"como_chegou":"instagram"}}');

-- comercial não marca
select testes.autenticar_authenticated('a6900000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select api.prenatal_marcar_nao_realizada('e6900000-0000-4000-8000-000000000001') $s$,
  '42501', null, 'comercial não marca consulta como não realizada');

-- coordenação: horário ainda não passou
select testes.autenticar_authenticated('a6900000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select api.prenatal_marcar_nao_realizada('e6900000-0000-4000-8000-000000000001') $s$,
  'P0001', null, 'consulta futura não vira não realizada');

reset role;
update consulta_prenatal set agendada_para = now() - interval '1 day'
 where id = 'e6900000-0000-4000-8000-000000000001';

select testes.autenticar_authenticated('a6900000-0000-4000-8000-000000000001', 'aal2');
select is((api.prenatal_marcar_nao_realizada('e6900000-0000-4000-8000-000000000001') ->> 'ok')::boolean, true,
  'coordenação marca a consulta vencida como não realizada');
reset role;

select is((select status::text from consulta_prenatal where id = 'e6900000-0000-4000-8000-000000000001'),
  'nao_realizada', 'a consulta antiga fica não realizada');
select is((select count(*)::integer from consulta_prenatal
            where familia_id = 'c6900000-0000-4000-8000-000000000001' and status = 'pendente'),
  1, 'nasce uma consulta pendente para remarcar');
select is((select ficha -> 'A' ->> 'como_chegou' from consulta_prenatal
            where familia_id = 'c6900000-0000-4000-8000-000000000001' and status = 'pendente'),
  'instagram', 'a nova consulta guarda o que já foi respondido');
select is((select count(*)::integer from tarefa
            where familia_id = 'c6900000-0000-4000-8000-000000000001' and tipo = 'agendar_prenatal' and status = 'aberta'),
  1, 'abre a tarefa de remarcar');

select testes.autenticar_authenticated('a6900000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select api.prenatal_marcar_nao_realizada('e6900000-0000-4000-8000-000000000001') $s$,
  'P0001', null, 'a mesma consulta não é marcada duas vezes');
reset role;

select ok((select valor @> '[{"id":"nota_enfermeira"},{"id":"nps","obrigatoria":true}]'::jsonb
             from parametro where chave = 'pesquisa_perguntas'),
  'pesquisa tem a nota da enfermeira do Forms e mantém o NPS obrigatório');

select * from finish();
rollback;
