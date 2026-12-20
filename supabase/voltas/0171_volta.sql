-- =============================================================================
-- supabase/voltas/0171_volta.sql · desfaz a 0171. Ordem: app antigo primeiro
-- (sem a tela de anexos da família), volta da 0172 antes desta, banco depois.
-- Desliga as três funções. A tabela só sai vazia: com linhas ela fica (os
-- vínculos e os objetos privados no storage são preservados) e a volta avisa.
-- Objetos do storage nunca são apagados aqui.
-- =============================================================================
begin;

drop function if exists api.registrar_familia_anexo(uuid, uuid, integer, text);
drop function if exists api.listar_familia_anexos(uuid);
drop function if exists api.obter_familia_anexo(uuid, uuid);

do $$
begin
  if to_regclass('public.familia_anexo') is null then
    return;
  end if;
  if exists (select 1 from public.familia_anexo) then
    raise warning '0171_volta: public.familia_anexo tem % linha(s); a tabela fica, só as funções saíram',
      (select count(*) from public.familia_anexo);
  else
    drop table public.familia_anexo;
  end if;
end $$;

-- a 0172 usa esta função; a volta dela roda antes
drop function if exists privado.objeto_documento_existe(text);

commit;
