-- 0093a · R7 (agenda), treinamento v4 cap. 5.1, PRD D-34
--
-- Tipo novo de consulta à equipe: o pedido da família para conversar no mesmo
-- dia. A Isadora não marca sozinha: a consulta vai à coordenadora (destino
-- coordenacao_clinica) e ela confere a agenda do dia. Não é `horario_edilaine`
-- porque essa consulta, enquanto aberta, faz a Isadora consultar a agenda de
-- novo e oferecer horário a partir de amanhã, o que contradiz o pedido.
--
-- Vai sozinho neste arquivo porque o Postgres não deixa usar um valor de enum
-- na mesma transação em que ele nasce. Rode este arquivo, depois o 0093b.
-- Pode ser colado mais de uma vez (if not exists).

alter type public.tipo_consulta_equipe add value if not exists 'mesmo_dia';
