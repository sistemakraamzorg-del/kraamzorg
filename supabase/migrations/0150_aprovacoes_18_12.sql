-- 0150_aprovacoes_18_12.sql · OK do Gabriel em nome da Kraamzorg (17/12)
-- 1. Modelo de contrato aprovado: o PDF deixa de levar o aviso de rascunho e o
--    envio à Autentique de produção fica liberado (servico.ts, modelo_nao_aprovado).
--    Só a flag muda; versão, cláusulas e aviso ficam como estão.
-- 2. Selos conforme o PDF de apresentação: "mais escolhido" no Continuado e
--    "recomendado" no Gemelar Continuado (o doc que dizia Imersão foi descartado).
--    Só a versão vigente (aberta, já começada, plano ativo), e só se ainda
--    estiver sem selo. Leitura em produção em 17/12: casam exatamente 2 linhas. A Isadora passa a
--    citar o selo no bloco de planos (privado.agente_planos).
-- Texto e legenda da arte de gêmeos já estavam aprovados em produção (04/11 e
-- 15/12); não entram aqui. Sem begin/commit: o teste 150 inclui este arquivo.
-- Volta: supabase/voltas/0150_volta.sql.

update public.parametro
   set valor = pg_catalog.jsonb_set(valor, '{aprovado}', 'true'::jsonb)
 where chave = 'contrato_modelo'
   and valor ->> 'aprovado' is distinct from 'true';

update public.pacote_versao pv
   set destaque = v.destaque
  from public.pacote p,
       (values ('Continuado', 'mais escolhido'), ('Gemelar Continuado', 'recomendado')) as v(nome, destaque)
 where p.id = pv.pacote_id
   and p.nome = v.nome
   and pv.vigencia_fim is null
   and pv.vigencia_inicio <= current_date
   and p.ativo
   and pv.destaque is null;
