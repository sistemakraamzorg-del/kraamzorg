-- =============================================================================
-- 0088_indices_desempenho.sql
--
-- R6c, ação 52 da Revisão 2 (reunião de 10/11/2026): "otimizar o banco de
-- dados". Dois índices, só os que o EXPLAIN (ANALYZE, BUFFERS) mostrou que o
-- planejador usa sem ser forçado e que baixam o tempo e as páginas lidas. As
-- medições, o volume sintético e o que NÃO é problema de índice estão em
-- docs/sessoes/r6c-desempenho.md.
--
-- Escrita e NÃO aplicada em homologação (revisão humana primeiro; CLAUDE.md).
-- Só `create index if not exists`: idempotente, sem tabela, função, política
-- nem grant novos, e sem mudar nenhum resultado de consulta.
--
-- AVISO DE EXECUÇÃO: roda no SQL Editor do Supabase, dentro de uma transação,
-- por isso sem `concurrently`. Cada `create index` pega um bloqueio que impede
-- gravação na tabela (leitura continua) enquanto o índice é montado: com as
-- tabelas deste porte são milissegundos, mas em produção rode num momento
-- calmo, nunca durante um envio de lote do agente.
--
-- 1. Avisos (central e sino). A consulta é "os 50 últimos avisos que a pessoa
--    pode ver", ordenada por criado_em desc, e a RLS (0007) chama
--    privado.tem_papel(papel) em cada linha avaliada. Sem índice o Postgres
--    lê a tabela inteira, avalia a política em todas as linhas e só depois
--    ordena (medido: 1.000 linhas, 12 ms; 10.000 linhas, 50 a 80 ms). Com o
--    índice ele percorre do mais novo para o mais velho e para ao juntar 50
--    avisos visíveis (medido com 10.000 linhas: 4 a 6 ms, para todos os papéis).
--    Quem enxerga menos de 50 avisos ainda percorre tudo, como antes.
--
-- 2. Distribuição do nascimento (privado.distribuicao_nascimento, PRD 6.10).
--    A função conta, para cada faixa de dias, as famílias com
--    data_nascimento - dpp dentro dela, e o plano repete essa contagem uma vez
--    por dia da faixa (SubPlan com Seq Scan em familia, loops = 77). Ela é
--    chamada pela projeção de capacidade, que alimenta o Radar, a Capacidade,
--    o painel executivo e o Início. O índice por expressão, parcial e com o
--    mesmo predicado da função, vira cada Seq Scan em Bitmap Index Scan
--    (medido com 3.000 famílias: a função cai de cerca de 170 a 200 ms para
--    2 a 3 ms). Escrever em familia custa um nó de índice a mais só para quem
--    tem dpp e nascimento preenchidos e não foi mesclada.
-- =============================================================================

create index if not exists notificacao_criado_em_idx
  on public.notificacao (criado_em desc);

comment on index public.notificacao_criado_em_idx is
  'R6c: os 50 últimos avisos sem ordenar a tabela inteira e sem avaliar a política de todas as linhas.';

create index if not exists familia_nascimento_menos_dpp_idx
  on public.familia ((data_nascimento - dpp))
  where mesclada_em_id is null and dpp is not null and data_nascimento is not null;

comment on index public.familia_nascimento_menos_dpp_idx is
  'R6c: contagem de partos por faixa de dias entre a DPP e o nascimento (privado.distribuicao_nascimento); predicado igual ao da função.';
