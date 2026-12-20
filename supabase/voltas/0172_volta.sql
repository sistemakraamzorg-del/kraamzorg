-- =============================================================================
-- supabase/voltas/0172_volta.sql · desfaz a 0172.
-- ORDEM DA VOLTA: 1) app antigo (sem o botão "Anexar contrato assinado" e sem
-- a tela de anexos); 2) esta volta (0172); 3) voltas/0171_volta.sql.
--
-- Manifesto = log_auditoria 'contrato_pdf_legado_anexado'. Só os contratos
-- ainda como a função deixou (pdf_path, sha256 e família iguais aos do log,
-- status assinado, legado, sem Autentique) voltam a pdf_path nulo; qualquer outro fica como está e a
-- volta avisa quantos. Os PDFs continuam privados no storage, sem apagar,
-- até a reconciliação. A coluna sai só se nenhum contrato ainda a usa.
-- =============================================================================
begin;

drop function if exists api.anexar_pdf_contrato_legado(uuid, uuid, text);

do $$
declare
  v_restaurados integer;
  v_mantidos    integer;
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'contrato' and column_name = 'pdf_assinado_sha256') then
    return;
  end if;
  perform pg_catalog.set_config('app.origem', 'migracao', true);
  update public.contrato k
     set pdf_path = null, pdf_assinado_sha256 = null
   where k.pdf_assinado_sha256 is not null
     and k.assinado_fora_do_sistema
     and k.autentique_doc_id is null
     and k.pdf_path = 'contratos/' || k.id::text || '-assinado.pdf'
     and exists (select 1 from public.log_auditoria l
                 where l.acao = 'contrato_pdf_legado_anexado' and l.entidade = 'contrato'
                   and l.entidade_id = k.id::text
                   and l.valor_depois ->> 'sha256' = k.pdf_assinado_sha256
                   and l.valor_depois ->> 'familia_id' = k.familia_id::text)
     and k.status = 'assinado';
  get diagnostics v_restaurados = row_count;
  select count(*) into v_mantidos from public.contrato k where k.pdf_assinado_sha256 is not null;
  raise notice '0172_volta: % contrato(s) voltaram a pdf_path nulo', v_restaurados;
  if v_mantidos > 0 then
    raise warning '0172_volta: % contrato(s) divergem do manifesto (família, status, caminho ou sha256 mudaram depois do anexo) e ficaram como estão; a coluna pdf_assinado_sha256 fica', v_mantidos;
  else
    alter table public.contrato drop constraint if exists contrato_pdf_assinado_sha256_ck;
    alter table public.contrato drop column pdf_assinado_sha256;
  end if;
end $$;

commit;
