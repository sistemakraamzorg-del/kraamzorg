-- Volta da 0140_sem_guia_de_alta.sql. Devolve o título antigo à função e a
-- frase do guia ao texto. As tarefas abertas que a 0140 renomeou não voltam
-- (não há como distinguir das novas sem histórico; nada foi apagado).
begin;

do $$
declare
  v_def text := pg_catalog.pg_get_functiondef('privado.gerar_visitas(uuid)'::regprocedure);
  v_novo constant text := '''Avisar a família da primeira visita''';
begin
  if (pg_catalog.length(v_def) - pg_catalog.length(pg_catalog.replace(v_def, v_novo, ''))) / pg_catalog.length(v_novo) <> 1 then
    raise exception 'volta 0140: título novo não aparece exatamente uma vez';
  end if;
  execute pg_catalog.replace(v_def, v_novo, '''Enviar o guia de início do acompanhamento''');
end $$;

update public.mensagem_modelo
   set texto = texto || ' Te mandei o guia de início do acompanhamento para vocês olharem com calma.'
 where chave = 'alta_boas_vindas'
   and texto not like '%Te mandei o guia%';

commit;
