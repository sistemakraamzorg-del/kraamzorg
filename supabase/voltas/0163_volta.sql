-- Volta da 0163_inicio_whatsapp_comercial.sql: as funções do bloco "WhatsApp do comercial" saem.
-- Sem elas, o Início mostra o bloco vazio (a leitura no app trata a falha da RPC).
begin;

drop function if exists api.whatsapp_comercial(timestamptz, timestamptz, timestamptz, timestamptz);
drop function if exists privado.whatsapp_comercial(timestamptz, timestamptz, timestamptz, timestamptz);

commit;
