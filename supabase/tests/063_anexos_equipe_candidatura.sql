-- 0063: anexos dos documentos da equipe e da candidatura. Quem envia, quem lê, formato do caminho, limites.
begin;
select plan(38);

insert into auth.users (id, email) values
  ('a6300000-0000-4000-8000-000000000001', 'coord.063@exemplo.invalid'),
  ('a6300000-0000-4000-8000-000000000002', 'enf1.063@exemplo.invalid'),
  ('a6300000-0000-4000-8000-000000000003', 'enf2.063@exemplo.invalid'),
  ('a6300000-0000-4000-8000-000000000004', 'fin.063@exemplo.invalid'),
  ('a6300000-0000-4000-8000-000000000005', 'dir.063@exemplo.invalid');
insert into perfil (id, nome, email) select id, 'Perfil Teste 063 ' || right(id::text, 1), email from auth.users where email like '%.063@exemplo.invalid';
insert into usuario_papel (usuario_id, papel) values
  ('a6300000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a6300000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a6300000-0000-4000-8000-000000000003', 'enfermeira'),
  ('a6300000-0000-4000-8000-000000000004', 'financeiro'),
  ('a6300000-0000-4000-8000-000000000005', 'diretoria');

insert into regiao (id, nome, praca, limite_familias_semana)
  values ('b6300000-0000-4000-8000-000000000001', 'Região Teste 063', 'Praça Teste 063', 5);
insert into profissional (id, usuario_id, nome, funcao, regioes, vinculo) values
  ('d6300000-0000-4000-8000-000000000001', 'a6300000-0000-4000-8000-000000000002', 'Profissional Teste 063 A', 'enfermeira_obstetrica', array['b6300000-0000-4000-8000-000000000001'::uuid], 'mei'),
  ('d6300000-0000-4000-8000-000000000002', 'a6300000-0000-4000-8000-000000000003', 'Profissional Teste 063 B', 'enfermeira_obstetrica', array['b6300000-0000-4000-8000-000000000001'::uuid], 'mei');
insert into documento_profissional (id, profissional_id, tipo) values
  ('e6300000-0000-4000-8000-000000000001', 'd6300000-0000-4000-8000-000000000001', 'Diploma de enfermagem'),
  ('e6300000-0000-4000-8000-000000000002', 'd6300000-0000-4000-8000-000000000002', 'Currículo');
insert into privado.candidata (id, nome, email) values
  ('f6300000-0000-4000-8000-000000000001', 'Candidata Teste 063', 'candidata.063@exemplo.invalid');

-- parâmetros e tipos
select is((select valor ->> 'max_bytes' from parametro where chave = 'anexos_pessoas'), '3145728', 'a migration traz o parâmetro de tamanho');
select ok((select valor ? 'MEI' and valor ? 'Currículo' and valor ? 'Diploma de enfermagem' from parametro where chave = 'documento_profissional_tipos'), 'os tipos de documento da equipe estão completos');

-- caminho errado é recusado pela restrição da tabela
select throws_ok($s$ update documento_profissional set arquivo_path = 'profissionais/d6300000-0000-4000-8000-000000000002/documentos/e6300000-0000-4000-8000-000000000001-abcdefgh12.pdf' where id = 'e6300000-0000-4000-8000-000000000001' $s$,
  '23514', null, 'o caminho de outra profissional é recusado pela restrição');

-- coordenação, AAL2: anexa ao documento
select testes.autenticar_authenticated('a6300000-0000-4000-8000-000000000001', 'aal2');
select is(api.anexar_documento_profissional('e6300000-0000-4000-8000-000000000001',
  'profissionais/d6300000-0000-4000-8000-000000000001/documentos/e6300000-0000-4000-8000-000000000001-abcdefgh12.pdf') ->> 'ok', 'true', 'coordenação anexa o arquivo ao documento');
select throws_like($s$ select api.anexar_documento_profissional('e6300000-0000-4000-8000-000000000001', 'profissionais/d6300000-0000-4000-8000-000000000002/documentos/e6300000-0000-4000-8000-000000000001-abcdefgh12.pdf') $s$,
  'equipe:caminho_invalido%', 'caminho de outra profissional é recusado');
select throws_like($s$ select api.anexar_documento_profissional('e6300000-0000-4000-8000-000000000001', '../x.pdf') $s$,
  'equipe:caminho_invalido%', 'caminho fora do padrão é recusado');
select throws_like($s$ select api.anexar_documento_profissional('e6300000-0000-4000-8000-000000000001', 'profissionais/d6300000-0000-4000-8000-000000000001/documentos/e6300000-0000-4000-8000-000000000002-abcdefgh12.pdf') $s$,
  'equipe:caminho_invalido%', 'caminho com o id de outro documento é recusado');
select is(api.anexar_documento_profissional('e6300000-0000-4000-8000-000000000001',
  'profissionais/d6300000-0000-4000-8000-000000000001/documentos/e6300000-0000-4000-8000-000000000001-zzzzzzzz99.png') ->> 'caminho_anterior',
  'profissionais/d6300000-0000-4000-8000-000000000001/documentos/e6300000-0000-4000-8000-000000000001-abcdefgh12.pdf', 'trocar o arquivo devolve o caminho anterior');
select is(jsonb_array_length(api.documentos_profissional_arquivos('d6300000-0000-4000-8000-000000000001') -> 'documentos'), 1, 'a lista traz o documento com arquivo');
select ok((api.documento_profissional_caminho('e6300000-0000-4000-8000-000000000001') ->> 'caminho') like 'profissionais/d6300000-0000-4000-8000-000000000001/%', 'coordenação abre o arquivo');
select throws_like($s$ select api.documento_profissional_caminho('e6300000-0000-4000-8000-000000000002') $s$, 'equipe:sem_arquivo%', 'documento sem arquivo não abre');
select testes.encerrar();
select ok(exists (select 1 from log_auditoria where acao = 'documento_profissional_aberto' and entidade_id = 'e6300000-0000-4000-8000-000000000001'), 'abrir o arquivo grava no log');
select ok(not exists (select 1 from log_auditoria where entidade = 'documento_profissional' and valor_depois::text ilike '%Profissional Teste 063%'), 'o log não leva o nome da profissional');

-- AAL1 não passa, mesmo coordenação
select testes.autenticar_authenticated('a6300000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.documento_profissional_caminho('e6300000-0000-4000-8000-000000000001') $s$, '42501', null, 'coordenação em AAL1 não abre');
select testes.encerrar();

-- a enfermeira vê só os dela e não envia
select testes.autenticar_authenticated('a6300000-0000-4000-8000-000000000002', 'aal2');
select ok((api.documento_profissional_caminho('e6300000-0000-4000-8000-000000000001') ->> 'caminho') like 'profissionais/%', 'a enfermeira abre o próprio documento');
select is(jsonb_array_length(api.documentos_profissional_arquivos('d6300000-0000-4000-8000-000000000001') -> 'documentos'), 1, 'a enfermeira lista os próprios');
select throws_ok($s$ select api.documentos_profissional_arquivos('d6300000-0000-4000-8000-000000000002') $s$, '42501', null, 'a enfermeira não lista os de outra');
select throws_ok($s$ select api.documento_profissional_caminho('e6300000-0000-4000-8000-000000000002') $s$, '42501', null, 'a enfermeira não abre o de outra');
select throws_ok($s$ select api.anexar_documento_profissional('e6300000-0000-4000-8000-000000000001', 'profissionais/d6300000-0000-4000-8000-000000000001/documentos/e6300000-0000-4000-8000-000000000001-abcdefgh12.pdf') $s$, '42501', null, 'a enfermeira não anexa');
select throws_ok($s$ select api.talento_anexos('f6300000-0000-4000-8000-000000000001') $s$, '42501', null, 'a enfermeira não vê anexos de candidata');
select testes.encerrar();

-- financeiro não vê nada
select testes.autenticar_authenticated('a6300000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.documento_profissional_caminho('e6300000-0000-4000-8000-000000000001') $s$, '42501', null, 'financeiro não abre documento da equipe');
select throws_ok($s$ select api.talento_anexar('f6300000-0000-4000-8000-000000000001', 'curriculo', 'candidatas/f6300000-0000-4000-8000-000000000001/abcdefgh12345678.pdf', 100) $s$, '42501', null, 'financeiro não anexa à candidata');
select testes.encerrar();

-- diretoria e coordenação: candidata
select testes.autenticar_authenticated('a6300000-0000-4000-8000-000000000005', 'aal2');
select is(api.talento_anexar('f6300000-0000-4000-8000-000000000001', 'curriculo', 'candidatas/f6300000-0000-4000-8000-000000000001/abcdefgh12345678.pdf', 100) ->> 'ok', 'true', 'diretoria anexa o currículo');
select throws_like($s$ select api.talento_anexar('f6300000-0000-4000-8000-000000000001', 'curriculo', 'candidatas/f6300000-0000-4000-8000-000000000001/abcdefgh12345679.pdf', 9999999) $s$, 'relacao:anexo_tamanho%', 'arquivo grande demais é recusado');
select throws_like($s$ select api.talento_anexar('f6300000-0000-4000-8000-000000000001', 'foto', 'candidatas/f6300000-0000-4000-8000-000000000001/abcdefgh12345679.pdf', 100) $s$, 'relacao:anexo_tipo_invalido%', 'tipo desconhecido é recusado');
select throws_like($s$ select api.talento_anexar('f6300000-0000-4000-8000-000000000001', 'diploma', 'candidatas/outra/abcdefgh12345679.pdf', 100) $s$, 'relacao:anexo_caminho%', 'caminho fora do padrão é recusado');
select is(jsonb_array_length(api.talento_anexos('f6300000-0000-4000-8000-000000000001') -> 'itens'), 1, 'a lista da candidata traz o anexo');
select ok(api.talento_anexos('f6300000-0000-4000-8000-000000000001')::text not like '%candidatas/%', 'a lista nunca devolve o caminho');
select ok((api.talento_anexo_caminho((api.talento_anexos('f6300000-0000-4000-8000-000000000001') -> 'itens' -> 0 ->> 'id')::uuid) ->> 'caminho') like 'candidatas/f6300000-%', 'diretoria abre o anexo');
select testes.encerrar();

-- página pública: ligada, anexa só à candidata nova, direto só por service_role
update parametro set valor = '{"ativa": true, "termo_versao": "T-1 provisório", "tentativas_max": 4, "janela_minutos": 60}' where chave = 'talentos_pagina_publica';
select testes.autenticar_anon();
select throws_ok($s$ select public.candidatura_anexar('f6300000-0000-4000-8000-000000000001', 'curriculo', 'x', 1) $s$, '42501', null, 'anônimo não chama candidatura_anexar');
select testes.encerrar();
select testes.autenticar_service_role();
create temp table t_n (id uuid) on commit drop;
grant all on t_n to public;
insert into t_n select (public.candidatura_enviar('{"nome":"Nova Teste 063","email":"nova.063@exemplo.invalid","consentimento":{"aceito":true,"versao":"T-1 provisório"}}', '203.0.113.63') ->> 'candidata_id')::uuid;
select ok((select id is not null from t_n), 'candidata nova devolve o id ao servidor');
select is(public.candidatura_enviar('{"nome":"Nova Teste 063","email":"nova.063@exemplo.invalid","consentimento":{"aceito":true,"versao":"T-1 provisório"}}', '203.0.113.64') ->> 'candidata_id', null, 'repetida não devolve id');
select is(public.candidatura_anexar('f6300000-0000-4000-8000-000000000001', 'curriculo', 'candidatas/f6300000-0000-4000-8000-000000000001/abcdefgh12345670.pdf', 100) ->> 'situacao', 'recusado', 'a candidata antiga (coordenação) não recebe anexo pela página pública');
select is(public.candidatura_anexar((select id from t_n), 'curriculo', 'candidatas/' || (select id from t_n) || '/abcdefgh12345671.pdf', 100) ->> 'situacao', 'ok', 'a candidata nova recebe o currículo');
select is(public.candidatura_anexar((select id from t_n), 'diploma', 'candidatas/' || (select id from t_n) || '/abcdefgh12345672.png', 100) ->> 'situacao', 'ok', 'e o diploma');
select is(public.candidatura_anexar((select id from t_n), 'diploma', 'candidatas/' || (select id from t_n) || '/abcdefgh12345673.png', 100) ->> 'situacao', 'limite', 'o terceiro passa do limite por envio');
select is(public.candidatura_anexar((select id from t_n), 'outro', 'candidatas/' || (select id from t_n) || '/abcdefgh12345674.png', 2000000) ->> 'situacao', 'recusado', 'arquivo maior que o limite da página pública é recusado');
select is(public.candidatura_limites() ->> 'max_bytes', '1572864', 'a página pública tem o limite de tamanho próprio');
select testes.encerrar();

select * from finish();
rollback;
