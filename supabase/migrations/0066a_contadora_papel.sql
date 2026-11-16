-- =============================================================================
-- 0066a_contadora_papel.sql · Auditoria 2, item 51 (perfil da contadora)
--
-- Só acrescenta o valor 'contadora' ao enum papel_usuario. Fica sozinho
-- porque o Postgres não deixa usar um valor novo de enum na mesma transação
-- que o criou ("unsafe use of new value"). O SQL Editor do Supabase roda o
-- arquivo inteiro numa transação só: cole e rode ESTE arquivo primeiro, e
-- só depois o 0066b, que usa o valor novo.
--
-- Idempotente (if not exists): rodar de novo não muda nada.
-- =============================================================================

alter type public.papel_usuario add value if not exists 'contadora';
