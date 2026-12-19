-- =============================================================================
-- 0160_conversa_ultima_mensagem.sql · respostas da Camila 18/12, item 1
--
-- A conversa que o Leonardo começa pelo número da empresa é criada por
-- agente.registrar_mensagem (0027), mas só ganha ultima_saida_em. A lista de
-- conversas ordenava por ultima_entrada_em (vazios no fim) e cortava no
-- limite, então a conversa sem resposta da família sumia da tela.
--
-- conversa.ultima_mensagem_em = greatest(ultima_entrada_em, ultima_saida_em),
-- coluna gerada. Vale para a entrada e a saída de registrar_mensagem e para
-- toda outra função que grava ultima_saida_em (0014, 0017, 0025, 0028), sem
-- recriar nenhuma delas: assim esta migration não sobrescreve a versão de
-- registrar_mensagem de outra trilha. O backfill sai da própria expressão
-- (greatest ignora nulo). Índice para a lista ordenar antes do limite.
--
-- Nenhuma função, grant ou política muda. conversa não ganha coluna gravável:
-- o grant de insert e update do app (0007) é por coluna e não inclui esta.
-- =============================================================================

alter table public.conversa
  add column ultima_mensagem_em timestamptz
  generated always as (greatest(ultima_entrada_em, ultima_saida_em)) stored;

comment on column public.conversa.ultima_mensagem_em is
  'Respostas Camila 18/12: última mensagem da conversa, entrada ou saída (greatest de ultima_entrada_em e ultima_saida_em, gerada). Ordem da lista de conversas.';

create index conversa_ultima_mensagem_idx
  on public.conversa (ultima_mensagem_em desc nulls last);
