-- 0071a e 0071b: pipeline 2 depois da Revisão 2 da interface (PRD 7.2 [v4.8]).
--
--   1. Estágio novo aguardando_consulta_prenatal e as dez transições novas,
--      sem apagar nenhuma das antigas.
--   2. A família em espera continua "paga" para o sistema: alerta das 34
--      semanas, radar, agendamento do pré-natal, nascimento e a Isadora.
--   3. Ordem nova: antes do parto o P2 não passa por enfermeira_designada;
--      depois do parto vai de bebe_nasceu a enfermeira_designada e dela para
--      a alta, sem andar para trás.
--   4. Guarda contra regressão: nenhuma função lista os estágios pagos sem o
--      estágio novo (outra migration que recrie uma delas a partir do corpo
--      antigo faz este teste falhar).
--   5. pipeline_colunas cobre todo o enum uma vez só e é lido por quem lê
--      oportunidade; pipeline_pendencias devolve só os dois booleanos, para
--      comercial, financeiro e diretoria em AAL2 (a coordenação entrou na
--      0084, ver 084_etiquetas_coordenacao.sql).
begin;
select plan(35);

insert into auth.users (id, email) values
  ('a7100000-0000-4000-8000-000000000001', 'coordenacao.p71@exemplo.invalid'),
  ('a7100000-0000-4000-8000-000000000002', 'comercial.p71@exemplo.invalid'),
  ('a7100000-0000-4000-8000-000000000003', 'enfermeira.p71@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a7100000-0000-4000-8000-000000000001', 'Coordenação Teste 071', 'coordenacao.p71@exemplo.invalid', true),
  ('a7100000-0000-4000-8000-000000000002', 'Comercial Teste 071', 'comercial.p71@exemplo.invalid', true),
  ('a7100000-0000-4000-8000-000000000003', 'Enfermeira Teste 071', 'enfermeira.p71@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a7100000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a7100000-0000-4000-8000-000000000002', 'comercial'),
  ('a7100000-0000-4000-8000-000000000003', 'enfermeira');

-- os parâmetros e a ativação da automação são do seed; o teste não depende dele
insert into parametro (chave, valor) values
  ('prenatal_semanas_alerta', '34'),
  ('radar_horizonte_dias', '56'),
  ('radar_sem_contato_dias', '7'),
  ('janela_dpp_dias', '{"antes":21,"depois":14}')
on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id = 'alerta_34s';

create function testes.p71_id(prefixo text, n integer) returns uuid language sql immutable as $$
  select (prefixo || '7100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function testes.p71_hoje() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;
-- família com contrato assinado, cobrança aberta e oportunidade num estágio do P2
create function testes.p71_familia(p_n integer, p_dpp date, p_estagio text) returns uuid language plpgsql as $$
declare
  v_f uuid := testes.p71_id('c', p_n);
begin
  insert into familia (id, nome_exibicao, dpp, regiao_id)
  values (v_f, 'Família Teste 071 ' || p_n, p_dpp, (select id from regiao order by nome limit 1));
  insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2)
  values (testes.p71_id('e', p_n), v_f, 2, null, p_estagio::estagio_p2);
  insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
  values (testes.p71_id('f', p_n), v_f, (select id from pacote_versao order by vigencia_inicio desc limit 1),
          420000, 'teste', 'assinado');
  insert into cobranca (id, contrato_id, valor_centavos, vencimento, external_id, status)
  values (testes.p71_id('b', p_n), testes.p71_id('f', p_n), 420000, current_date + 5, 'p71-cobranca-' || p_n, 'aberta');
  return v_f;
end;
$$;
create function testes.p71_estagio(p_n integer) returns text language sql stable as $$
  select estagio_p2::text from oportunidade where id = testes.p71_id('e', p_n)
$$;

do $$
begin
  -- 1: 36 semanas, na espera do pré-natal
  perform testes.p71_familia(1, testes.p71_hoje() + 28, 'aguardando_consulta_prenatal');
  -- 2: paga, entra na espera à mão
  perform testes.p71_familia(2, testes.p71_hoje() + 100, 'pagamento_confirmado');
  -- 3: consulta realizada, para a ordem nova
  perform testes.p71_familia(3, testes.p71_hoje() + 10, 'consulta_realizada');
  -- 4: caminho antigo, designada antes do parto
  perform testes.p71_familia(4, testes.p71_hoje() + 10, 'enfermeira_designada');
  -- 5: ainda sem assinatura, para as etiquetas
  perform testes.p71_familia(5, testes.p71_hoje() + 120, 'aguardando_assinatura');
end $$;
update contrato set status = 'enviado' where id = testes.p71_id('f', 5);
insert into consulta_prenatal (id, familia_id, instrumento_versao, status)
  values (testes.p71_id('9', 1), testes.p71_id('c', 1), 'v1', 'pendente');


-- =============================================================================
-- 1. Enum e transições
-- =============================================================================

select ok('aguardando_consulta_prenatal' = any (enum_range(null::estagio_p2)::text[]),
  'estagio_p2 tem aguardando_consulta_prenatal');
select is(
  (select array_position(enum_range(null::estagio_p2)::text[], 'aguardando_consulta_prenatal')
        - array_position(enum_range(null::estagio_p2)::text[], 'nota_fiscal_emitida')),
  1, 'o estágio novo vem logo depois de nota_fiscal_emitida');

select results_eq(
  $$ select de, para, automatica, papel_minimo::text from privado.transicao_permitida
      where maquina = 'p2' and (de = 'aguardando_consulta_prenatal' or para = 'aguardando_consulta_prenatal')
      order by de, para $$,
  $$ values ('aguardando_consulta_prenatal'::text, 'bebe_nasceu'::text, true, 'coordenacao'::text),
            ('aguardando_consulta_prenatal', 'consulta_prenatal_agendada', false, 'coordenacao'),
            ('aguardando_consulta_prenatal', 'distrato', false, 'diretoria'),
            ('aguardando_consulta_prenatal', 'intercorrencia', true, null),
            ('intercorrencia', 'aguardando_consulta_prenatal', false, 'coordenacao'),
            ('nota_fiscal_emitida', 'aguardando_consulta_prenatal', false, 'coordenacao'),
            ('pagamento_confirmado', 'aguardando_consulta_prenatal', false, 'coordenacao') $$,
  'a espera do pré-natal entra de pagamento ou nota, sai para a consulta agendada, o nascimento e os desvios');
select results_eq(
  $$ select de, para, automatica from privado.transicao_permitida
      where maquina = 'p2' and (de, para) in (('consulta_realizada', 'aguardando_nascimento'),
                                               ('bebe_nasceu', 'enfermeira_designada'),
                                               ('enfermeira_designada', 'aguardando_alta'))
      order by de $$,
  $$ values ('bebe_nasceu'::text, 'enfermeira_designada'::text, true),
            ('consulta_realizada', 'aguardando_nascimento', true),
            ('enfermeira_designada', 'aguardando_alta', true) $$,
  'ordem nova: consulta realizada, bebê nasceu, enfermeira designada, alta');
select is((select count(*)::integer from privado.transicao_permitida
            where maquina = 'p2' and (de, para) in (('consulta_realizada', 'enfermeira_designada'),
                                                     ('enfermeira_designada', 'aguardando_nascimento'),
                                                     ('nota_fiscal_emitida', 'consulta_prenatal_agendada'),
                                                     ('bebe_nasceu', 'aguardando_alta'))),
  4, 'nenhuma transição do caminho antigo foi apagada');

select is(privado.op_posicao_p2('aguardando_consulta_prenatal'), 1, 'a espera conta como pago, antes do pré-natal');
select is(privado.op_posicao_p2('bebe_nasceu'), 6, 'as posições antigas não mudaram');


-- =============================================================================
-- 2. A espera continua "paga" para o sistema
-- =============================================================================

-- entrada à mão: comercial não move, coordenação move
select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(format($f$ select api.transicionar('p2', %L, 'aguardando_consulta_prenatal') $f$, testes.p71_id('e', 2)),
  '42501', null, 'comercial não move para a espera do pré-natal');
select testes.encerrar();
select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000001', 'aal2');
select lives_ok(format($f$ select api.transicionar('p2', %L, 'aguardando_consulta_prenatal') $f$, testes.p71_id('e', 2)),
  'coordenação move de pagamento_confirmado para a espera do pré-natal');
select testes.encerrar();
select is(testes.p71_estagio(2), 'aguardando_consulta_prenatal', 'a família 2 está na espera');

-- alerta das 34 semanas
select is((privado.recalculo_alerta_34s() ->> 'notificadas')::integer >= 1, true, 'o alerta das 34 semanas roda');
select is((select count(*)::integer from automacao_execucao
            where automacao_id = 'alerta_34s' and familia_id = testes.p71_id('c', 1)), 1,
  'família com 36 semanas na espera recebe o alerta das 34 semanas');
select is((select count(*)::integer from automacao_execucao
            where automacao_id = 'alerta_34s' and familia_id = testes.p71_id('c', 2)), 0,
  'família com 25 semanas na espera ainda não');

-- radar
create temp table t_p71 (chave text primary key, r jsonb) on commit drop;
grant all on t_p71 to public;
select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000001', 'aal2');
insert into t_p71 select 'radar', api.radar_nascimentos();
select testes.encerrar();
select is((select r -> 'familias' @> jsonb_build_array(jsonb_build_object('familia_id', testes.p71_id('c', 1)))
             from t_p71 where chave = 'radar'), true,
  'o radar mostra a família que está na espera do pré-natal');

-- nascimento e alta só valem para estágio com posição
select is((privado.op_posicao_p2(testes.p71_estagio(1)) is not null), true,
  'registrar nascimento e alta aceitam a família na espera (posição não nula)');

-- agendar o pré-natal tira da espera
select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000001', 'aal2');
select lives_ok(format($f$ select api.agendar_consulta_prenatal(%L, now() + interval '3 days') $f$, testes.p71_id('c', 1)),
  'a coordenação agenda a consulta de quem está na espera');
select testes.encerrar();
select is(testes.p71_estagio(1), 'consulta_prenatal_agendada', 'agendar leva o P2 da espera a consulta_prenatal_agendada');

-- nascimento direto da espera
select is(privado.op_avancar_p2(testes.p71_id('e', 2), 'bebe_nasceu', 'Nascimento registrado'), 'bebe_nasceu',
  'o nascimento chega direto da espera do pré-natal');


-- =============================================================================
-- 3. Ordem nova: consulta realizada, bebê nasceu, enfermeira designada
-- =============================================================================

select is(privado.op_avancar_p2(testes.p71_id('e', 3), 'enfermeira_designada', 'teste'), 'consulta_realizada',
  'antes do parto, enfermeira_designada não é alcançável pelo sistema');
select is(privado.op_avancar_p2(testes.p71_id('e', 3), 'aguardando_nascimento', 'teste'), 'aguardando_nascimento',
  'de consulta_realizada o P2 vai a aguardando_nascimento');
select is((select count(*)::integer from evento_familia where familia_id = testes.p71_id('c', 3) and tipo = 'estagio'
            and dados ->> 'para' = 'enfermeira_designada'), 0, 'sem passar por enfermeira_designada');

update familia set data_nascimento = testes.p71_hoje() - 1 where id = testes.p71_id('c', 3);
select is(privado.op_avancar_p2(testes.p71_id('e', 3), 'bebe_nasceu', 'teste'), 'bebe_nasceu', 'nasceu: bebe_nasceu');
select is(privado.op_avancar_p2(testes.p71_id('e', 3), 'enfermeira_designada', 'teste'), 'enfermeira_designada',
  'depois do parto, a designação leva de bebe_nasceu a enfermeira_designada');
select is(privado.op_avancar_p2(testes.p71_id('e', 3), 'atendimento_liberado', 'teste'), 'atendimento_liberado',
  'de enfermeira_designada, a alta segue até atendimento_liberado');
select is((select count(*)::integer from evento_familia where familia_id = testes.p71_id('c', 3) and tipo = 'estagio'
            and dados ->> 'de' = 'enfermeira_designada' and dados ->> 'para' <> 'aguardando_alta'), 0,
  'a alta depois da designação não anda para trás');

-- caminho antigo: designada antes do parto
select is(privado.op_avancar_p2(testes.p71_id('e', 4), 'aguardando_nascimento', 'teste'), 'aguardando_nascimento',
  'caminho antigo: de enfermeira_designada, antes do parto, segue para aguardando_nascimento');

-- consulta concluída chega a aguardando_nascimento sem titular (o caso de
-- ponta a ponta está no 021); guarda contra uma migration posterior que
-- recrie a função a partir do corpo antigo
select ok(pg_get_functiondef('api.prenatal_concluir(uuid)'::regprocedure)
            like $l$%'aguardando_nascimento', 'Consulta pré-natal realizada')%$l$,
  'api.prenatal_concluir leva o P2 a aguardando_nascimento sem depender de titular');


-- =============================================================================
-- 4. Guarda: nenhuma função lista os estágios pagos sem o estágio novo
-- =============================================================================

select is(
  (select coalesce(string_agg(n.nspname || '.' || p.proname, ', ' order by 1), '')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('api', 'privado', 'agente', 'assistencial', 'public')
      and p.prosrc ~ $re$estagio_p2 in \([^)]*'nota_fiscal_emitida'$re$
      and p.prosrc !~ 'aguardando_consulta_prenatal'),
  '', 'toda função que lista os estágios pagos inclui aguardando_consulta_prenatal');
select ok(pg_get_functiondef('api.radar_nascimentos(uuid)'::regprocedure)
            like '%(''bebe_nasceu'', ''enfermeira_designada'', ''aguardando_alta'')%',
  'o radar lista quem nasceu e já tem enfermeira designada');


-- =============================================================================
-- 5. Colunas de exibição e etiquetas
-- =============================================================================

select results_eq(
  $$ select e from parametro p, jsonb_array_elements(p.valor) c, jsonb_array_elements_text(c -> 'estagios') e
      where p.chave = 'pipeline_colunas' order by 1 $$,
  $$ select unnest(enum_range(null::estagio_p2))::text order by 1 $$,
  'pipeline_colunas cobre cada estágio do P2 uma vez só');

select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000002', 'aal1');
select is((select jsonb_array_length(api.pipeline_colunas())), 16, 'comercial lê as colunas do quadro');
select throws_ok(format($f$ select * from api.pipeline_pendencias(array[%L]::uuid[]) $f$, testes.p71_id('c', 5)),
  '42501', null, 'etiquetas pedem AAL2');
select testes.encerrar();
select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($s$ select api.pipeline_colunas() $s$, '42501', null, 'enfermeira não lê as colunas de vendas');
select testes.encerrar();
select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000001', 'aal2');
select lives_ok(format($f$ select * from api.pipeline_pendencias(array[%L]::uuid[]) $f$, testes.p71_id('c', 5)),
  'coordenação em AAL2 recebe o estado de assinatura e pagamento (0084, PRD 13 [v4.8, R6c])');
select testes.encerrar();

update cobranca set status = 'paga', pago_em = now() where id = testes.p71_id('b', 5);
select testes.autenticar_authenticated('a7100000-0000-4000-8000-000000000002', 'aal2');
select results_eq(
  format($f$ select contrato_assinado, pagamento_confirmado from api.pipeline_pendencias(array[%L, %L]::uuid[]) order by familia_id $f$,
         testes.p71_id('c', 1), testes.p71_id('c', 5)),
  $$ values (true, false), (false, true) $$,
  'etiquetas pelos fatos: assinado sem pagar, e pago antes de assinar');
select testes.encerrar();

select * from finish();
rollback;
