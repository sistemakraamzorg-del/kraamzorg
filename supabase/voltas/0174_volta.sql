-- supabase/voltas/0174_volta.sql · desfaz a 0174 (estrutura). Antes, desfaça
-- as ligações do manifesto com api.desfazer_pdf_legado_autentique (rota
-- /api/contratos/legados/autentique/desfazer). Os objetos privados ficam.
-- Esta volta recusa se ainda houver ligação ativa no manifesto.
do $$
begin
  if to_regclass('privado.reserva_pdf_legado') is not null
     and exists (select 1 from privado.reserva_pdf_legado where estado = 'ligada') then
    raise exception '0174_volta: há ligação ativa no manifesto; desfaça antes';
  end if;
end $$;
drop function if exists api.desfazer_pdf_legado_autentique(uuid);
drop function if exists api.ligar_pdf_legado_autentique(uuid, uuid, uuid, text, text, text, boolean);
drop function if exists api.reservar_pdf_legado_autentique(uuid, uuid, text, text, text);
drop function if exists privado.reserva_pdf_contrato(uuid, uuid);
drop function if exists privado.reserva_pdf_mae(uuid);
drop function if exists privado.reserva_pdf_sessao();
drop table if exists privado.reserva_pdf_legado;
drop index if exists public.contrato_pdf_assinado_sha256_unico;
