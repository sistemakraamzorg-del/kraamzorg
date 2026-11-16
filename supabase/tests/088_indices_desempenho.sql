-- =============================================================================
-- supabase/tests/088_indices_desempenho.sql
--
-- R6c, ação 52 (migration 0088). Prova que os dois índices existem com a
-- forma que o plano usa (notificacao por criado_em desc; familia por
-- data_nascimento - dpp, parcial com o predicado de privado.distribuicao_
-- nascimento), que a migration é idempotente e que o índice não muda o que a
-- RLS deixa ler nem a ordem dos avisos.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(10);

-- -----------------------------------------------------------------------------
-- 1. Os índices
-- -----------------------------------------------------------------------------

select has_index('public', 'notificacao', 'notificacao_criado_em_idx', 'notificacao tem o índice por criado_em');
select index_is_type('public', 'notificacao', 'notificacao_criado_em_idx', 'btree', 'o índice de avisos é btree');
select ok(
  (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'notificacao_criado_em_idx')
    like '%(criado_em DESC)',
  'o índice de avisos é por criado_em decrescente, como a consulta ordena'
);

select has_index('public', 'familia', 'familia_nascimento_menos_dpp_idx', 'familia tem o índice por data_nascimento - dpp');
select ok(
  (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'familia_nascimento_menos_dpp_idx')
    like '%(data_nascimento - dpp)%',
  'o índice de família é pela expressão que a função usa'
);
select ok(
  (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'familia_nascimento_menos_dpp_idx')
    ~ 'mesclada_em_id IS NULL.*dpp IS NOT NULL.*data_nascimento IS NOT NULL',
  'o índice de família é parcial, com o mesmo predicado de privado.distribuicao_nascimento'
);
select ok(
  pg_get_functiondef('privado.distribuicao_nascimento()'::regprocedure) like '%f.mesclada_em_id is null and f.dpp is not null and f.data_nascimento is not null%',
  'o predicado do índice ainda é o da função (se a função mudar, o índice precisa mudar junto)'
);

-- -----------------------------------------------------------------------------
-- 2. Idempotência: rodar a migration de novo não falha nem duplica
-- -----------------------------------------------------------------------------

select lives_ok(
  $s$
    create index if not exists notificacao_criado_em_idx on public.notificacao (criado_em desc);
    create index if not exists familia_nascimento_menos_dpp_idx on public.familia ((data_nascimento - dpp))
      where mesclada_em_id is null and dpp is not null and data_nascimento is not null;
  $s$,
  'a 0088 pode rodar duas vezes'
);
select is(
  (select count(*)::int from pg_indexes where schemaname = 'public'
    and indexname in ('notificacao_criado_em_idx', 'familia_nascimento_menos_dpp_idx')),
  2,
  'continuam dois índices, sem cópia'
);

-- -----------------------------------------------------------------------------
-- 3. O índice não muda o que a RLS deixa ler nem a ordem
-- -----------------------------------------------------------------------------

create temp table u88 (chave text primary key, id uuid not null) on commit drop;
insert into u88 values
  ('comercial', 'a8800000-0000-4000-8000-000000000001'),
  ('outro',     'a8800000-0000-4000-8000-000000000002');
grant select on u88 to authenticated;
create function testes.u88(p text) returns uuid language sql stable as $$ select id from u88 where chave = p $$;
grant execute on function testes.u88(text) to authenticated;

insert into auth.users (id, email) select id, chave || '.p88@exemplo.invalid' from u88;
insert into perfil (id, nome, email) select id, 'Perfil Teste 088 ' || chave, chave || '.p88@exemplo.invalid' from u88;
insert into usuario_papel (usuario_id, papel) values
  (testes.u88('comercial'), 'comercial'),
  (testes.u88('outro'),     'coordenacao');

insert into notificacao (usuario_id, papel, titulo, criado_em) values
  (testes.u88('comercial'), null,          'A dela, antiga',              now() - interval '3 hours'),
  (testes.u88('outro'),     null,          'De outra pessoa',             now() - interval '2 hours'),
  (null,                    'comercial',   'Do papel comercial, nova',    now() - interval '1 hour'),
  (null,                    'coordenacao', 'Só da coordenação',           now() - interval '30 minutes'),
  (testes.u88('comercial'), null,          'A dela, mais nova de todas',  now());

create temp table r88 (titulos text[]) on commit drop;
grant all on r88 to authenticated;

select testes.autenticar_authenticated(testes.u88('comercial'), 'aal2');
insert into r88
select array_agg(titulo order by criado_em desc)
from (select titulo, criado_em from public.notificacao order by criado_em desc limit 50) s;
select testes.encerrar();

select is(
  (select titulos from r88),
  array['A dela, mais nova de todas', 'Do papel comercial, nova', 'A dela, antiga'],
  'a comercial lê só os próprios avisos e os do papel dela, do mais novo para o mais velho'
);

select * from finish();
rollback;
