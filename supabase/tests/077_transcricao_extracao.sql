-- 0077: transcrição das reuniões e extração de dados como sugestão (R6, ações
-- 15 a 17; PRD v4.8: D-30, 6.3, 6.5, 13, 21.3, L-06).
--
-- Prova: a extração nasce desligada e, desligada, não guarda nem devolve
-- sugestão; a permissão é a da transcrição de origem, sempre em AAL2; só campo
-- da lista cruzada com o DOC 1 vira sugestão (a idade gestacional nunca);
-- registrar e decidir NUNCA escrevem na ficha, na família nem no bebê; o log
-- não copia valor nem trecho; sem a transcrição as sugestões somem; a
-- eliminação do titular apaga as duas tabelas. Na entrevista a coordenação vê
-- e decide a sugestão de sessão conduzida por outra pessoa, sem o trecho; a
-- família é a da reunião de origem (mesclagem); campo decidido descarta as
-- outras pendentes dele; leitura que não devolve nada não vai para o log.
--
-- ESCRITO, NÃO RODADO (nem na revisão de 16/11): a etapa de banco roda o pgTAP depois.
begin;
select plan(56);

insert into auth.users (id, email) values
  ('a7700000-0000-4000-8000-000000000001', 'coordenacao.p77@exemplo.invalid'),
  ('a7700000-0000-4000-8000-000000000002', 'coordenacao2.p77@exemplo.invalid'),
  ('a7700000-0000-4000-8000-000000000003', 'diretoria.p77@exemplo.invalid'),
  ('a7700000-0000-4000-8000-000000000004', 'comercial.p77@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a7700000-0000-4000-8000-000000000001', 'Coordenação Teste 077', 'coordenacao.p77@exemplo.invalid', true),
  ('a7700000-0000-4000-8000-000000000002', 'Coordenação Dois Teste 077', 'coordenacao2.p77@exemplo.invalid', true),
  ('a7700000-0000-4000-8000-000000000003', 'Diretoria Teste 077', 'diretoria.p77@exemplo.invalid', true),
  ('a7700000-0000-4000-8000-000000000004', 'Comercial Teste 077', 'comercial.p77@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a7700000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a7700000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a7700000-0000-4000-8000-000000000003', 'diretoria'),
  ('a7700000-0000-4000-8000-000000000004', 'comercial');

insert into parametro (chave, valor) values
  ('sessao_gravacao', '{"termo_versao":"1-teste","transcricao_max_caracteres":300}')
on conflict (chave) do update set valor = excluded.valor;
-- a lista ganha, de propósito, a idade gestacional e um campo numérico: os dois têm de ficar de fora
update parametro
   set valor = '["C.sexo_do_bebe","C.nome_do_bebe","B.data_provavel_do_parto","C.endereco_completo","A.como_chegou","B.idade_gestacional_atual","B.percentil"]'
 where chave = 'transcricao_extracao_campos';
update instrumento set vigente = true where codigo = 'DOC1_ENTREVISTA' and versao = 'v1-2026-09';

insert into familia (id, nome_exibicao, dpp)
  values ('c7700000-0000-4000-8000-000000000001', 'Família Teste 077', current_date + 60);
insert into sessao_venda (id, familia_id, conduzida_por) values
  ('d7700000-0000-4000-8000-000000000001', 'c7700000-0000-4000-8000-000000000001', 'a7700000-0000-4000-8000-000000000001');
insert into sessao_venda_gravacao (sessao_id, consentimento_gravacao, consentimento_versao, consentimento_em, transcricao)
  values ('d7700000-0000-4000-8000-000000000001', true, '1-teste', now(), 'Transcrição sintética da sessão 077.');
insert into consulta_prenatal (id, familia_id, instrumento_versao, status, agendada_para, ficha)
  values ('e7700000-0000-4000-8000-000000000001', 'c7700000-0000-4000-8000-000000000001', 'v1-2026-09', 'agendada',
          now() + interval '2 days', '{}');

-- As oito propostas da "IA" ficam num ajuste da transação, legível por qualquer papel.
select set_config('testes.sugestoes_077', '[
    {"campo":"C.nome_do_bebe","valor":"Lia Teste 077","trecho":"O nome vai ser Lia Teste 077"},
    {"campo":"B.idade_gestacional_atual","valor":"34 semanas","trecho":"x"},
    {"campo":"B.percentil","valor":"50","trecho":"x"},
    {"campo":"D.intercorrencias_gestacao_atual","valor":"x","trecho":"x"},
    {"campo":"B.data_provavel_do_parto","valor":"15/03/2027","trecho":"x"},
    {"campo":"B.data_provavel_do_parto","valor":"2027-03-15","trecho":"x"},
    {"campo":"A.como_chegou","valor":"indicacao_do_pediatra","trecho":"x"},
    {"campo":"C.nome_do_bebe","valor":"Outro Nome 077","trecho":"x"}
  ]', true);

-- 1. Estrutura ------------------------------------------------------------------
select is_empty(
  $$ select c.relname from pg_class c
     where c.oid in ('public.sugestao_extracao'::regclass, 'public.consulta_prenatal_transcricao'::regclass)
       and (not c.relrowsecurity
            or has_table_privilege('anon', c.oid, 'select,insert,update,delete')
            or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')
            or has_table_privilege('service_role', c.oid, 'select,insert,update,delete')) $$,
  'as duas tabelas: RLS ligada e nenhuma concessão a anon, authenticated nem service_role');
select is((select count(*)::integer from pg_policies
            where schemaname = 'public' and tablename in ('sugestao_extracao', 'consulta_prenatal_transcricao')), 0,
  'nenhuma política: leitura e escrita só pelas funções de api');
select is((select count(*)::integer from privado.auditoria_coluna_sensivel
            where (entidade, coluna) in (('sugestao_extracao', 'valor_sugerido'), ('sugestao_extracao', 'trecho'),
                                         ('consulta_prenatal_transcricao', 'transcricao'))), 3,
  'valor sugerido, trecho e transcrição entram ocultos no log de auditoria');
select is((select valor from parametro where chave = 'transcricao_extracao_ativa'), 'false'::jsonb,
  'a extração nasce desligada (L-06)');
select is(
  (select array_agg(c.valor ->> 'campo' order by c.n)
     from jsonb_array_elements(privado.extracao_campos()) with ordinality as c(valor, n)),
  array['C.sexo_do_bebe', 'C.nome_do_bebe', 'B.data_provavel_do_parto', 'C.endereco_completo', 'A.como_chegou'],
  'os campos vêm do parâmetro cruzado com o DOC 1; idade gestacional e campo numérico ficam de fora mesmo na lista');

-- 2. Desligada: nada é guardado nem devolvido --------------------------------------
select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000001', 'aal2');
select is(api.sugestoes_extracao('d7700000-0000-4000-8000-000000000001') ->> 'ativa', 'false',
  'desligada: a tela recebe ativa = false');
select throws_ok(
  $s$ select api.registrar_sugestoes_extracao('d7700000-0000-4000-8000-000000000001', null, current_setting('testes.sugestoes_077')::jsonb) $s$,
  'P0001', null, 'desligada: nenhuma sugestão é guardada');
select testes.encerrar();
select is((select count(*)::integer from sugestao_extracao), 0, 'desligada: a tabela continua vazia');
select is((select count(*)::integer from log_auditoria where acao = 'leitura' and entidade = 'sugestao_extracao'), 0,
  'desligada: nada foi devolvido, então nenhuma leitura de sugestão vai para o log');

update parametro set valor = 'true' where chave = 'transcricao_extracao_ativa';

-- 3. Permissão da transcrição de origem, sempre em AAL2 -------------------------------
select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.sugestoes_extracao('d7700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'comercial que não conduziu não lê as sugestões da sessão');
select throws_ok($s$ select api.prenatal_transcricao('e7700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'comercial não lê a transcrição da consulta pré-natal');
select throws_ok(
  $s$ select api.registrar_transcricao_prenatal('e7700000-0000-4000-8000-000000000001', 'texto') $s$, '42501', null,
  'comercial não guarda transcrição de consulta pré-natal');
select testes.encerrar();

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select api.sugestoes_extracao('d7700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'coordenação que não conduziu a sessão não lê as sugestões dela');
select testes.encerrar();

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.sugestoes_extracao('d7700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'quem conduziu, em AAL1, não lê as sugestões');
select throws_ok($s$ select api.prenatal_transcricao('e7700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'coordenação em AAL1 não lê a transcrição da consulta');
select testes.encerrar();

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000001', 'aal2');
select is(jsonb_array_length(api.sugestoes_extracao('d7700000-0000-4000-8000-000000000001') -> 'sugestoes'), 0,
  'ligada e ainda sem sugestão: lista vazia');
select testes.encerrar();
select is((select count(*)::integer from log_auditoria where acao = 'leitura' and entidade = 'sugestao_extracao'), 0,
  'lista vazia também não vira leitura no log');

-- 4. Registrar: só sugestão pendente, só campo permitido, nada na ficha -------------------
select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000001', 'aal2');
select is(
  (api.registrar_sugestoes_extracao('d7700000-0000-4000-8000-000000000001', null, current_setting('testes.sugestoes_077')::jsonb, 'modelo-teste')
     ->> 'quantidade')::integer, 2,
  'de oito propostas ficam duas: idade gestacional, campo fora da lista, data fora do formato, opção inexistente e repetida saem');
select is(jsonb_array_length(api.sugestoes_extracao('d7700000-0000-4000-8000-000000000001') -> 'sugestoes'), 2,
  'quem conduziu lê as duas sugestões');
select testes.encerrar();

select is(
  (select array_agg(s.campo || '=' || s.valor_sugerido || '=' || s.status order by s.campo) from sugestao_extracao s),
  array['B.data_provavel_do_parto=2027-03-15=pendente', 'C.nome_do_bebe=Lia Teste 077=pendente'],
  'as duas entram como pendentes, com o primeiro valor válido de cada campo');
select is((select ficha from consulta_prenatal where id = 'e7700000-0000-4000-8000-000000000001'), '{}'::jsonb,
  'registrar não escreve na ficha da entrevista');
select is((select dpp from familia where id = 'c7700000-0000-4000-8000-000000000001'), current_date + 60,
  'registrar não mexe na DPP da família');
select is((select count(*)::integer from bebe where familia_id = 'c7700000-0000-4000-8000-000000000001'), 0,
  'registrar não cria bebê');
select ok(exists (select 1 from log_auditoria where acao = 'leitura' and entidade = 'sugestao_extracao'
                   and entidade_id = 'd7700000-0000-4000-8000-000000000001'),
  'a leitura das sugestões fica no log');
select ok(exists (select 1 from log_auditoria where acao = 'extracao_transcricao' and entidade = 'sessao_venda'
                   and valor_depois ->> 'modelo' = 'modelo-teste'),
  'o envio da transcrição à IA fica no log, com o modelo');
select ok(not exists (select 1 from log_auditoria
                       where coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '') like '%Lia Teste 077%'),
  'o log não copia o valor sugerido nem o trecho');

-- 5. Decidir: muda só o status, uma vez, com a origem no log --------------------------------
select set_config('testes.alvo_077',
  (select s.id::text from sugestao_extracao s where s.campo = 'C.nome_do_bebe'), true);

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.decidir_sugestao_extracao(current_setting('testes.alvo_077')::uuid, 'descartada') $s$, '42501', null,
  'comercial que não conduziu não decide sugestão da sessão');
select testes.encerrar();

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000001', 'aal2');
select is(api.decidir_sugestao_extracao(current_setting('testes.alvo_077')::uuid, 'confirmada') ->> 'status', 'confirmada',
  'quem conduziu confirma a sugestão');
select throws_ok($s$ select api.decidir_sugestao_extracao(current_setting('testes.alvo_077')::uuid, 'descartada') $s$, 'P0001', null,
  'sugestão decidida não muda de novo');
select throws_ok($s$ select api.decidir_sugestao_extracao(current_setting('testes.alvo_077')::uuid, 'pendente') $s$, 'P0001', null,
  'voltar para pendente não é decisão');
select testes.encerrar();

select is((select s.decidido_por from sugestao_extracao s where s.id = current_setting('testes.alvo_077')::uuid),
  'a7700000-0000-4000-8000-000000000001'::uuid, 'fica registrado quem decidiu');
select ok(exists (select 1 from log_auditoria where acao = 'sugestao_extracao_confirmada'
                   and valor_depois ->> 'origem' = 'transcricao' and valor_depois ->> 'campo' = 'C.nome_do_bebe'),
  'a confirmação fica no log com a origem "transcricao", sem o valor');
select is((select ficha from consulta_prenatal where id = 'e7700000-0000-4000-8000-000000000001'), '{}'::jsonb,
  'confirmar não escreve na ficha: o valor entra pela função de quem digita o campo');

-- 6. Transcrição da consulta pré-natal ------------------------------------------------------
select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000002', 'aal2');
select lives_ok(
  $s$ select api.registrar_transcricao_prenatal('e7700000-0000-4000-8000-000000000001', 'Transcrição sintética da consulta 077.', 'arquivo') $s$,
  'a coordenação guarda a transcrição da consulta');
select is(api.prenatal_transcricao('e7700000-0000-4000-8000-000000000001') ->> 'origem', 'arquivo',
  'e lê de volta, com a origem');
select throws_ok(
  $s$ select api.registrar_transcricao_prenatal('e7700000-0000-4000-8000-000000000001', repeat('a', 301)) $s$,
  'P0001', null, 'texto maior que o limite do parâmetro é recusado');
select lives_ok(
  $s$ select api.registrar_sugestoes_extracao(null, 'e7700000-0000-4000-8000-000000000001',
        '[{"campo":"C.sexo_do_bebe","valor":"Menina","trecho":"x"},{"campo":"A.como_chegou","valor":"instagram","trecho":"x"}]') $s$,
  'a coordenação guarda sugestões da consulta');
select is(jsonb_array_length(api.sugestoes_extracao(null, null, 'c7700000-0000-4000-8000-000000000001') -> 'sugestoes'), 3,
  'na entrevista, a coordenação que não conduziu a sessão vê também a pendente da sessão (PRD 6.3)');
select is(
  (select array_agg((x.valor ->> 'origem') || '=' || ((x.valor ->> 'trecho') is null)::text order by x.valor ->> 'origem')
     from jsonb_array_elements(api.sugestoes_extracao(null, null, 'c7700000-0000-4000-8000-000000000001') -> 'sugestoes') as x(valor)),
  array['prenatal=false', 'prenatal=false', 'sessao=true'],
  'mas sem o trecho da sessão, que é texto da transcrição de quem conduziu (PRD 13)');
select throws_ok($s$ select api.sugestoes_extracao('d7700000-0000-4000-8000-000000000001') $s$, '42501', null,
  'e a tela da sessão continua fechada para ela');
select testes.encerrar();

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000001', 'aal2');
select is(
  (select count(*)::integer
     from jsonb_array_elements(api.sugestoes_extracao(null, null, 'c7700000-0000-4000-8000-000000000001') -> 'sugestoes') as x(valor)
    where x.valor ->> 'trecho' is not null), 3,
  'quem conduziu a sessão vê as três pendentes com o trecho (a confirmada não volta)');
select testes.encerrar();

-- 6b. Mesclagem: a sessão muda de família e a sugestão vai junto ------------------------------
insert into familia (id, nome_exibicao) values ('c7700000-0000-4000-8000-000000000002', 'Família Dois Teste 077');
insert into sessao_venda (id, familia_id, conduzida_por) values
  ('d7700000-0000-4000-8000-000000000002', 'c7700000-0000-4000-8000-000000000002', 'a7700000-0000-4000-8000-000000000003');
-- a cópia de familia_id fica na família que saiu, como depois de api.mesclar_familias
insert into sugestao_extracao (familia_id, sessao_venda_id, campo, valor_sugerido, trecho) values
  ('c7700000-0000-4000-8000-000000000002', 'd7700000-0000-4000-8000-000000000002', 'A.como_chegou', 'instagram', 'Trecho mesclado 077'),
  ('c7700000-0000-4000-8000-000000000002', 'd7700000-0000-4000-8000-000000000002', 'C.endereco_completo', 'Rua Fictícia 077', 'x');
update sessao_venda set familia_id = 'c7700000-0000-4000-8000-000000000001'
 where id = 'd7700000-0000-4000-8000-000000000002';
select set_config('testes.mesclada_077',
  (select s.id::text from sugestao_extracao s
    where s.sessao_venda_id = 'd7700000-0000-4000-8000-000000000002' and s.campo = 'A.como_chegou'), true);
select set_config('testes.endereco_077',
  (select s.id::text from sugestao_extracao s
    where s.sessao_venda_id = 'd7700000-0000-4000-8000-000000000002' and s.campo = 'C.endereco_completo'), true);

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.decidir_sugestao_extracao(current_setting('testes.mesclada_077')::uuid, 'confirmada') $s$, '42501', null,
  'comercial que não conduziu continua sem decidir sugestão de sessão');
select testes.encerrar();

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000002', 'aal2');
select is(jsonb_array_length(api.sugestoes_extracao(null, null, 'c7700000-0000-4000-8000-000000000001') -> 'sugestoes'), 5,
  'a entrevista da família que ficou recebe as sugestões da sessão que veio na mesclagem');
select is(jsonb_array_length(api.sugestoes_extracao(null, null, 'c7700000-0000-4000-8000-000000000002') -> 'sugestoes'), 0,
  'e a família que saiu não mostra mais nada');
select is(api.decidir_sugestao_extracao(current_setting('testes.mesclada_077')::uuid, 'confirmada') ->> 'status', 'confirmada',
  'a coordenação confirma, na entrevista, a sugestão de uma sessão que outra pessoa conduziu');
select is(api.decidir_sugestao_extracao(current_setting('testes.endereco_077')::uuid, 'descartada') ->> 'status', 'descartada',
  'e descarta outra');
select testes.encerrar();

select is(
  (select array_agg(s.campo || '=' || s.status order by s.campo, s.status) from sugestao_extracao s
    where s.campo in ('A.como_chegou', 'C.sexo_do_bebe')),
  array['A.como_chegou=confirmada', 'A.como_chegou=descartada', 'C.sexo_do_bebe=pendente'],
  'confirmar um campo descarta a outra pendente do mesmo campo e da mesma família; os outros campos ficam');
select ok(exists (select 1 from log_auditoria where acao = 'sugestao_extracao_descartada'
                   and valor_depois ->> 'motivo' = 'outra_sugestao_decidida'
                   and valor_depois ->> 'familia_id' = 'c7700000-0000-4000-8000-000000000001'),
  'o descarte da outra fica no log, com a família da reunião de origem');
select ok(not exists (select 1 from log_auditoria
                       where coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '') like '%Trecho mesclado 077%'),
  'e o log segue sem o trecho');
select ok(exists (select 1 from log_auditoria where acao = 'leitura' and entidade = 'consulta_prenatal_transcricao'
                   and entidade_id = 'e7700000-0000-4000-8000-000000000001'),
  'a leitura da transcrição da consulta fica no log');

-- 7. Sem a transcrição, as sugestões dela somem ---------------------------------------------
select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000002', 'aal2');
select lives_ok(
  $s$ select api.registrar_transcricao_prenatal('e7700000-0000-4000-8000-000000000001', null) $s$,
  'texto vazio apaga a transcrição da consulta');
select testes.encerrar();
select is((select count(*)::integer from sugestao_extracao where consulta_prenatal_id is not null)
          + (select count(*)::integer from consulta_prenatal_transcricao), 0,
  'e leva junto as sugestões que vieram dela');

select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000001', 'aal2');
select lives_ok(
  $s$ select api.registrar_gravacao_sessao_venda('d7700000-0000-4000-8000-000000000001', false) $s$,
  'a família retira o consentimento da gravação');
select testes.encerrar();
select is((select count(*)::integer from sugestao_extracao where sessao_venda_id = 'd7700000-0000-4000-8000-000000000001'), 0,
  'sem a transcrição da sessão, somem as sugestões dela, inclusive a confirmada');

-- 8. Eliminação a pedido do titular (PRD 21.3) ---------------------------------------------
insert into consulta_prenatal_transcricao (consulta_prenatal_id, transcricao)
  values ('e7700000-0000-4000-8000-000000000001', 'Transcrição sintética para eliminar 077.');
insert into sugestao_extracao (familia_id, consulta_prenatal_id, campo, valor_sugerido)
  values ('c7700000-0000-4000-8000-000000000001', 'e7700000-0000-4000-8000-000000000001', 'C.sexo_do_bebe', 'Menina');
select testes.autenticar_authenticated('a7700000-0000-4000-8000-000000000003', 'aal2');
select lives_ok(
  $s$ select api.eliminar_titular('c7700000-0000-4000-8000-000000000001', 'Pedido da titular, teste 077') $s$,
  'a diretoria elimina os dados da titular');
select testes.encerrar();
select is((select count(*)::integer from sugestao_extracao)
          + (select count(*)::integer from consulta_prenatal_transcricao
              where consulta_prenatal_id = 'e7700000-0000-4000-8000-000000000001'), 0,
  'a eliminação apaga a transcrição da consulta e as sugestões da família, inclusive as da sessão que veio de outra família');

select * from finish();
rollback;
