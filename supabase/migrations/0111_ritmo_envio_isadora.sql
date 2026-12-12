-- 0111: ritmo de envio da Isadora mais próximo de uma pessoa digitando.
--
-- Teste de 12/12/2026: a família via as mensagens chegarem quase juntas
-- ("digitando" de 1,5 a 4,5 s e pausa de 0,8 a 2,2 s). Novo ritmo: "digitando"
-- de 3 a 8 s, proporcional ao tamanho do bloco, e pausa de 2 a 4 s entre as
-- mensagens. Com quatro mensagens, a resposta inteira leva até cerca de 45 s,
-- abaixo do prazo da rota do app. [confirmar: Leonardo]
--
-- Só troca as quatro chaves de tempo; max_blocos e tamanho_alvo ficam como estão.

update public.parametro
   set valor = valor || jsonb_build_object(
         'digitacao_min_ms', 3000,
         'digitacao_max_ms', 8000,
         'pausa_min_ms', 2000,
         'pausa_max_ms', 4000
       )
 where chave = 'agente_envio';
