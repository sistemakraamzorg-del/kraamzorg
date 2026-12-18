-- =============================================================================
-- 0140_sem_guia_de_alta.sql · ata 17/12, item 8: "Guia de alta não existirá."
--
-- A alta continua criando a tarefa que avisa a família de quem chega, em que
-- dia e a que horas (texto alta_boas_vindas). Sai só o guia:
--   1. privado.gerar_visitas: o título da tarefa vira "Avisar a família da
--      primeira visita". O corpo em produção é editado no lugar (replace no
--      pg_get_functiondef), exigindo o título antigo exatamente uma vez, para
--      não recriar a função a partir de uma cópia velha.
--   2. mensagem_modelo alta_boas_vindas: tira a frase "Te mandei o guia...".
--      O status (rascunho ou aprovado) não muda. [confirmar: Leonardo]
--   3. Tarefas ainda abertas com o título antigo: título e texto sugerido
--      corrigidos. Nada é apagado; concluídas e canceladas ficam como estão.
-- O tipo enviar_guia continua no enum (também é o da tarefa de acesso ao
-- portal, 0027/0055). Volta: supabase/voltas/0140_volta.sql.
-- =============================================================================
begin;

do $$
declare
  v_def text := pg_catalog.pg_get_functiondef('privado.gerar_visitas(uuid)'::regprocedure);
  v_antigo constant text := '''Enviar o guia de início do acompanhamento''';
begin
  if (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_antigo, ''))) / pg_catalog.length(v_antigo) <> 1 then
    raise exception '0140: o título antigo não aparece exatamente uma vez em privado.gerar_visitas; conferir antes de aplicar';
  end if;
  execute pg_catalog.replace(v_def, v_antigo, '''Avisar a família da primeira visita''');
end $$;

update public.mensagem_modelo
   set texto = pg_catalog.replace(texto, ' Te mandei o guia de início do acompanhamento para vocês olharem com calma.', '')
 where chave = 'alta_boas_vindas'
   and texto like '% Te mandei o guia de início do acompanhamento para vocês olharem com calma.%';

update public.tarefa
   set titulo = 'Avisar a família da primeira visita',
       payload = case when payload ? 'textoSugerido'
                      then pg_catalog.jsonb_set(payload, '{textoSugerido}', pg_catalog.to_jsonb(pg_catalog.replace(payload ->> 'textoSugerido',
                             ' Te mandei o guia de início do acompanhamento para vocês olharem com calma.', '')))
                      else payload end
 where tipo = 'enviar_guia'
   and titulo = 'Enviar o guia de início do acompanhamento'
   and status in ('aberta', 'em_andamento');

commit;
