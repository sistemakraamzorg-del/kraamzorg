-- =============================================================================
-- supabase/tests/150_aprovacoes_18_12.sql
--
-- Migration 0150 (OK do Gabriel em nome da Kraamzorg, 17/12):
--   1. Modelo de contrato aprovado: o PDF sai sem o aviso de rascunho.
--   2. Selos do PDF de apresentação: "mais escolhido" no Continuado e
--      "recomendado" no Gemelar Continuado, só na versão vigente.
--
-- Em banco novo o seed cria os pacotes depois das migrations (e já com os
-- selos), então o teste zera os selos para ficar igual a produção e aplica a
-- 0150 sobre o seed. Antes, um plano inativo e um com a versão aberta ainda
-- no futuro provam o filtro (vigencia_inicio <= hoje e pacote ativo). Ela é
-- idempotente. Tudo desfeito no rollback.
-- =============================================================================

begin;
select plan(9);

update pacote_versao set destaque = null;

-- filtro: Gemelar Continuado inativo e Continuado com a versão aberta só no futuro
update pacote set ativo = false where nome = 'Gemelar Continuado';
update pacote_versao pv set vigencia_inicio = current_date + 1
  from pacote p where p.id = pv.pacote_id and p.nome = 'Continuado' and pv.vigencia_fim is null;
\ir ../migrations/0150_aprovacoes_18_12.sql
select is((select pv.destaque from pacote_versao pv join pacote p on p.id = pv.pacote_id
            where p.nome = 'Gemelar Continuado' and pv.vigencia_fim is null),
  null, 'plano inativo não ganha selo');
select is((select pv.destaque from pacote_versao pv join pacote p on p.id = pv.pacote_id
            where p.nome = 'Continuado' and pv.vigencia_fim is null),
  null, 'versão aberta que ainda não começou não ganha selo');
select is((select count(*)::integer from pacote_versao where destaque is not null), 0,
  'com o filtro de fora, nenhuma linha muda');
update pacote set ativo = true where nome = 'Gemelar Continuado';
update pacote_versao pv set vigencia_inicio = date '2026-03-01'
  from pacote p where p.id = pv.pacote_id and p.nome = 'Continuado' and pv.vigencia_fim is null;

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
