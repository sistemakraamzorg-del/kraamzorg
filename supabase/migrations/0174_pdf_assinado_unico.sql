-- =============================================================================
-- 0174_pdf_assinado_unico.sql · busca dos PDFs na Autentique (21/12)
--
-- O mesmo PDF assinado (mesmo sha256) não liga em dois contratos. A 0172
-- trava o contrato; este índice trava o arquivo, também entre instâncias e
-- contra o anexo manual ao mesmo tempo. Não muda dados nem funções.
-- Volta: voltas/0174_volta.sql (só tira o índice).
-- =============================================================================
create unique index if not exists contrato_pdf_assinado_sha256_unico
  on public.contrato (pdf_assinado_sha256)
  where pdf_assinado_sha256 is not null;
