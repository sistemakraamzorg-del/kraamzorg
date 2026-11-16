-- 0081 (R6b, ações 36 e 46): a central de notificações na tela (lista e lido por
-- pessoa) e a pergunta do despacho "a pessoa deixou esta área ligada?".
begin;
select plan(48);

-- ninguém herda aviso do seed: o que o teste conta é só o que ele cria
delete from notificacao;

insert into auth.users (id, email) values
  ('a8100000-0000-4000-8000-000000000001', 'comercial.p81@exemplo.invalid'),
  ('a8100000-0000-4000-8000-000000000002', 'coordenacao.p81@exemplo.invalid'),
  ('a8100000-0000-4000-8000-000000000003', 'colega.p81@exemplo.invalid'),
  ('a8100000-0000-4000-8000-000000000004', 'enfermeira.p81@exemplo.invalid'),
  ('a8100000-0000-4000-8000-000000000005', 'diretoria.p81@exemplo.invalid'),
  ('a8100000-0000-4000-8000-000000000006', 'contadora.p81@exemplo.invalid'),
  ('a8100000-0000-4000-8000-000000000007', 'semcargo.p81@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8100000-0000-4000-8000-000000000001', 'Comercial Teste 081',   'comercial.p81@exemplo.invalid', true),
  ('a8100000-0000-4000-8000-000000000002', 'Coordenação Teste 081', 'coordenacao.p81@exemplo.invalid', true),
  ('a8100000-0000-4000-8000-000000000003', 'Colega Teste 081',      'colega.p81@exemplo.invalid', true),
  ('a8100000-0000-4000-8000-000000000004', 'Enfermeira Teste 081',  'enfermeira.p81@exemplo.invalid', true),
  ('a8100000-0000-4000-8000-000000000005', 'Diretoria Teste 081',   'diretoria.p81@exemplo.invalid', true),
  ('a8100000-0000-4000-8000-000000000006', 'Contadora Teste 081',   'contadora.p81@exemplo.invalid', true),
  ('a8100000-0000-4000-8000-000000000007', 'Sem Cargo Teste 081',   'semcargo.p81@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a8100000-0000-4000-8000-000000000001', 'comercial'),
  ('a8100000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a8100000-0000-4000-8000-000000000003', 'coordenacao'),
  ('a8100000-0000-4000-8000-000000000004', 'enfermeira'),
  ('a8100000-0000-4000-8000-000000000005', 'diretoria'),
  ('a8100000-0000-4000-8000-000000000006', 'contadora');

-- os valores da migration, para o teste não depender do que o seed gravou
insert into parametro (chave, valor) values
  ('central_notificacoes_limite', '3'),
  ('central_notificacoes_dias', '60'),
  ('notificacao_areas', '[
     {"chave": "clinico", "rotulo": "Alertas clínicos", "clinica": true, "links": ["/alertas-clinicos"]},
     {"chave": "assistencial", "rotulo": "Assistencial", "links": ["/evolucoes", "/minhas-evolucoes"]},
     {"chave": "comercial", "rotulo": "Comercial", "links": ["/pipeline"]}
   ]')
on conflict (chave) do update set valor = excluded.valor;

select ok(exists (select 1 from parametro where chave = 'central_notificacoes_limite'), 'parâmetro do tamanho da central existe');

-- =============================================================================
-- Os avisos (a área sai do link, pelo gatilho da 0078)
-- =============================================================================
-- datas diferentes: dentro da transação o now() é o mesmo, e a ordem da lista depende delas
insert into notificacao (id, papel, prioridade, titulo, link, criado_em) values
  ('b8100000-0000-4000-8000-000000000001', 'coordenacao', 'normal', 'Evolução entregue 081', '/evolucoes', now() - interval '3 hours'),
  ('b8100000-0000-4000-8000-000000000003', 'coordenacao', 'alta',   'Alerta clínico 081', '/alertas-clinicos', now() - interval '2 hours'),
  ('b8100000-0000-4000-8000-000000000004', 'comercial',   'normal', 'Proposta aceita 081', '/pipeline', now() - interval '2 hours');
insert into notificacao (id, usuario_id, prioridade, titulo, corpo, link, criado_em) values
  ('b8100000-0000-4000-8000-000000000002', 'a8100000-0000-4000-8000-000000000004', 'normal', 'Evolução aprovada 081', 'detalhe que não pode sair', '/minhas-evolucoes', now() - interval '3 hours'),
  ('b8100000-0000-4000-8000-000000000005', 'a8100000-0000-4000-8000-000000000002', 'normal', 'Aviso pessoal 081', null, null, now() - interval '1 hour');
insert into notificacao (id, papel, prioridade, titulo, link, criado_em) values
  ('b8100000-0000-4000-8000-000000000006', 'coordenacao', 'normal', 'Aviso velho 081', '/evolucoes', now() - interval '100 days');

select is((select lido_por from notificacao where id = 'b8100000-0000-4000-8000-000000000001'), '{}'::uuid[],
  'aviso novo nasce sem leitor');
select is((select area from notificacao where id = 'b8100000-0000-4000-8000-000000000001'), 'assistencial',
  'a área da evolução sai do link (gatilho da 0078)');

-- =============================================================================
-- A coordenadora: o que é dela, sem o velho e sem o corpo
-- =============================================================================
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000002', 'aal2');
select is((api.minhas_notificacoes() ->> 'nao_lidas')::integer, 3,
  'conta só o que é dela (o do papel e o pessoal) dentro da janela: o velho, o do comercial e o da enfermeira ficam fora');
select is(jsonb_array_length(api.minhas_notificacoes() -> 'avisos'), 3, 'a lista traz os três (limite do parâmetro: 3)');
select ok(not exists (select 1 from jsonb_array_elements(api.minhas_notificacoes() -> 'avisos') a where a ? 'corpo'),
  'o corpo do aviso não sai da central');
select is(api.minhas_notificacoes() -> 'avisos' -> 0 ->> 'titulo', 'Aviso pessoal 081', 'do mais novo para o mais antigo');
select is((api.marcar_notificacoes_lidas(array['b8100000-0000-4000-8000-000000000001']::uuid[]) ->> 'marcadas')::integer, 1,
  'marca um aviso como lido');
select is((api.minhas_notificacoes() ->> 'nao_lidas')::integer, 2, 'o contador cai');
select is((api.marcar_notificacoes_lidas(array['b8100000-0000-4000-8000-000000000001']::uuid[]) ->> 'marcadas')::integer, 0,
  'marcar de novo não duplica');
select is((select cardinality(lido_por) from notificacao where id = 'b8100000-0000-4000-8000-000000000001'), 1,
  'uma entrada por pessoa em lido_por');
select is((select lida_em is null from notificacao where id = 'b8100000-0000-4000-8000-000000000001'), true,
  'aviso do papel: lida_em, que é da linha, não muda');
select is((api.marcar_notificacoes_lidas(array['b8100000-0000-4000-8000-000000000004']::uuid[]) ->> 'marcadas')::integer, 0,
  'aviso de outro papel é ignorado em silêncio');
select throws_ok($s$ update notificacao set lido_por = '{}' $s$, '42501', null,
  'lido_por só muda pela função: update direto é negado');
reset role;

-- =============================================================================
-- A colega do mesmo papel: o aviso do papel segue novo para ela
-- =============================================================================
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000003', 'aal2');
select is((api.minhas_notificacoes() ->> 'nao_lidas')::integer, 2,
  'a colega ainda não leu a evolução entregue: o lido é por pessoa');
select is((select (a ->> 'lida')::boolean from jsonb_array_elements(api.minhas_notificacoes() -> 'avisos') a
            where a ->> 'titulo' = 'Evolução entregue 081'), false, 'o aviso vem como não lido para ela');
reset role;

-- =============================================================================
-- A enfermeira: o aviso pessoal, e só ele
-- =============================================================================
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000004', 'aal2');
select is(jsonb_array_length(api.minhas_notificacoes() -> 'avisos'), 1, 'a enfermeira vê só o que é dela');
select is(api.minhas_notificacoes() -> 'avisos' -> 0 ->> 'link', '/minhas-evolucoes', 'o aviso de evolução aprovada aponta para a lista dela');
select is((api.marcar_notificacoes_lidas(array['b8100000-0000-4000-8000-000000000001']::uuid[]) ->> 'marcadas')::integer, 0,
  'ela não marca o aviso da coordenação');
select is((api.marcar_notificacoes_lidas() ->> 'marcadas')::integer, 1, 'sem lista, marca todos os dela');
select is((api.minhas_notificacoes() ->> 'nao_lidas')::integer, 0, 'nada mais por ler');
reset role;
select is((select lida_em is not null from notificacao where id = 'b8100000-0000-4000-8000-000000000002'), true,
  'aviso pessoal: lida_em também é preenchida');
select is((select cardinality(lido_por) from notificacao where id = 'b8100000-0000-4000-8000-000000000001'), 1,
  'a tentativa dela não entrou no aviso da coordenação');

-- =============================================================================
-- A diretoria: a RLS deixa ler tudo, o sino mostra só o que é endereçado a ela
-- =============================================================================
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000005', 'aal2');
select is((api.minhas_notificacoes() ->> 'nao_lidas')::integer, 0, 'a diretoria não recebe no sino o aviso de outra pessoa nem de outro papel');
select ok((select count(*) from notificacao) > 3, 'a RLS da 0007 continua deixando a diretoria ler tudo (auditoria)');
reset role;

-- =============================================================================
-- Área desligada: some da lista e do contador, e "marcar todos" não a toca
-- =============================================================================
insert into notificacao (id, papel, prioridade, titulo, link, criado_em) values
  ('b8100000-0000-4000-8000-000000000007', 'coordenacao', 'normal', 'Outra evolução 081', '/evolucoes', now() - interval '10 minutes');
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000002', 'aal2');
select is((api.minhas_notificacoes() ->> 'nao_lidas')::integer, 3, 'antes de desligar: pessoal, alerta e a evolução nova');
select lives_ok($s$ select api.definir_preferencia_notificacao('assistencial', false) $s$, 'ela desliga Assistencial');
select is((api.minhas_notificacoes() ->> 'nao_lidas')::integer, 2, 'a evolução some do contador');
select is(jsonb_array_length(api.minhas_notificacoes() -> 'avisos'), 2, 'e da lista: sobram o pessoal e o alerta clínico');
select ok(exists (select 1 from jsonb_array_elements(api.minhas_notificacoes() -> 'avisos') a where a ->> 'link' = '/alertas-clinicos'),
  'o alerta clínico continua na lista: não tem área e não se desliga');
select is((api.marcar_notificacoes_lidas() ->> 'marcadas')::integer, 2, 'marcar todos marca só o que está na central (pessoal e alerta)');
reset role;
select is((select lido_por = '{}'::uuid[] from notificacao where id = 'b8100000-0000-4000-8000-000000000007'), true,
  'o aviso da área desligada não foi marcado');

-- =============================================================================
-- Título que ainda é código interno vira o texto cadastrado
-- =============================================================================
select is((select status::text from mensagem_modelo where chave = 'visita_reagendada'), 'rascunho',
  'o texto de visita_reagendada nasce em rascunho');
insert into notificacao (usuario_id, prioridade, titulo, link, criado_em) values
  ('a8100000-0000-4000-8000-000000000003', 'normal', 'visita_reagendada', '/hoje', now());
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000003', 'aal2');
select is(api.minhas_notificacoes() -> 'avisos' -> 0 ->> 'titulo', 'Uma das suas visitas mudou de dia ou de horário. Confira no Hoje.',
  'a central mostra o texto no lugar do código');
reset role;
-- texto que é da família nunca entra no lugar de um código, mesmo com a chave igual
insert into mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('codigo_de_familia_081', 'whatsapp', 'familia', 'Texto que a família lê.', array[]::text[], 'rascunho');
insert into notificacao (usuario_id, prioridade, titulo, link, criado_em) values
  ('a8100000-0000-4000-8000-000000000003', 'normal', 'codigo_de_familia_081', null, now() + interval '1 minute'),
  ('a8100000-0000-4000-8000-000000000003', 'normal', 'codigo_sem_texto_081', null, now() + interval '2 minutes');
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000003', 'aal2');
select is(api.minhas_notificacoes() -> 'avisos' -> 1 ->> 'titulo', 'codigo_de_familia_081',
  'texto de mensagem_modelo que não é da equipe não substitui o código');
select is(api.minhas_notificacoes() -> 'avisos' -> 0 ->> 'titulo', 'codigo_sem_texto_081',
  'código sem texto cadastrado segue como está (a tela mostra o rótulo neutro)');
reset role;

-- =============================================================================
-- Quem não é da equipe
-- =============================================================================
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000006', 'aal2');
select throws_ok($s$ select api.minhas_notificacoes() $s$, '42501', null, 'a contadora não lê a central');
select throws_ok($s$ select api.marcar_notificacoes_lidas() $s$, '42501', null, 'a contadora não marca');
reset role;
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000007', 'aal1');
select throws_ok($s$ select api.minhas_notificacoes() $s$, '42501', null, 'conta sem papel recusada');
select throws_ok($s$ select privado.notificacoes_da_pessoa('a8100000-0000-4000-8000-000000000002') $s$, '42501', null,
  'a função de apoio não tem grant para quem está logado');
reset role;

-- =============================================================================
-- Despacho: a pessoa deixou a área do link ligada?
-- =============================================================================
select testes.autenticar_service_role();
select is(public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000002', '/evolucoes', 'normal'), false,
  'despacho: Assistencial desligada, o aviso da evolução não sai');
select is(public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000002', '/evolucoes/abc?x=1', 'alta'), false,
  'despacho: link de dentro da área também');
select is(public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000002', '/alertas-clinicos', 'normal'), true,
  'despacho: alerta clínico sai sempre');
select is(public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000002', '/evolucoes', 'maxima'), true,
  'despacho: prioridade máxima sai sempre');
select is(public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000002', '/evolucoes', 'qualquer'), true,
  'despacho: prioridade desconhecida conta como máxima, e na dúvida sai');
select is(public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000003', '/evolucoes', 'normal'), true,
  'despacho: a colega não desligou nada, o aviso sai');
select is(public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000002', null, 'normal'), true,
  'despacho: sem link o aviso sai');
reset role;
select testes.autenticar_authenticated('a8100000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select public.notificacao_ligada_por_link('a8100000-0000-4000-8000-000000000002', '/evolucoes', 'normal') $s$,
  '42501', null, 'quem está logado não consulta a preferência de ninguém pelo despacho');
reset role;

select * from finish();
rollback;
