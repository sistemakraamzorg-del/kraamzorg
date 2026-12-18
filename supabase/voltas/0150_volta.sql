-- Volta da 0150_aprovacoes_18_12.sql. Modelo de contrato de novo sem
-- aprovação (PDF volta a levar o aviso e o envio real volta a ser recusado) e
-- selos dos dois planos de volta a nulo, só onde ainda estão como a 0150 deixou.
begin;

update public.parametro
   set valor = pg_catalog.jsonb_set(valor, '{aprovado}', 'false'::jsonb)
 where chave = 'contrato_modelo';

update public.pacote_versao pv
   set destaque = null
  from public.pacote p,
       (values ('Continuado', 'mais escolhido'), ('Gemelar Continuado', 'recomendado')) as v(nome, destaque)
 where p.id = pv.pacote_id
   and p.nome = v.nome
   and pv.vigencia_fim is null
   and pv.destaque = v.destaque;

commit;
