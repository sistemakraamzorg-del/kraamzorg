-- =============================================================================
-- supabase/tests/150_aprovacoes_18_12.sql
--
-- Migration 0150 (OK do Gabriel em nome da Kraamzorg, 17/12):
--   1. Modelo de contrato aprovado: o PDF sai sem o aviso de rascunho.
--   2. Selos do PDF de apresentação: "mais escolhido" no Continuado e
--      "recomendado" no Gemelar Continuado, só na versão vigente.
--
-- Em banco novo o seed cria os pacotes depois das migrations, então o teste
-- aplica a 0150 de novo sobre o seed (estado igual ao de produção). Ela é
-- idempotente. Tudo desfeito no rollback.
-- =============================================================================

begin;
select plan(6);

\ir ../migrations/0150_aprovacoes_18_12.sql

select is((select valor ->> 'aprovado' from parametro where chave = 'contrato_modelo'), 'true',
  'modelo de contrato aprovado (PDF sem aviso de rascunho)');
select ok((select valor ? 'clausulas' and valor ? 'aviso_rascunho' from parametro where chave = 'contrato_modelo'),
  'só a flag muda: cláusulas e aviso continuam no modelo');
select is((select pv.destaque from pacote_versao pv join pacote p on p.id = pv.pacote_id
            where p.nome = 'Continuado' and pv.vigencia_fim is null),
  'mais escolhido', 'Continuado vigente: mais escolhido');
select is((select pv.destaque from pacote_versao pv join pacote p on p.id = pv.pacote_id
            where p.nome = 'Gemelar Continuado' and pv.vigencia_fim is null),
  'recomendado', 'Gemelar Continuado vigente: recomendado');
select is((select count(*)::integer from pacote_versao pv join pacote p on p.id = pv.pacote_id
            where pv.destaque is not null and p.nome not in ('Continuado', 'Gemelar Continuado')),
  0, 'nenhum outro plano ganha selo (Imersão fica sem)');
select is((select count(*)::integer from pacote_versao where destaque is not null and vigencia_fim is not null),
  0, 'versões encerradas não mudam');

select * from finish();
rollback;
