-- 0090 (R6d): card de apresentação da enfermeira. A coluna de apresentação, a
-- gravação com limite em parametro e log sem texto, quem lê, titular aceita,
-- freio, foto só com autorização, o envio e a remoção da foto e os textos em
-- rascunho.
begin;
select plan(54);

insert into auth.users (id, email) values
  ('a9000000-0000-4000-8000-000000000001', 'comercial.p90@exemplo.invalid'),
  ('a9000000-0000-4000-8000-000000000002', 'coordenacao.p90@exemplo.invalid'),
  ('a9000000-0000-4000-8000-000000000003', 'diretoria.p90@exemplo.invalid'),
  ('a9000000-0000-4000-8000-000000000004', 'enfermeira.p90@exemplo.invalid'),
  ('a9000000-0000-4000-8000-000000000005', 'financeiro.p90@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a9000000-0000-4000-8000-000000000001', 'Comercial Teste 090',   'comercial.p90@exemplo.invalid', true),
  ('a9000000-0000-4000-8000-000000000002', 'Coordenação Teste 090', 'coordenacao.p90@exemplo.invalid', true),
  ('a9000000-0000-4000-8000-000000000003', 'Diretoria Teste 090',   'diretoria.p90@exemplo.invalid', true),
  ('a9000000-0000-4000-8000-000000000004', 'Enfermeira Teste 090',  'enfermeira.p90@exemplo.invalid', true),
  ('a9000000-0000-4000-8000-000000000005', 'Financeiro Teste 090',  'financeiro.p90@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a9000000-0000-4000-8000-000000000001', 'comercial'),
  ('a9000000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a9000000-0000-4000-8000-000000000003', 'diretoria'),
  ('a9000000-0000-4000-8000-000000000004', 'enfermeira'),
  ('a9000000-0000-4000-8000-000000000005', 'financeiro');

-- F1: titular aceita (P1, com foto autorizada). F2: só oferecida. F3: freio.
-- F4: titular aceita (P2, foto sem autorização).
insert into familia (id, nome_exibicao, dpp, data_nascimento, estado_sensivel) values
  ('c9000000-0000-4000-8000-000000000001', 'Família Teste Um 090',     current_date - 5, current_date - 2, 'normal'),
  ('c9000000-0000-4000-8000-000000000002', 'Família Teste Dois 090',   current_date - 5, current_date - 2, 'normal'),
  ('c9000000-0000-4000-8000-000000000003', 'Família Teste Três 090',   current_date - 5, current_date - 2, 'bloqueio_total'),
  ('c9000000-0000-4000-8000-000000000004', 'Família Teste Quatro 090', current_date - 5, current_date - 2, 'atencao');
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao)
  select ('c9000000-0000-4000-8000-00000000004' || n)::uuid, ('c9000000-0000-4000-8000-00000000000' || n)::uuid,
         (select id from pacote_versao order by id limit 1), 100, 'teste'
  from generate_series(1, 4) n;
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita)
  select ('d9000000-0000-4000-8000-00000000001' || n)::uuid, ('c9000000-0000-4000-8000-00000000004' || n)::uuid,
         ('c9000000-0000-4000-8000-00000000000' || n)::uuid, 6, 6
  from generate_series(1, 4) n;
insert into profissional (id, nome, funcao, apresentacao) values
  ('d9000000-0000-4000-8000-000000000001', 'Enfermeira Teste P90', 'enfermeira_obstetrica', null),
  ('d9000000-0000-4000-8000-000000000002', 'Enfermeira Teste Dois P90', 'enfermeira_neonatal', 'Texto do cadastro.');
insert into designacao (acompanhamento_id, profissional_id, papel, status) values
  ('d9000000-0000-4000-8000-000000000011', 'd9000000-0000-4000-8000-000000000001', 'titular', 'aceita'),
  ('d9000000-0000-4000-8000-000000000012', 'd9000000-0000-4000-8000-000000000001', 'titular', 'oferecida'),
  ('d9000000-0000-4000-8000-000000000013', 'd9000000-0000-4000-8000-000000000001', 'titular', 'aceita'),
  ('d9000000-0000-4000-8000-000000000014', 'd9000000-0000-4000-8000-000000000002', 'titular', 'aceita');
insert into privado.profissional_portal (profissional_id, autoriza_nome, autoriza_foto, foto_path) values
  ('d9000000-0000-4000-8000-000000000001', true, true,  'profissionais/d9000000-0000-4000-8000-000000000001/foto.jpg'),
  ('d9000000-0000-4000-8000-000000000002', true, false, 'profissionais/d9000000-0000-4000-8000-000000000002/foto.png');

-- =============================================================================
-- Estrutura e o que o banco expõe
-- =============================================================================
select has_column('public', 'profissional', 'apresentacao', 'profissional tem a coluna apresentacao');
select col_is_null('public', 'profissional', 'apresentacao', 'a apresentação é opcional (nullable)');
select throws_ok(
  $$ update profissional set apresentacao = repeat('x', 4001) where id = 'd9000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'a coluna tem só um teto técnico largo; o limite de negócio é o parâmetro');
select is(
  (select valor from parametro where chave = 'card_enfermeira'),
  '{"apresentacao_max": 500, "foto_max_bytes": 3145728}'::jsonb,
  'os limites do card moram em parametro.card_enfermeira');
select throws_ok(
  $$ update profissional set apresentacao = '' where id = 'd9000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'texto vazio não é gravado: vazio é nulo');
select ok(
  has_column_privilege('authenticated', 'public.profissional', 'apresentacao', 'update')
  and has_column_privilege('authenticated', 'public.profissional', 'apresentacao', 'select'),
  'authenticated tem o grant da coluna, como as outras colunas do cadastro (a RLS filtra)');
select is(
  (select count(*)::integer from privado.auditoria_coluna_sensivel
    where entidade = 'profissional' and coluna = 'apresentacao'), 1,
  'a apresentação entra no log de auditoria sem o texto');
select ok(
  not has_function_privilege('anon', 'api.card_enfermeira(uuid)', 'execute')
  and not has_function_privilege('anon', 'api.salvar_apresentacao_profissional(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'api.apresentacao_profissional(uuid)', 'execute')
  and not has_function_privilege('anon', 'api.trocar_foto_profissional(uuid, text)', 'execute'),
  'anon não executa as funções do card');
select ok(
  has_function_privilege('authenticated', 'api.card_enfermeira(uuid)', 'execute')
  and has_function_privilege('authenticated', 'api.salvar_apresentacao_profissional(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'api.apresentacao_profissional(uuid)', 'execute')
  and has_function_privilege('authenticated', 'api.trocar_foto_profissional(uuid, text)', 'execute'),
  'authenticated executa as quatro funções de api');
select results_eq(
  $$ select chave, status::text from mensagem_modelo
      where chave in ('card_enfermeira_titulo', 'card_enfermeira_apresentacao_padrao') order by chave $$,
  $$ values ('card_enfermeira_apresentacao_padrao'::text, 'rascunho'::text), ('card_enfermeira_titulo', 'rascunho') $$,
  'título e texto padrão do card nascem em mensagem_modelo, em rascunho');

-- =============================================================================
-- Quem lê e grava
-- =============================================================================
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($$ select api.card_enfermeira('c9000000-0000-4000-8000-000000000001') $$, '42501', null,
  'o comercial não gera o card');
select throws_ok($$ select api.salvar_apresentacao_profissional('d9000000-0000-4000-8000-000000000001', 'Oi') $$,
  '42501', null, 'o comercial não grava a apresentação');
reset role;
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000005', 'aal2');
select throws_ok($$ select api.card_enfermeira('c9000000-0000-4000-8000-000000000001') $$, '42501', null,
  'o financeiro não gera o card');
reset role;
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($$ select api.card_enfermeira('c9000000-0000-4000-8000-000000000001') $$, '42501', null,
  'a enfermeira não gera o card');
select throws_ok($$ select api.apresentacao_profissional('d9000000-0000-4000-8000-000000000001') $$, '42501', null,
  'a enfermeira não lê a apresentação pela função da coordenação');
select throws_ok(
  $$ select api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000001',
       'profissionais/d9000000-0000-4000-8000-000000000001/foto-0b0e0000-0000-4000-8000-000000000001.jpg') $$,
  '42501', null, 'a enfermeira não envia foto');
reset role;
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000002', 'aal1');
select throws_ok($$ select api.card_enfermeira('c9000000-0000-4000-8000-000000000001') $$, '42501', null,
  'a coordenação sem MFA (aal1) é recusada');
select throws_ok(
  $$ select api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000001',
       'profissionais/d9000000-0000-4000-8000-000000000001/foto-0b0e0000-0000-4000-8000-000000000001.jpg') $$,
  '42501', null, 'sem MFA (aal1), a coordenação não envia foto');
reset role;
select testes.autenticar_anon();
select throws_ok($$ select api.card_enfermeira('c9000000-0000-4000-8000-000000000001') $$, '42501', null,
  'sem login nada abre');
reset role;

-- =============================================================================
-- O card
-- =============================================================================
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000002', 'aal2');
select is(
  api.card_enfermeira('c9000000-0000-4000-8000-000000000001') -> 'titular' ->> 'nome',
  'Enfermeira Teste P90', 'com a titular aceita, o card traz o nome dela');
select is(
  api.card_enfermeira('c9000000-0000-4000-8000-000000000001') -> 'titular' ->> 'funcao',
  'enfermeira_obstetrica', 'e a função (formação)');
select is(
  api.card_enfermeira('c9000000-0000-4000-8000-000000000001') -> 'titular' ->> 'foto_path',
  'profissionais/d9000000-0000-4000-8000-000000000001/foto.jpg', 'foto autorizada vem no card');
select ok(
  (api.card_enfermeira('c9000000-0000-4000-8000-000000000001') -> 'titular' -> 'apresentacao') = 'null'::jsonb,
  'sem apresentação no cadastro, vem nula (a tela usa o texto padrão)');
select ok(
  (api.card_enfermeira('c9000000-0000-4000-8000-000000000002') -> 'titular') = 'null'::jsonb,
  'só oferecida, sem titular aceita: não há card');
select ok(
  (api.card_enfermeira('c9000000-0000-4000-8000-000000000003') -> 'titular') = 'null'::jsonb,
  'com o freio puxado, não há card');
select ok(
  (api.card_enfermeira('c9000000-0000-4000-8000-000000000004') -> 'titular' -> 'foto_path') = 'null'::jsonb,
  'foto sem autorização não vem: o card fica sem foto');
select is(
  api.card_enfermeira('c9000000-0000-4000-8000-000000000004') -> 'titular' ->> 'apresentacao',
  'Texto do cadastro.', 'em atenção, o card sai com a apresentação do cadastro');
select ok(
  not (api.card_enfermeira('c9000000-0000-4000-8000-000000000001')::text ~ 'Família Teste'),
  'o card nunca leva o nome da família');
select throws_ok($$ select api.card_enfermeira('c9000000-0000-4000-8000-0000000000ff') $$, 'P0001', null,
  'família inexistente é recusada');

-- =============================================================================
-- A apresentação
-- =============================================================================
select throws_ok(
  $$ select api.salvar_apresentacao_profissional('d9000000-0000-4000-8000-000000000001', repeat('x', 501)) $$,
  'P0001', 'equipe:apresentacao_longa ', 'acima do parâmetro (500) é recusada com frase própria');
select is(
  (api.apresentacao_profissional('d9000000-0000-4000-8000-000000000001') ->> 'apresentacao_max')::integer, 500,
  'a tela recebe o limite pela função (a coordenação não lê parametro)');
select lives_ok(
  $$ select api.salvar_apresentacao_profissional('d9000000-0000-4000-8000-000000000001', '  Cuida com calma.  ') $$,
  'a coordenação grava a apresentação');
select is(api.apresentacao_profissional('d9000000-0000-4000-8000-000000000001') ->> 'apresentacao', 'Cuida com calma.',
  'gravada sem espaço nas pontas e lida de volta');
reset role;
update parametro set valor = '{"apresentacao_max": 10, "foto_max_bytes": 1000}' where chave = 'card_enfermeira';
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(
  $$ select api.salvar_apresentacao_profissional('d9000000-0000-4000-8000-000000000001', repeat('x', 11)) $$,
  'P0001', 'equipe:apresentacao_longa ', 'o limite segue o parâmetro: com 10, onze caracteres são recusados');
select is(
  (api.apresentacao_profissional('d9000000-0000-4000-8000-000000000001') ->> 'foto_max_bytes')::integer, 1000,
  'o tamanho da foto também vem do parâmetro');
reset role;
delete from parametro where chave = 'card_enfermeira';
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(
  $$ select api.salvar_apresentacao_profissional('d9000000-0000-4000-8000-000000000001', repeat('x', 501)) $$,
  'P0001', 'equipe:apresentacao_longa ', 'sem o parâmetro, vale o padrão seguro de 500');
select lives_ok(
  $$ select api.salvar_apresentacao_profissional('d9000000-0000-4000-8000-000000000001', repeat('x', 500)) $$,
  'e 500 cabem');
reset role;
select is(
  (select l.valor_depois from log_auditoria l
    where l.acao = 'apresentacao_alterada' and l.entidade_id = 'd9000000-0000-4000-8000-000000000001'
    order by l.criado_em limit 1),
  '{"preenchida": true}'::jsonb, 'o log da ação diz só que ficou preenchida, sem o texto');
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000003', 'aal2');
select lives_ok(
  $$ select api.salvar_apresentacao_profissional('d9000000-0000-4000-8000-000000000001', '   ') $$,
  'a diretoria limpa a apresentação com texto em branco');
reset role;
select ok((select apresentacao is null from profissional where id = 'd9000000-0000-4000-8000-000000000001'),
  'em branco vira nulo e o card volta ao texto padrão');

-- =============================================================================
-- A foto da profissional
-- =============================================================================
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000002', 'aal2');
select is(
  api.apresentacao_profissional('d9000000-0000-4000-8000-000000000001') ->> 'foto_path',
  'profissionais/d9000000-0000-4000-8000-000000000001/foto.jpg', 'o cadastro mostra a foto atual');
select is(
  (api.apresentacao_profissional('d9000000-0000-4000-8000-000000000002') ->> 'autoriza_foto')::boolean, false,
  'e se a enfermeira autorizou a foto');
select throws_ok(
  $$ select api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000001',
       'profissionais/d9000000-0000-4000-8000-000000000001/maria-silva.jpg') $$,
  'P0001', 'equipe:caminho_invalido ', 'caminho com nome de pessoa é recusado');
select throws_ok(
  $$ select api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000001',
       'profissionais/d9000000-0000-4000-8000-000000000002/foto-0b0e0000-0000-4000-8000-000000000001.jpg') $$,
  'P0001', 'equipe:caminho_invalido ', 'caminho com o id de outra profissional é recusado');
select throws_ok(
  $$ select api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000001',
       'profissionais/d9000000-0000-4000-8000-000000000001/foto-0b0e0000-0000-4000-8000-000000000001.pdf') $$,
  'P0001', 'equipe:caminho_invalido ', 'só JPG ou PNG');
select throws_ok(
  $$ select api.trocar_foto_profissional('d9000000-0000-4000-8000-0000000000ff', null) $$,
  'P0001', 'equipe:profissional_inexistente ', 'profissional inexistente é recusada');
select is(
  api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000001',
    'profissionais/d9000000-0000-4000-8000-000000000001/foto-0b0e0000-0000-4000-8000-000000000001.png') ->> 'caminho_anterior',
  'profissionais/d9000000-0000-4000-8000-000000000001/foto.jpg',
  'a coordenação troca a foto e recebe o caminho anterior para apagar o arquivo');
select is(
  api.card_enfermeira('c9000000-0000-4000-8000-000000000001') -> 'titular' ->> 'foto_path',
  'profissionais/d9000000-0000-4000-8000-000000000001/foto-0b0e0000-0000-4000-8000-000000000001.png',
  'o card já usa a foto nova');
reset role;
select ok(
  (select autoriza_foto and autoriza_nome from privado.profissional_portal
    where profissional_id = 'd9000000-0000-4000-8000-000000000001'),
  'trocar a foto não mexe na autorização');
select is(
  (select l.valor_depois from log_auditoria l
    where l.acao = 'foto_profissional_enviada' and l.entidade_id = 'd9000000-0000-4000-8000-000000000001'),
  '{"substituiu": true}'::jsonb, 'o log diz só que a foto foi trocada, sem caminho');
insert into profissional (id, nome, funcao) values
  ('d9000000-0000-4000-8000-000000000003', 'Enfermeira Teste Três P90', 'enfermeira_obstetrica');
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000003', 'aal2');
select ok(
  (api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000003',
    'profissionais/d9000000-0000-4000-8000-000000000003/foto-0b0e0000-0000-4000-8000-000000000003.jpg') -> 'caminho_anterior') = 'null'::jsonb,
  'a diretoria envia a primeira foto de quem ainda não tinha registro');
reset role;
select ok(
  (select not autoriza_foto and not autoriza_nome from privado.profissional_portal
    where profissional_id = 'd9000000-0000-4000-8000-000000000003'),
  'a foto nova nasce sem autorização: a família só vê depois que a enfermeira autorizar');
select testes.autenticar_authenticated('a9000000-0000-4000-8000-000000000002', 'aal2');
select is(
  api.trocar_foto_profissional('d9000000-0000-4000-8000-000000000001', null) ->> 'caminho_anterior',
  'profissionais/d9000000-0000-4000-8000-000000000001/foto-0b0e0000-0000-4000-8000-000000000001.png',
  'remover a foto devolve o caminho para apagar o arquivo');
select ok(
  (api.card_enfermeira('c9000000-0000-4000-8000-000000000001') -> 'titular' -> 'foto_path') = 'null'::jsonb,
  'sem foto, o card volta ao logo');
reset role;

select * from finish();
rollback;
