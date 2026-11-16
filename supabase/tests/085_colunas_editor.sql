-- 0085: editor de colunas dos quadros de vendas (R6c, ação 10; PRD 7.2 [v4.8, R6c]).
--
--   1. api.salvar_pipeline_colunas: só a diretoria com MFA, e o papel é
--      conferido antes de o valor ser lido (lixo de comercial dá 42501, não
--      erro de validação).
--   2. O valor tem de ser uma partição do enum: lista vazia, estágio
--      inventado, repetido, faltando, campo desconhecido, nome em branco, com
--      travessão ou acima do limite, tudo recusado com 22023.
--   3. Regrupar, renomear e criar coluna grava e volta pela leitura do quadro
--      (coordenação lê pelo api.pipeline_colunas e api.pipeline_colunas_p1).
--   4. O gatilho de parametro vale para quem grava por outro caminho.
begin;
select plan(23);

insert into auth.users (id, email) values
  ('a8500000-0000-4000-8000-000000000001', 'coordenacao.p85@exemplo.invalid'),
  ('a8500000-0000-4000-8000-000000000002', 'comercial.p85@exemplo.invalid'),
  ('a8500000-0000-4000-8000-000000000003', 'diretoria.p85@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8500000-0000-4000-8000-000000000001', 'Coordenação Teste 085', 'coordenacao.p85@exemplo.invalid', true),
  ('a8500000-0000-4000-8000-000000000002', 'Comercial Teste 085', 'comercial.p85@exemplo.invalid', true),
  ('a8500000-0000-4000-8000-000000000003', 'Diretoria Teste 085', 'diretoria.p85@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a8500000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a8500000-0000-4000-8000-000000000002', 'comercial'),
  ('a8500000-0000-4000-8000-000000000003', 'diretoria');

-- o limite de nome e o padrão do P2 são do seed e da 0071b; o teste não depende do seed
insert into parametro (chave, valor) values ('pipeline_colunas_rotulo_max', '40')
on conflict (chave) do update set valor = excluded.valor;

-- Colunas do quadro 2 com "Meio" juntando o contrato e a assinatura
create function testes.p85_p2(p_rotulo text default 'Meio') returns jsonb language sql stable as $$
  select jsonb_build_array(
    jsonb_build_object('estagios', jsonb_build_array('proposta_enviada', 'em_negociacao', 'ganho'), 'rotulo', 'Antes do contrato', 'visivel', true),
    jsonb_build_object('estagios', jsonb_build_array('contrato_gerado', 'aguardando_assinatura'), 'rotulo', p_rotulo, 'visivel', true),
    jsonb_build_object('estagios', jsonb_build_array('assinado'), 'visivel', false))
  || (select coalesce(jsonb_agg(jsonb_build_object('estagios', jsonb_build_array(e::text), 'visivel', true) order by o), '[]'::jsonb)
        from unnest(enum_range(null::estagio_p2)) with ordinality as t(e, o)
       where e::text not in ('proposta_enviada', 'em_negociacao', 'ganho', 'contrato_gerado', 'aguardando_assinatura', 'assinado'))
$$;
-- Um estágio por coluna no quadro 1, com "Novo" e "Em conversa" juntos
create function testes.p85_p1() returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('estagios', jsonb_build_array('novo', 'em_conversa_ia'), 'rotulo', 'Entrada', 'visivel', true))
  || (select coalesce(jsonb_agg(jsonb_build_object('estagios', jsonb_build_array(e::text), 'visivel', true) order by o), '[]'::jsonb)
        from unnest(enum_range(null::estagio_p1)) with ordinality as t(e, o)
       where e::text not in ('novo', 'em_conversa_ia'))
$$;

-- ---------------------------------------------------------------------------
-- 1. Papel antes do argumento
-- ---------------------------------------------------------------------------
select testes.autenticar_authenticated('a8500000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select api.salvar_pipeline_colunas(2::smallint, '{"lixo": true}'::jsonb) $s$,
  '42501', null, 'comercial com valor torto leva 42501, não erro de validação');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$, testes.p85_p2()),
  '42501', null, 'comercial não grava as colunas');
select testes.encerrar();

select testes.autenticar_authenticated('a8500000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$, testes.p85_p2()),
  '42501', null, 'coordenação lê as colunas mas não as grava');
select testes.encerrar();

select testes.autenticar_authenticated('a8500000-0000-4000-8000-000000000003', 'aal1');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$, testes.p85_p2()),
  '42501', null, 'diretoria sem MFA não grava');
select testes.encerrar();

-- ---------------------------------------------------------------------------
-- 2. A diretoria grava só partição do enum
-- ---------------------------------------------------------------------------
select testes.autenticar_authenticated('a8500000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($s$ select api.salvar_pipeline_colunas(3::smallint, '[]'::jsonb) $s$,
  '22023', null, 'quadro que não existe é recusado');
select throws_ok($s$ select api.salvar_pipeline_colunas(2::smallint, '[]'::jsonb) $s$,
  '22023', null, 'lista vazia é recusada');
select throws_ok($s$ select api.salvar_pipeline_colunas(2::smallint, '{"a":1}'::jsonb) $s$,
  '22023', null, 'o que não é lista é recusado');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$,
    (select jsonb_set(testes.p85_p2(), '{0,estagios,0}', '"etapa_inventada"'))),
  '22023', null, 'estágio que não existe é recusado');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$,
    (select jsonb_set(testes.p85_p2(), '{1,estagios,0}', '"ganho"'))),
  '22023', null, 'estágio em duas colunas é recusado');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$,
    (select testes.p85_p2() - 0)),
  '22023', null, 'estágio fora de toda coluna é recusado (cartão sumiria)');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$,
    (select jsonb_set(testes.p85_p2(), '{0,estagios}', (testes.p85_p2() -> 0 -> 'estagios') || 'null'::jsonb))),
  '22023', null, 'etapa nula no fim da coluna é recusada');
select throws_ok($s$ select api.salvar_pipeline_colunas(2::smallint, '[{"estagios":[null],"visivel":true}]'::jsonb) $s$,
  '22023', null, 'coluna só com etapa nula é recusada');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$,
    (select jsonb_set(testes.p85_p2(), '{0}', (testes.p85_p2() -> 0) || '{"cor":"azul"}'::jsonb))),
  '22023', null, 'campo que o quadro não conhece é recusado');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$, testes.p85_p2('   ')),
  '22023', null, 'nome em branco é recusado');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$, testes.p85_p2('Meio ' || chr(8212) || ' fim')),
  '22023', null, 'nome com travessão é recusado');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$, testes.p85_p2(repeat('a', 41))),
  '22023', null, 'nome acima do limite de parametro é recusado');
select throws_ok(format($f$ select api.salvar_pipeline_colunas(1::smallint, %L::jsonb) $f$, testes.p85_p2()),
  '22023', null, 'colunas do quadro 2 não valem no quadro 1');

-- ---------------------------------------------------------------------------
-- 3. Regrupar, renomear e criar valem e voltam pela leitura do quadro
-- ---------------------------------------------------------------------------
select lives_ok(format($f$ select api.salvar_pipeline_colunas(2::smallint, %L::jsonb) $f$, testes.p85_p2()),
  'a diretoria grava as colunas do quadro 2');
select lives_ok(format($f$ select api.salvar_pipeline_colunas(1::smallint, %L::jsonb) $f$, testes.p85_p1()),
  'a diretoria grava as colunas do quadro 1 (a linha nasce na primeira gravação)');
select testes.encerrar();

select testes.autenticar_authenticated('a8500000-0000-4000-8000-000000000001', 'aal2');
select is((select api.pipeline_colunas() -> 1 ->> 'rotulo'), 'Meio', 'a coordenação lê o nome novo da coluna do quadro 2');
select is((select jsonb_array_length(api.pipeline_colunas_p1())),
  (select count(*)::int - 1 from unnest(enum_range(null::estagio_p1))), 'a coordenação lê o quadro 1 regrupado');
select testes.encerrar();

-- ---------------------------------------------------------------------------
-- 4. Outro caminho de gravação passa pelo mesmo validador
-- ---------------------------------------------------------------------------
select throws_ok($s$ update parametro set valor = '[{"estagios":["ganho"],"visivel":true}]' where chave = 'pipeline_colunas' $s$,
  '22023', null, 'update direto de pipeline_colunas que deixa estágio de fora é recusado');
select lives_ok($s$ update parametro set descricao = descricao where chave = 'pipeline_colunas' $s$,
  'mexer só na descrição não passa pelo validador');

select * from finish();
rollback;
