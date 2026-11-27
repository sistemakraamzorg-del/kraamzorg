-- =============================================================================
-- 0097_isadora_imagem_contexto.sql · [R9] Foto como contexto da Isadora (D-36)
--
-- A Isadora passa a ler as fotos que a família manda (com legenda) só para
-- entender a pergunta: o motor baixa a imagem da UAZAPI e a manda ao modelo
-- junto com o texto. A imagem nunca vai ao banco, ao storage nem ao log. A
-- regra de resposta não muda: toda foto continua abrindo `midia_recebida` para
-- a equipe e a Isadora nunca comenta o que a foto mostra.
--
-- imagens_max: fotos por resposta (as mais recentes da entrada); 0 desliga.
-- imagem_max_bytes: tamanho máximo de cada foto (a API da Anthropic aceita até
-- 5 MB em base64, por isso 3,7 MB do arquivo). [confirmar: Leonardo, C-52]
-- =============================================================================

update public.parametro
   set valor = valor || '{"imagens_max": 4, "imagem_max_bytes": 3700000}'::jsonb
 where chave = 'agente_modelo'
   and not (valor ? 'imagens_max');
