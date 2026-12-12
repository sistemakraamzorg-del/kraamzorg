-- =============================================================================
-- 0110_v5_contexto_alertas.sql · Decisões de 12/12 (PRD D-39, itens 2 e 3)
--
-- Item 2 (treinamento v5, 1.1): foto como contexto. A leva que só tem fotos,
-- todas baixadas dentro de agente_modelo.imagens_max e imagem_max_bytes, vai à
-- Isadora com ou sem legenda e sem abrir `midia_recebida` (que pausaria a
-- conversa). A linha que acompanha a foto mora em agente_textos_motor:
--   linha_foto              foto com legenda
--   linha_foto_sem_legenda  foto sem legenda
-- Sem estas chaves o motor segue o caminho de antes (midia_recebida e, sem
-- legenda, o texto do sistema). Vídeo, documento (PDF incluído) e foto que não
-- baixou também seguem o caminho de antes. imagens_max = 0 desliga as fotos.
--
-- Item 3: os alertas de sofrimento emocional (texto 7.5, alerta_emocional) e de
-- estado sensível (texto 7.4, alerta_saude_sensivel) ficam ligados. Os dois
-- textos entraram aprovados pela 0105 (documento v5, Leonardo e Edilaine,
-- 10/12). Efeito: agente.mensagem_alerta passa a devolver alerta_emocional para
-- o tipo emocional e alerta_saude_sensivel para o alerta em humano_nominal
-- (antes, alerta_saude no primeiro caso e nenhum texto à família no segundo).
--
-- O seed de dev e hml já chega com estes valores (seed.sql); esta migration
-- leva o mesmo a um banco que já existia. Idempotente.
-- SQL escrito, não aplicado: depende de revisão humana.
-- =============================================================================

update public.parametro
   set valor = valor || '{"linha_foto": "[a família enviou {midia} com a legenda: {legenda}. A imagem segue junto, só como contexto]", "linha_foto_sem_legenda": "[a família enviou {midia}, sem legenda. A imagem segue junto, só como contexto]"}'::jsonb
 where chave = 'agente_textos_motor';

update public.parametro
   set valor = 'true'::jsonb,
       descricao = 'PRD 6.8, 22.3 K-17, D-39 (12/12): ligado. Sofrimento emocional recebe o texto alerta_emocional (7.5 do v5, aprovado em 10/12).'
 where chave = 'alerta_emocional_ativo';

update public.parametro
   set valor = 'true'::jsonb,
       descricao = '[v4.2] PRD 6.8, 22.3 K-20, D-39 (12/12): ligado. O alerta em estado sensível (humano_nominal) recebe o texto alerta_saude_sensivel (7.4 do v5, aprovado em 10/12).'
 where chave = 'alerta_saude_sensivel_ativo';
