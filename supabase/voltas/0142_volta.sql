-- Volta da ligar/0142_relatorio_final_edilaine.sql. Rodar junto com a
-- retirada de KZ_RELATORIO_130 e o redeploy. A designação fica gravada
-- (sem efeito com as funções fechadas); aprovações e provas não são apagadas.
--   psql "$URL" -1 -v ON_ERROR_STOP=1 -f supabase/voltas/0142_volta.sql
revoke execute on function api.kz_aprovar130(uuid, integer),
                           api.kz_destinos(uuid, integer, uuid, text, text, text, uuid),
                           api.kz_pre_envio(uuid, integer, uuid, text, text, uuid)
  from authenticated;
grant execute on function api.aprovar_evolucao(uuid, integer),
                          api.compartilhar_evolucao(uuid, text),
                          api.dados_envio_evolucao(uuid),
                          api.registrar_envio_evolucao(uuid, text, jsonb, text)
  to authenticated;
alter table public.pessoa disable trigger kz_mudanca_vinculo;
drop function privado.kz_designar(text);
