-- 0064: base única de médicos (busca, CRM, classificação), elo com a família sem duplicar, aviso de parceiros (N-08).
begin;
select plan(40);

insert into auth.users (id, email) values
  ('a6400000-0000-4000-8000-000000000001', 'coord.064@exemplo.invalid'),
  ('a6400000-0000-4000-8000-000000000002', 'com.064@exemplo.invalid'),
  ('a6400000-0000-4000-8000-000000000003', 'fin.064@exemplo.invalid'),
  ('a6400000-0000-4000-8000-000000000004', 'enf.064@exemplo.invalid');
insert into perfil (id, nome, email) select id, 'Perfil Teste 064 ' || right(id::text, 1), email from auth.users where email like '%.064@exemplo.invalid';
insert into usuario_papel (usuario_id, papel) values
  ('a6400000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a6400000-0000-4000-8000-000000000002', 'comercial'),
  ('a6400000-0000-4000-8000-000000000003', 'financeiro'),
  ('a6400000-0000-4000-8000-000000000004', 'enfermeira');
insert into familia (id, nome_exibicao, dpp) values
  ('c6400000-0000-4000-8000-000000000001', 'Família Teste 064 A', current_date + 60),
  ('c6400000-0000-4000-8000-000000000002', 'Família Teste 064 B', current_date + 90);
create temporary table t_m (chave text primary key, id uuid);
grant all on t_m to authenticated;

-- estrutura
select has_column('medico', 'crm', 'medico tem CRM');
select has_column('medico', 'crm_uf', 'medico tem UF do CRM');
select has_column('medico', 'classificacao', 'medico tem classificação');
select has_column('medico', 'base_id', 'o contato da família tem o elo com a base');
select ok((select valor ? 'SP' and valor -> 'SP' ->> 'url' like 'https://guiamedico.cremesp.org.br%' from parametro where chave = 'medicos_conferencia'),
  'o link do Guia Médico do CREMESP mora em parametro');
select ok((select texto not ilike '%brinde%' and texto ilike '%contrapartida financeira%' from mensagem_modelo where chave = 'parceiros_aviso_vedacao'),
  'N-08: o aviso de parceiros não cita brinde e mantém a vedação financeira');
select ok(not has_table_privilege('authenticated', 'medico', 'UPDATE')
          and not has_column_privilege('authenticated', 'medico', 'base_id', 'UPDATE')
          and not has_column_privilege('authenticated', 'medico', 'classificacao', 'INSERT'),
  'classificação e elo só pelas funções api');

-- quem pode: AAL2 e papel
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.medicos_buscar('ana') $s$, '42501', null, 'coordenação em AAL1 não busca');
select testes.encerrar();
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($s$ select api.medicos_buscar('ana') $s$, '42501', null, 'financeiro não usa a base de médicos');
select throws_ok($s$ select api.medico_salvar(null, 'Médica Teste', 'obstetra', 'assistente') $s$, '42501', null, 'financeiro não cadastra médico');
select testes.encerrar();
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.familia_medicos('c6400000-0000-4000-8000-000000000001') $s$, '42501', null, 'enfermeira não lê pela base');
select testes.encerrar();

-- cadastro na base (coordenação, AAL2)
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000001', 'aal2');
insert into t_m select 'ana', (api.medico_salvar(null, 'Dra. Ána Teste Sobrenome', 'obstetra', 'assistente', '123456', 'sp', '(11) 90000-6401', 'ana.064@exemplo.invalid', 'Hospital Teste 064') ->> 'medico_id')::uuid;
insert into t_m select 'bia', (api.medico_salvar(null, 'Bia Teste Pediatra', 'pediatra', 'parceiro') ->> 'medico_id')::uuid;
select is((select crm_uf || ':' || crm || ':' || classificacao::text from medico where id = (select id from t_m where chave = 'ana')), 'SP:123456:assistente',
  'CRM com UF e classificação gravados (UF em maiúscula)');
select is((select familia_id from medico where id = (select id from t_m where chave = 'ana')), null, 'o médico da base não tem família');
select throws_like($s$ select api.medico_salvar(null, 'ana teste sobrenome', 'obstetra', 'assistente') $s$, 'relacao:medico_ja_cadastrado%',
  'o mesmo nome (sem acento, sem Dra.) na mesma especialidade é recusado: sem duplicar');
select throws_like($s$ select api.medico_salvar(null, 'Outro Teste', 'obstetra', 'assistente', '123456', 'SP') $s$, 'relacao:crm_em_uso%',
  'o mesmo CRM na mesma UF é recusado');
select throws_like($s$ select api.medico_salvar(null, 'Outro Teste', 'obstetra', 'assistente', '1234') $s$, 'relacao:crm_sem_uf%',
  'CRM sem UF é recusado');
select throws_like($s$ select api.medico_salvar(null, 'Outro Teste', 'obstetra', 'assistente', '12A4', 'XX') $s$, 'relacao:crm%',
  'CRM ou UF fora do padrão é recusado');
select throws_like($s$ select api.medico_salvar(null, 'Outro Teste', 'obstetra', 'amigo') $s$, 'relacao:classificacao_invalida%',
  'classificação fora da lista é recusada');
select lives_ok($s$ select api.medico_salvar(null, 'Outro Teste', 'outro', 'assistente', '123456', 'RJ') $s$,
  'o mesmo número de CRM em outra UF é outro médico');

-- busca por nome e sobrenome, sem acento, e por CRM
select is((select jsonb_array_length(api.medicos_buscar('ana sobrenome') -> 'itens')), 1, 'nome e sobrenome, fora de ordem e sem acento, acham o médico');
select is((select jsonb_array_length(api.medicos_buscar('12345') -> 'itens')), 2, 'só número procura pelo CRM');
select is((select jsonb_array_length(api.medicos_buscar(null, 'parceiro') -> 'itens')), 1, 'filtro por classificação');
select ok((select api.medicos_buscar('ana') ? 'conferencia'), 'a busca devolve os links de conferência do CRM');

-- parceiro ganha o relacionamento do P50; assistente encerra
select testes.encerrar();
select is((select estado::text from privado.parceiro_medico where medico_id = (select id from t_m where chave = 'bia')), 'prospeccao',
  'classificar como parceiro cria o relacionamento');
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000001', 'aal2');
select lives_ok($s$ select api.medico_salvar((select id from t_m where chave = 'bia'), 'Bia Teste Pediatra', 'pediatra', 'assistente') $s$,
  'reclassificar como assistente');
select testes.encerrar();
select is((select estado::text from privado.parceiro_medico where medico_id = (select id from t_m where chave = 'bia')), 'encerrado',
  'passar a assistente encerra o relacionamento sem apagar');

-- elo com a família, sem duplicar a base
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000001', 'aal2');
select is((api.medico_ligar_familia('c6400000-0000-4000-8000-000000000001', (select id from t_m where chave = 'ana'), null, 'prenatal') ->> 'especialidade'),
  'obstetra', 'ligar usa a especialidade da base');
select is((select count(*)::integer from medico where familia_id is null), 3, 'ligar não copia a base');
select is((select base_id from medico where familia_id = 'c6400000-0000-4000-8000-000000000001' and especialidade = 'obstetra'),
  (select id from t_m where chave = 'ana'), 'o contato da família aponta para a base');
select is((select api.familia_medicos('c6400000-0000-4000-8000-000000000001') -> 0 -> 'base' ->> 'crm'), '123456', 'a família lê o CRM pela base');
select testes.encerrar();

-- contato já existente (telefone dado pela família) continua, e a base só completa
insert into medico (familia_id, especialidade, nome, telefone_e164, origem_cadastro)
values ('c6400000-0000-4000-8000-000000000002', 'obstetra', 'Nome Digitado', '+5511900006499', 'ultimo_dia');
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000002', 'aal2');
select lives_ok($s$ select api.medico_ligar_familia('c6400000-0000-4000-8000-000000000002', (select id from t_m where chave = 'ana')) $s$,
  'comercial liga o médico da base na ficha');
select testes.encerrar();
select is((select telefone_e164 || '|' || email from medico where familia_id = 'c6400000-0000-4000-8000-000000000002' and especialidade = 'obstetra'),
  '+5511900006499|ana.064@exemplo.invalid', 'o telefone da família fica; o e-mail vem da base');
select is((select count(*)::integer from medico where familia_id = 'c6400000-0000-4000-8000-000000000002'), 1, 'o contato foi atualizado, não duplicado');

-- elo automático pelo nome digitado (entrevista offline, último dia)
insert into medico (familia_id, especialidade, nome, origem_cadastro)
values ('c6400000-0000-4000-8000-000000000001', 'pediatra', 'bia teste PEDIATRA', 'prenatal');
select is((select base_id from medico where familia_id = 'c6400000-0000-4000-8000-000000000001' and especialidade = 'pediatra'),
  (select id from t_m where chave = 'bia'), 'nome digitado igual a um só médico da base liga sozinho');
update medico set nome = 'Outro Pediatra Qualquer' where familia_id = 'c6400000-0000-4000-8000-000000000001' and especialidade = 'pediatra';
select is((select base_id from medico where familia_id = 'c6400000-0000-4000-8000-000000000001' and especialidade = 'pediatra'), null,
  'trocar o nome para outro médico desfaz o elo');

-- nome corrigido na base corrige os contatos ligados
update medico set nome = 'Ana Teste Sobrenome Corrigido' where id = (select id from t_m where chave = 'ana');
select is((select count(*)::integer from medico where base_id = (select id from t_m where chave = 'ana') and nome = 'Ana Teste Sobrenome Corrigido'), 2,
  'os dois contatos ligados acompanham a correção e continuam ligados');

-- ligar exige médico da base e origem conhecida
select testes.autenticar_authenticated('a6400000-0000-4000-8000-000000000001', 'aal2');
select throws_like($s$ select api.medico_ligar_familia('c6400000-0000-4000-8000-000000000001',
  (select id from medico where familia_id = 'c6400000-0000-4000-8000-000000000002' limit 1)) $s$, 'relacao:medico_inexistente%',
  'contato de outra família não serve como médico da base');
select throws_like($s$ select api.medico_ligar_familia('c6400000-0000-4000-8000-000000000001', (select id from t_m where chave = 'ana'), null, 'ia') $s$,
  'relacao:origem_ligacao_invalida%', 'origem fora da lista é recusada');
select testes.encerrar();

-- log sem dado pessoal
select ok(exists (select 1 from log_auditoria where acao = 'medico_ligado_familia' and entidade_id = 'c6400000-0000-4000-8000-000000000001'),
  'ligar grava no log');
select ok(not exists (select 1 from log_auditoria where entidade = 'medico'
                        and (valor_depois::text ilike '%Teste Sobrenome%' or valor_depois::text like '%123456%')),
  'o log não leva nome nem CRM do médico');

select * from finish();
rollback;
