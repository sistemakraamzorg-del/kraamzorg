-- 0071a · Revisão 2 da interface (R6, ação 9; PRD 7.2 [v4.8], D-24)
--
-- Estágio novo do pipeline 2: a família que já fechou e ainda espera as 34
-- semanas para a consulta pré-natal.
--
-- Vai sozinho neste arquivo porque o Postgres não deixa usar um valor de enum
-- na mesma transação em que ele nasce. Rode este arquivo, depois o 0071b.
-- Pode ser colado mais de uma vez (if not exists).

alter type public.estagio_p2 add value if not exists 'aguardando_consulta_prenatal' after 'nota_fiscal_emitida';
