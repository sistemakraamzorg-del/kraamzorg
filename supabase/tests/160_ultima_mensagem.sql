-- =============================================================================
-- supabase/tests/160_ultima_mensagem.sql
--
-- Respostas Camila 18/12, item 1: a conversa que só tem mensagem enviada
-- (o Leonardo escreveu primeiro) precisa entrar na ordem da lista.
-- conversa.ultima_mensagem_em = greatest(ultima_entrada_em, ultima_saida_em),
-- coluna gerada (vale para registrar_mensagem e para toda função que grava
-- ultima_saida_em), com índice para ordenar antes do limite.
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(5);

select has_column('public', 'conversa', 'ultima_mensagem_em', 'conversa tem ultima_mensagem_em');

select ok(
  not exists (select 1 from public.conversa c
              where c.ultima_mensagem_em is distinct from greatest(c.ultima_entrada_em, c.ultima_saida_em)),
  'conversas existentes: ultima_mensagem_em = maior entre entrada e saída (backfill)');

create temp table t_saida on commit drop as
select agente.registrar_mensagem('5511900001601@s.whatsapp.net', 'saida', 'humano', 'Oi, aqui é da Kraamzorg',
                                 'texto', 'C1812-MSG-1', null, '5511900001601', null, null) as r;
select is(
  (select c.ultima_mensagem_em is not null and c.ultima_mensagem_em = c.ultima_saida_em and c.ultima_entrada_em is null
     from public.conversa c where c.id = (select (r ->> 'conversa_id')::uuid from t_saida)),
  true,
  'conversa só com mensagem enviada já tem ultima_mensagem_em (saída)');

update public.conversa c set ultima_entrada_em = c.ultima_saida_em + interval '1 minute'
 where c.id = (select (r ->> 'conversa_id')::uuid from t_saida);
select is(
  (select c.ultima_mensagem_em = c.ultima_entrada_em
     from public.conversa c where c.id = (select (r ->> 'conversa_id')::uuid from t_saida)),
  true,
  'resposta da família depois: ultima_mensagem_em passa a ser a entrada');

select ok(
  exists (select 1 from pg_indexes
          where schemaname = 'public' and tablename = 'conversa' and indexdef like '%(ultima_mensagem_em DESC NULLS LAST)%'),
  'índice em conversa(ultima_mensagem_em desc nulls last)');

select * from finish();
rollback;
