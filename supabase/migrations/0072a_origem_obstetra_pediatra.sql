-- =============================================================================
-- 0072a_origem_obstetra_pediatra.sql · R6, frente F2 (ações 41 e 42 da Revisão 2)
--
-- PRD v4.8, 6.0 e 6.2 (D-26). Só acrescenta ao enum origem_lead os valores
-- 'indicacao_obstetra' e 'indicacao_pediatra'. 'indicacao_medica' continua
-- no enum para as famílias já cadastradas.
--
-- Fica sozinho porque o Postgres não deixa usar um valor novo de enum na
-- mesma transação que o criou ("unsafe use of new value"). O SQL Editor do
-- Supabase roda o arquivo inteiro numa transação só: cole e rode ESTE
-- arquivo primeiro, e só depois o 0072b, que usa os valores novos.
--
-- Idempotente (if not exists): rodar de novo não muda nada.
-- Revisão humana do SQL antes de aplicar (CLAUDE.md).
-- =============================================================================

alter type public.origem_lead add value if not exists 'indicacao_obstetra' after 'indicacao_medica';
alter type public.origem_lead add value if not exists 'indicacao_pediatra' after 'indicacao_obstetra';
