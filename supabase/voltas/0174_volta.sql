-- supabase/voltas/0174_volta.sql · desfaz a 0174 (tira o índice; dados ficam).
drop index if exists public.contrato_pdf_assinado_sha256_unico;
