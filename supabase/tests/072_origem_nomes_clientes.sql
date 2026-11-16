-- 0072a e 0072b · R6, frente F2 (ações 38, 41 e 42 da Revisão 2; PRD v4.8, D-26 e D-27)
--   origem com obstetra, pediatra e "outro" com texto livre;
--   api.nomes_de_clientes (nome da paciente no lugar de "Família X");
--   proposta v2 do DOC 1 desligada;
--   api.indicacao_registrar com a origem pela especialidade e qualquer médico da base.
-- ESCRITO, NÃO RODADO nesta sessão (a etapa de pgTAP roda depois).
begin;
select plan(38);

insert into auth.users (id, email) values
  ('a7200000-0000-4000-8000-000000000001', 'comercial.p72@exemplo.invalid'),
  ('a7200000-0000-4000-8000-000000000002', 'marketing.p72@exemplo.invalid'),
  ('a7200000-0000-4000-8000-000000000003', 'enfermeira.p72@exemplo.invalid'),
  ('a7200000-0000-4000-8000-000000000004', 'financeiro.p72@exemplo.invalid'),
  ('a7200000-0000-4000-8000-000000000005', 'coordenacao.p72@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a7200000-0000-4000-8000-000000000001', 'Comercial Teste 072', 'comercial.p72@exemplo.invalid', true),
  ('a7200000-0000-4000-8000-000000000002', 'Marketing Teste 072', 'marketing.p72@exemplo.invalid', true),
  ('a7200000-0000-4000-8000-000000000003', 'Enfermeira Teste 072', 'enfermeira.p72@exemplo.invalid', true),
  ('a7200000-0000-4000-8000-000000000004', 'Financeiro Teste 072', 'financeiro.p72@exemplo.invalid', true),
  ('a7200000-0000-4000-8000-000000000005', 'Coordenação Teste 072', 'coordenacao.p72@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a7200000-0000-4000-8000-000000000001', 'comercial'),
  ('a7200000-0000-4000-8000-000000000002', 'marketing'),
  ('a7200000-0000-4000-8000-000000000003', 'enfermeira'),
  ('a7200000-0000-4000-8000-000000000004', 'financeiro'),
  ('a7200000-0000-4000-8000-000000000005', 'coordenacao');

-- -----------------------------------------------------------------------------
-- 1. Enum e coluna
-- -----------------------------------------------------------------------------
select ok('indicacao_obstetra' = any (enum_range(null::public.origem_lead)::text[]),
  'origem_lead tem indicacao_obstetra');
select ok('indicacao_pediatra' = any (enum_range(null::public.origem_lead)::text[]),
  'origem_lead tem indicacao_pediatra');
select ok('indicacao_medica' = any (enum_range(null::public.origem_lead)::text[]),
  'indicacao_medica continua no enum para o histórico');
select has_column('public', 'familia', 'origem_outro', 'familia tem origem_outro');
select col_type_is('public', 'familia', 'origem_outro', 'text', 'origem_outro é texto livre');
select ok(not has_column_privilege('authenticated', 'public.familia', 'origem_outro', 'select'),
  'origem_outro fica fora do grant de leitura, como a origem');
select ok(has_column_privilege('authenticated', 'public.familia', 'origem_outro', 'insert')
          and has_column_privilege('authenticated', 'public.familia', 'origem_outro', 'update'),
  'origem_outro entra no grant de inclusão e de alteração');
select ok(exists (select 1 from privado.auditoria_coluna_sensivel s
                   where s.entidade = 'familia' and s.coluna = 'origem_outro'),
  'origem_outro entra oculto no log de auditoria');

-- -----------------------------------------------------------------------------
-- 2. Texto livre só com origem = outro
-- -----------------------------------------------------------------------------
insert into familia (id, nome_exibicao, origem, origem_outro) values
  ('c7200000-0000-4000-8000-000000000001', 'Família Teste Um 072', 'outro', '  Palestra na maternidade  '),
  ('c7200000-0000-4000-8000-000000000002', 'Família Teste Dois 072', 'indicacao_obstetra', 'não deveria ficar'),
  ('c7200000-0000-4000-8000-000000000003', 'Família Teste Três 072', 'outro', '   '),
  ('c7200000-0000-4000-8000-000000000004', 'Família Teste Quatro 072', 'indicacao_pediatra', null);

select is((select origem_outro from familia where id = 'c7200000-0000-4000-8000-000000000001'),
  'Palestra na maternidade', 'origem outro: guarda o texto, sem espaço nas pontas');
select is((select origem_outro from familia where id = 'c7200000-0000-4000-8000-000000000002'),
  null, 'origem diferente de outro: o texto livre é descartado');
select is((select origem_outro from familia where id = 'c7200000-0000-4000-8000-000000000003'),
  null, 'texto em branco vira nulo');

update familia set origem = 'indicacao_pediatra' where id = 'c7200000-0000-4000-8000-000000000001';
select is((select origem_outro from familia where id = 'c7200000-0000-4000-8000-000000000001'),
  null, 'trocar a origem limpa o texto livre sozinho');
select throws_ok(
  $s$ update familia set origem = 'outro', origem_outro = repeat('a', 201)
       where id = 'c7200000-0000-4000-8000-000000000001' $s$,
  '23514', null, 'texto livre acima de 200 letras é recusado');
update familia set origem = 'outro', origem_outro = 'Feira de gestantes'
 where id = 'c7200000-0000-4000-8000-000000000001';

-- -----------------------------------------------------------------------------
-- 3. api.lead_origem devolve o texto livre, com a mesma regra de papel
-- -----------------------------------------------------------------------------
select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000001', 'aal1');
select results_eq(
  $s$ select origem::text, origem_outro
        from api.lead_origem(array['c7200000-0000-4000-8000-000000000001'::uuid]) $s$,
  $s$ values ('outro'::text, 'Feira de gestantes'::text) $s$,
  'api.lead_origem: o comercial lê a origem e o texto livre');
select testes.encerrar();

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select * from api.lead_origem() $s$, '42501', null,
  'marketing continua sem api.lead_origem');
select testes.encerrar();

-- -----------------------------------------------------------------------------
-- 4. api.nomes_de_clientes
-- -----------------------------------------------------------------------------
insert into pessoa (id, familia_id, papel, nome, contato_principal, criado_em) values
  ('d7200000-0000-4000-8000-000000000001', 'c7200000-0000-4000-8000-000000000001', 'parceiro', 'Parceiro Teste Um', true, now() - interval '3 days'),
  ('d7200000-0000-4000-8000-000000000002', 'c7200000-0000-4000-8000-000000000001', 'mae', '  Daniela Teste Um  ', false, now() - interval '2 days'),
  -- duas pessoas com papel de mãe: vale a de contato principal
  ('d7200000-0000-4000-8000-000000000003', 'c7200000-0000-4000-8000-000000000002', 'mae', 'Antiga Teste Dois', false, now() - interval '5 days'),
  ('d7200000-0000-4000-8000-000000000004', 'c7200000-0000-4000-8000-000000000002', 'mae', 'Bianca Teste Dois', true, now() - interval '1 day'),
  -- família só com o parceiro: sem linha, a tela usa nome_exibicao
  ('d7200000-0000-4000-8000-000000000005', 'c7200000-0000-4000-8000-000000000003', 'parceiro', 'Parceiro Teste Três', true, now());

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000001', 'aal1');
select results_eq(
  $s$ select familia_id, nome from api.nomes_de_clientes(array[
        'c7200000-0000-4000-8000-000000000001', 'c7200000-0000-4000-8000-000000000002',
        'c7200000-0000-4000-8000-000000000003', 'c7200000-0000-4000-8000-000000000004']::uuid[])
      order by nome $s$,
  $s$ values ('c7200000-0000-4000-8000-000000000002'::uuid, 'Bianca Teste Dois'::text),
             ('c7200000-0000-4000-8000-000000000001'::uuid, 'Daniela Teste Um'::text) $s$,
  'nomes_de_clientes: nome completo da paciente; família sem mãe fica sem linha');
select is((select count(*)::integer from api.nomes_de_clientes('{}'::uuid[])), 0,
  'lista vazia de famílias: nenhuma linha');
select testes.encerrar();

select is((select nome_exibicao from familia where id = 'c7200000-0000-4000-8000-000000000001'),
  'Família Teste Um 072', 'o nome a exibir não mexe em familia.nome_exibicao');

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(
  $s$ select * from api.nomes_de_clientes(array['c7200000-0000-4000-8000-000000000001']::uuid[]) $s$,
  '42501', null, 'marketing não recebe nome de paciente: 42501, a tela usa o nome de cadastro');
select testes.encerrar();

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000003', 'aal2');
select is((select count(*)::integer from api.nomes_de_clientes(
            array['c7200000-0000-4000-8000-000000000001']::uuid[])), 0,
  'enfermeira sem a família atribuída não recebe o nome');
select testes.encerrar();

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000004', 'aal2');
select is((select count(*)::integer from api.nomes_de_clientes(
            array['c7200000-0000-4000-8000-000000000001']::uuid[])), 0,
  'financeiro não recebe o nome de família sem contrato');
select testes.encerrar();

-- Casos positivos da enfermeira e do financeiro, e a regra do MFA (AAL2) dos
-- papéis que a política exige_mfa_do_perfil cobre. A família Dois ganha
-- contrato, acompanhamento e a enfermeira do teste designada.
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao)
  values ('c7210000-0000-4000-8000-000000000002', 'c7200000-0000-4000-8000-000000000002',
          (select id from pacote_versao order by id limit 1), 100, 'teste');
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, periodo, estado)
  values ('e7200000-0000-4000-8000-000000000002', 'c7210000-0000-4000-8000-000000000002',
          'c7200000-0000-4000-8000-000000000002', 6, 3.0, 'manha', 'ativo');
insert into profissional (id, usuario_id, nome, funcao, vinculo)
  values ('d7210000-0000-4000-8000-000000000001', 'a7200000-0000-4000-8000-000000000003',
          'Profissional Teste 072', 'enfermeira_obstetrica', 'mei');
insert into designacao (acompanhamento_id, profissional_id, papel, status)
  values ('e7200000-0000-4000-8000-000000000002', 'd7210000-0000-4000-8000-000000000001', 'titular', 'aceita');

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000005', 'aal1');
select throws_ok(
  $s$ select * from api.nomes_de_clientes(array['c7200000-0000-4000-8000-000000000001']::uuid[]) $s$,
  '42501', null, 'coordenação sem o MFA (aal1) não recebe nome de paciente: 42501');
select testes.encerrar();
select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000005', 'aal2');
select is((select nome from api.nomes_de_clientes(
            array['c7200000-0000-4000-8000-000000000001']::uuid[])), 'Daniela Teste Um',
  'coordenação com o MFA (aal2) recebe o nome');
select testes.encerrar();

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000003', 'aal2');
select is((select nome from api.nomes_de_clientes(
            array['c7200000-0000-4000-8000-000000000002']::uuid[])), 'Bianca Teste Dois',
  'enfermeira com a família atribuída recebe o nome');
select testes.encerrar();
select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000003', 'aal1');
select throws_ok(
  $s$ select * from api.nomes_de_clientes(array['c7200000-0000-4000-8000-000000000002']::uuid[]) $s$,
  '42501', null, 'enfermeira sem o MFA (aal1) não recebe o nome, mesmo com a família atribuída: 42501');
select testes.encerrar();

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000004', 'aal2');
select is((select nome from api.nomes_de_clientes(
            array['c7200000-0000-4000-8000-000000000002']::uuid[])), 'Bianca Teste Dois',
  'financeiro recebe o nome da família com contrato');
select testes.encerrar();
select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000004', 'aal1');
select throws_ok(
  $s$ select * from api.nomes_de_clientes(array['c7200000-0000-4000-8000-000000000002']::uuid[]) $s$,
  '42501', null, 'financeiro sem o MFA (aal1) não recebe o nome: 42501');
select testes.encerrar();

select testes.autenticar_anon();
select throws_ok(
  $s$ select * from api.nomes_de_clientes(array['c7200000-0000-4000-8000-000000000001']::uuid[]) $s$,
  '42501', null, 'anônimo não executa api.nomes_de_clientes');
select testes.encerrar();

-- -----------------------------------------------------------------------------
-- 5. api.indicacao_registrar: qualquer médico da base, origem pela especialidade
--    Estado das famílias aqui: Um = outro (com texto), Dois = indicacao_obstetra,
--    Três = outro, Quatro = indicacao_pediatra.
-- -----------------------------------------------------------------------------
create temporary table t_m72 (chave text primary key, id uuid);
grant all on t_m72 to authenticated;

-- médicos gravados como "assistente" (o padrão antigo do formulário): sem
-- linha de relacionamento em privado.parceiro_medico
select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000001', 'aal2');
insert into t_m72 select 'obs', (api.medico_salvar(null, 'Dra. Obstetra Teste 072', 'obstetra', 'assistente') ->> 'medico_id')::uuid;
insert into t_m72 select 'out', (api.medico_salvar(null, 'Dr. Clínico Teste 072', 'outro', 'assistente') ->> 'medico_id')::uuid;
select testes.encerrar();
insert into medico (id, familia_id, especialidade, nome, origem_cadastro)
  values ('e7210000-0000-4000-8000-0000000000f1', 'c7200000-0000-4000-8000-000000000001', 'obstetra', 'Dra. da Família Teste 072', 'coordenacao');

select testes.autenticar_authenticated('a7200000-0000-4000-8000-000000000001', 'aal1');
select is(api.indicacao_registrar('c7200000-0000-4000-8000-000000000003', (select id from t_m72 where chave = 'obs')) ->> 'origem',
  'indicacao_obstetra', 'médico obstetra sem linha de relacionamento indica: a função devolve indicacao_obstetra');
select lives_ok($s$ select api.indicacao_registrar('c7200000-0000-4000-8000-000000000004', (select id from t_m72 where chave = 'out')) $s$,
  'médico de outra especialidade também indica');
select is(api.indicacao_registrar('c7200000-0000-4000-8000-000000000001', (select id from t_m72 where chave = 'out')) ->> 'origem',
  'indicacao_medica', 'outra especialidade, família sem origem médica: indicacao_medica');
select throws_like(
  $s$ select api.indicacao_registrar('c7200000-0000-4000-8000-000000000002', 'e7210000-0000-4000-8000-0000000000f1') $s$,
  'relacao:parceiro_inexistente%', 'o médico de uma família continua sem poder indicar');
select ok((select api.parceiros_listar() -> 'medicos') @> (
            select jsonb_agg(jsonb_build_object('medico_id', id)) from t_m72 where chave in ('obs', 'out')),
  'api.parceiros_listar devolve os médicos da base em "medicos"');
select testes.encerrar();

select is((select origem::text from familia where id = 'c7200000-0000-4000-8000-000000000003'),
  'indicacao_obstetra', 'a família indicada pelo obstetra fica com origem indicacao_obstetra');
select is((select origem::text from familia where id = 'c7200000-0000-4000-8000-000000000004'),
  'indicacao_pediatra', 'outra especialidade não apaga a origem indicacao_pediatra já escolhida');
select is((select estado::text from privado.parceiro_medico where medico_id = (select id from t_m72 where chave = 'obs')),
  'prospeccao', 'a linha de relacionamento do médico nasce sob demanda');

-- -----------------------------------------------------------------------------
-- 6. Proposta v2 do DOC 1: carregada, desligada e sem aprovação
-- -----------------------------------------------------------------------------
select is((select count(*)::integer from public.instrumento
            where codigo = 'DOC1_ENTREVISTA' and versao = 'v2-2026-11'
              and not vigente and aprovado_em is null and aprovado_por is null),
  1, 'DOC 1 v2 entra como proposta: não vigente e sem aprovação');
select ok((select definicao #> '{blocos,0,campos,0,opcoes}' @>
                  '[{"valor":"indicacao_obstetra"},{"valor":"indicacao_pediatra"},{"valor":"outro"}]'::jsonb
             from public.instrumento where codigo = 'DOC1_ENTREVISTA' and versao = 'v2-2026-11'),
  'a proposta separa obstetra de pediatra e traz "outro"');

select * from finish();
rollback;
