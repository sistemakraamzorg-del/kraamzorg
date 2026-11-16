-- 0087: confirmar a extração na família (R6c, ações 16 e 17; PRD v4.8: 6.3,
-- 6.10 item 3, 13, O-24).
--
-- Prova: a DPP confirmada só atualiza familia.dpp pela função própria (coordenação
-- e diretoria, AAL2) ou pela confirmação na tela da conversa (quem conduziu,
-- coordenação e diretoria, AAL2), e só com a escolha de quem confirma; a faixa da
-- DPP vem do parâmetro; família com nascimento não muda; só campo com destino
-- grava; endereço e origem confirmados NUNCA gravam em familia; o log guarda o
-- campo e a origem, nunca a data; o que foi confirmado na conversa espera o DOC 1
-- e some da lista quando a entrevista marca que entrou; a extração desligada não
-- devolve nada.
begin;
select plan(50);

insert into auth.users (id, email) values
  ('a8700000-0000-4000-8000-000000000001', 'coordenacao.p87@exemplo.invalid'),
  ('a8700000-0000-4000-8000-000000000002', 'coordenacao2.p87@exemplo.invalid'),
  ('a8700000-0000-4000-8000-000000000003', 'diretoria.p87@exemplo.invalid'),
  ('a8700000-0000-4000-8000-000000000004', 'comercial.p87@exemplo.invalid'),
  ('a8700000-0000-4000-8000-000000000005', 'comercial2.p87@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8700000-0000-4000-8000-000000000001', 'Coordenação Teste 087', 'coordenacao.p87@exemplo.invalid', true),
  ('a8700000-0000-4000-8000-000000000002', 'Coordenação Dois Teste 087', 'coordenacao2.p87@exemplo.invalid', true),
  ('a8700000-0000-4000-8000-000000000003', 'Diretoria Teste 087', 'diretoria.p87@exemplo.invalid', true),
  ('a8700000-0000-4000-8000-000000000004', 'Comercial Teste 087', 'comercial.p87@exemplo.invalid', true),
  ('a8700000-0000-4000-8000-000000000005', 'Comercial Dois Teste 087', 'comercial2.p87@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a8700000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a8700000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a8700000-0000-4000-8000-000000000003', 'diretoria'),
  ('a8700000-0000-4000-8000-000000000004', 'comercial'),
  ('a8700000-0000-4000-8000-000000000005', 'comercial');

update instrumento set vigente = true where codigo = 'DOC1_ENTREVISTA' and versao = 'v1-2026-09';
update parametro set valor = 'true' where chave = 'transcricao_extracao_ativa';

-- família A: a coordenação 1 conduziu a sessão; B: já nasceu; C: a comercial 1 conduziu; D: só consulta
insert into familia (id, nome_exibicao, dpp, origem) values
  ('c8700000-0000-4000-8000-000000000001', 'Família A Teste 087', current_date + 60, 'meta_ads'),
  ('c8700000-0000-4000-8000-000000000002', 'Família B Teste 087', current_date - 10, 'desconhecida'),
  ('c8700000-0000-4000-8000-000000000003', 'Família C Teste 087', current_date + 70, 'desconhecida'),
  ('c8700000-0000-4000-8000-000000000004', 'Família D Teste 087', current_date + 60, 'desconhecida');
update familia set data_nascimento = current_date - 5 where id = 'c8700000-0000-4000-8000-000000000002';
insert into sessao_venda (id, familia_id, conduzida_por) values
  ('d8700000-0000-4000-8000-000000000001', 'c8700000-0000-4000-8000-000000000001', 'a8700000-0000-4000-8000-000000000001'),
  ('d8700000-0000-4000-8000-000000000002', 'c8700000-0000-4000-8000-000000000002', 'a8700000-0000-4000-8000-000000000001'),
  ('d8700000-0000-4000-8000-000000000003', 'c8700000-0000-4000-8000-000000000003', 'a8700000-0000-4000-8000-000000000004');
insert into consulta_prenatal (id, familia_id, instrumento_versao, status, agendada_para, ficha)
  values ('e8700000-0000-4000-8000-000000000001', 'c8700000-0000-4000-8000-000000000004', 'v1-2026-09', 'agendada',
          now() + interval '2 days', '{}');

insert into sugestao_extracao (id, familia_id, sessao_venda_id, consulta_prenatal_id, campo, valor_sugerido, trecho) values
  -- família A, sessão
  ('f8700000-0000-4000-8000-000000000001', 'c8700000-0000-4000-8000-000000000001', 'd8700000-0000-4000-8000-000000000001', null, 'B.data_provavel_do_parto', (current_date + 90)::text, 'Trecho dpp 087'),
  ('f8700000-0000-4000-8000-000000000002', 'c8700000-0000-4000-8000-000000000001', 'd8700000-0000-4000-8000-000000000001', null, 'C.sexo_do_bebe', 'Menina', 'Trecho sexo 087'),
  ('f8700000-0000-4000-8000-000000000003', 'c8700000-0000-4000-8000-000000000001', 'd8700000-0000-4000-8000-000000000001', null, 'C.endereco_completo', 'Rua Fictícia 087', 'Trecho endereço 087'),
  ('f8700000-0000-4000-8000-000000000004', 'c8700000-0000-4000-8000-000000000001', 'd8700000-0000-4000-8000-000000000001', null, 'A.como_chegou', 'indicacao_medica', 'Trecho origem 087'),
  -- família D, consulta (entrevista)
  ('f8700000-0000-4000-8000-000000000005', 'c8700000-0000-4000-8000-000000000004', null, 'e8700000-0000-4000-8000-000000000001', 'B.data_provavel_do_parto', (current_date + 100)::text, 'Trecho consulta 087'),
  ('f8700000-0000-4000-8000-000000000006', 'c8700000-0000-4000-8000-000000000004', null, 'e8700000-0000-4000-8000-000000000001', 'C.nome_do_bebe', 'Lia Teste 087', 'x'),
  -- família B (nasceu), dentro da faixa
  ('f8700000-0000-4000-8000-000000000007', 'c8700000-0000-4000-8000-000000000002', 'd8700000-0000-4000-8000-000000000002', null, 'B.data_provavel_do_parto', (current_date + 30)::text, 'x'),
  -- família C: fora da faixa; e dentro da faixa
  ('f8700000-0000-4000-8000-000000000008', 'c8700000-0000-4000-8000-000000000003', 'd8700000-0000-4000-8000-000000000003', null, 'B.data_provavel_do_parto', (current_date + 500)::text, 'x'),
  ('f8700000-0000-4000-8000-000000000009', 'c8700000-0000-4000-8000-000000000003', 'd8700000-0000-4000-8000-000000000003', null, 'C.sexo_do_bebe', 'Menino', 'x');

-- 1. Estrutura ------------------------------------------------------------------
select is((select valor from parametro where chave = 'transcricao_extracao_destinos'),
  '{"B.data_provavel_do_parto":"familia_dpp"}'::jsonb,
  'o destino de cada campo mora no parâmetro: só a DPP grava na família');
select is((select valor from parametro where chave = 'dpp_confirmada_faixa_dias'), '{"antes":60,"depois":300}'::jsonb,
  'a faixa da DPP confirmada mora no parâmetro');
select is(
  (select array_agg(c.valor ->> 'campo' order by c.n)
     from jsonb_array_elements(privado.extracao_campos()) with ordinality as c(valor, n)
    where c.valor ->> 'destino' = 'familia_dpp'),
  array['B.data_provavel_do_parto'],
  'só a data provável do parto tem destino na família; endereço e origem não');
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'api' and p.proname in ('atualizar_dpp_da_familia', 'confirmar_sugestao_sessao',
                                                 'marcar_sugestoes_aplicadas', 'sugestoes_confirmadas_para_ficha')
        and (not p.prosecdef
             or has_function_privilege('anon', p.oid, 'execute')
             or has_function_privilege('service_role', p.oid, 'execute')
             or not has_function_privilege('authenticated', p.oid, 'execute')
             or not exists (select 1 from unnest(p.proconfig) c where c = 'search_path=""')) $$,
  'as quatro funções de api: security definer, search_path vazio, só authenticated executa');
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'privado' and p.proname in ('extracao_destino', 'extracao_aplicar_dpp')
        and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')) $$,
  'as internas não são executáveis pelo app');

-- 2. Permissão: papel e AAL2 antes de olhar o argumento ----------------------------------
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000005', 'aal2');
select throws_ok($s$ select api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000002') $s$, '42501', null,
  'comercial que não conduziu não confirma sugestão da sessão');
select throws_ok($s$ select api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'comercial não usa a função da entrevista');
select throws_ok($s$ select api.sugestoes_confirmadas_para_ficha('c8700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'comercial não lê as confirmadas para a entrevista');
select testes.encerrar();

select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000002') $s$, '42501', null,
  'quem conduziu, em AAL1, não confirma');
select throws_ok($s$ select api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'a coordenação em AAL1 não atualiza a DPP da família');
select throws_ok($s$ select api.marcar_sugestoes_aplicadas('c8700000-0000-4000-8000-000000000001', array[]::uuid[]) $s$, '42501', null,
  'em AAL1 não marca nada como aplicado');
select testes.encerrar();

-- 3. Tela da conversa: confirmar sem a escolha não mexe na família --------------------------
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000001', 'aal2');
select is(api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000002') ->> 'campo', 'C.sexo_do_bebe',
  'quem conduziu confirma o sexo do bebê');
select is((api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000003') ->> 'familia_atualizada')::boolean, false,
  'confirma o endereço, sem gravar na família');
select is((api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000004') ->> 'familia_atualizada')::boolean, false,
  'confirma a origem, sem gravar na família');
select throws_ok($s$ select api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000002') $s$, 'P0001', null,
  'sugestão já confirmada não confirma de novo');
select throws_ok($s$ select api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000003', true) $s$, 'P0001', null,
  'pedir para atualizar a família com campo sem destino é recusado');
select throws_ok($s$ select api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000005') $s$, 'P0001', null,
  'a sugestão da consulta pré-natal se confirma na entrevista, não na tela da conversa');
select testes.encerrar();
select is((select status from sugestao_extracao where id = 'f8700000-0000-4000-8000-000000000005'), 'pendente',
  'e a recusa deixa a sugestão da consulta como estava (nada decidido pela metade)');

select is((select dpp from familia where id = 'c8700000-0000-4000-8000-000000000001'), current_date + 60,
  'confirmar sem a escolha não muda familia.dpp');
select is((select origem::text from familia where id = 'c8700000-0000-4000-8000-000000000001'), 'meta_ads',
  'e a origem do lead continua a do marketing');
select is((select endereco_atendimento from familia where id = 'c8700000-0000-4000-8000-000000000001'), null,
  'e o endereço estruturado da família continua vazio');

-- 4. A DPP confirmada na tela da conversa, com a escolha ---------------------------------------
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000002', 'aal2');
select is((api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000001', true) ->> 'mudou')::boolean, true,
  'a coordenação que não conduziu confirma a DPP e atualiza a família');
select testes.encerrar();
select is((select dpp from familia where id = 'c8700000-0000-4000-8000-000000000001'), current_date + 90,
  'familia.dpp passou a valer a data confirmada');
select ok((select familia_atualizada_em is not null and status = 'confirmada' and aplicada_em is null
             from sugestao_extracao where id = 'f8700000-0000-4000-8000-000000000001'),
  'a sugestão fica confirmada, com a marca da família e ainda esperando o DOC 1');
select ok(exists (select 1 from evento_familia where familia_id = 'c8700000-0000-4000-8000-000000000001' and tipo = 'dpp_atualizada'),
  'a linha do tempo da família registra a atualização');
select ok(exists (select 1 from log_auditoria where acao = 'dpp_familia_atualizada' and entidade = 'familia'
                   and valor_depois ->> 'origem' = 'transcricao' and valor_depois ->> 'campo' = 'B.data_provavel_do_parto'),
  'o log registra a atualização com a origem "transcricao"');
select ok(not exists (select 1 from log_auditoria
                       where coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '') like '%' || (current_date + 90)::text || '%'
                         and acao in ('dpp_familia_atualizada', 'sugestao_extracao_confirmada')),
  'e o log não copia a data');

-- 5. Faixa e nascimento ---------------------------------------------------------------------
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000008', true) $s$, 'P0001', null,
  'a comercial que conduziu não grava DPP fora da faixa do parâmetro');
select is(api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000009') ->> 'campo', 'C.sexo_do_bebe',
  'a comercial que conduziu confirma um campo da família dela');
select testes.encerrar();
select is((select status from sugestao_extracao where id = 'f8700000-0000-4000-8000-000000000008'), 'pendente',
  'e a recusa não deixa a sugestão confirmada pela metade');
update parametro set valor = '{"antes":60,"depois":600}' where chave = 'dpp_confirmada_faixa_dias';
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000004', 'aal2');
select is((api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000008', true) ->> 'mudou')::boolean, true,
  'com o limite do parâmetro alargado, a mesma DPP passa: o limite não está no código');
select testes.encerrar();
update parametro set valor = '{"antes":60,"depois":300}' where chave = 'dpp_confirmada_faixa_dias';

select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select api.confirmar_sugestao_sessao('f8700000-0000-4000-8000-000000000007', true) $s$, 'P0001', null,
  'família que já nasceu não muda de DPP');
select testes.encerrar();
select is((select dpp from familia where id = 'c8700000-0000-4000-8000-000000000002'), current_date - 10,
  'e a DPP dela fica como estava');

-- 6. Confirmadas esperam o DOC 1 ----------------------------------------------------------------
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000002', 'aal2');
select is(
  (select array_agg(x.valor ->> 'campo' order by x.valor ->> 'campo')
     from jsonb_array_elements(api.sugestoes_confirmadas_para_ficha('c8700000-0000-4000-8000-000000000001')) as x(valor)),
  array['A.como_chegou', 'B.data_provavel_do_parto', 'C.endereco_completo', 'C.sexo_do_bebe'],
  'a entrevista recebe o que foi confirmado na conversa, mesmo por quem a coordenação não conduziu');
select ok(not exists (select 1 from jsonb_array_elements(api.sugestoes_confirmadas_para_ficha('c8700000-0000-4000-8000-000000000001')) as x(valor)
                       where x.valor ? 'trecho'),
  'sem o trecho da transcrição');
select is(
  (api.marcar_sugestoes_aplicadas('c8700000-0000-4000-8000-000000000001',
     array['f8700000-0000-4000-8000-000000000002', 'f8700000-0000-4000-8000-000000000003']::uuid[]) ->> 'quantidade')::integer, 2,
  'a entrevista marca as que já entraram');
select is(jsonb_array_length(api.sugestoes_confirmadas_para_ficha('c8700000-0000-4000-8000-000000000001')), 2,
  'e elas saem da lista; as outras seguem esperando');
select is(
  (api.marcar_sugestoes_aplicadas('c8700000-0000-4000-8000-000000000002',
     array['f8700000-0000-4000-8000-000000000004']::uuid[]) ->> 'quantidade')::integer, 0,
  'marcar sugestão de outra família não faz nada');
select testes.encerrar();

-- 7. Entrevista: a função própria só com a sugestão confirmada ---------------------------------------
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-000000000005') $s$, 'P0001', null,
  'sugestão ainda pendente não atualiza a família');
select throws_ok($s$ select api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-000000000006') $s$, 'P0001', null,
  'campo sem destino na família não atualiza nada');
select throws_ok($s$ select api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-0000000000ff') $s$, 'P0001', null,
  'sugestão que não existe é recusada');
select is(api.decidir_sugestao_extracao('f8700000-0000-4000-8000-000000000005', 'confirmada') ->> 'status', 'confirmada',
  'a coordenação confirma a DPP sugerida na entrevista');
select is((select dpp from familia where id = 'c8700000-0000-4000-8000-000000000004'), current_date + 60,
  'confirmar na entrevista sozinho não muda a DPP da família');
select is((api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-000000000005') ->> 'mudou')::boolean, true,
  'e a escolha de atualizar a família grava a nova DPP');
select is((select dpp from familia where id = 'c8700000-0000-4000-8000-000000000004'), current_date + 100,
  'familia.dpp passou a valer a DPP da entrevista');
select is((api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-000000000005') ->> 'mudou')::boolean, false,
  'repetir a escolha não muda nada de novo');
select testes.encerrar();
select ok((select aplicada_em is not null from sugestao_extracao where id = 'f8700000-0000-4000-8000-000000000005'),
  'a sugestão da entrevista fica marcada como aplicada (o campo já foi preenchido)');

-- 8. Corrigida não grava, extração desligada não devolve ----------------------------------------------
update sugestao_extracao set status = 'corrigida', decidido_em = now() where id = 'f8700000-0000-4000-8000-000000000006';
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($s$ select api.atualizar_dpp_da_familia('f8700000-0000-4000-8000-000000000006') $s$, 'P0001', null,
  'sugestão corrigida não grava na família');
select is(jsonb_array_length(api.sugestoes_confirmadas_para_ficha('c8700000-0000-4000-8000-000000000001')), 2,
  'a diretoria também lê as confirmadas para a entrevista');
select testes.encerrar();
update parametro set valor = 'false' where chave = 'transcricao_extracao_ativa';
select testes.autenticar_authenticated('a8700000-0000-4000-8000-000000000003', 'aal2');
select is(api.sugestoes_confirmadas_para_ficha('c8700000-0000-4000-8000-000000000001'), '[]'::jsonb,
  'com a extração desligada, nada é devolvido');
select testes.encerrar();

select * from finish();
rollback;
