-- =============================================================================
-- 0113_equipe_parceiros_enum.sql · PRD D-40 (coluna "Equipe e parceiros")
--
-- Só os dois valores novos de classificacao_contato. Ficam sozinhos nesta
-- migration porque o Postgres não deixa usar um valor de enum na mesma
-- transação em que ele foi criado; tudo o que usa os valores está na 0114.
-- =============================================================================

alter type public.classificacao_contato add value if not exists 'enfermeira';
alter type public.classificacao_contato add value if not exists 'prestador';
