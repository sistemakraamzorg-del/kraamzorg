begin;
-- Comparação somente. Não prova linha, aceite nem entrega e não altera a execução.
create function privado.kz_corresponde131(execucao uuid,pedido bigint,destino text,mensagem text)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare lista jsonb; r jsonb;
begin
 if not exists(select from privado.kz_config130 where alerta) or
    nullif(btrim(destino),'') is null or nullif(btrim(mensagem),'') is null then return false; end if;
 select (n.content::jsonb)->'resultados' into strict lista
 from public.automacao_execucao e join net._http_response n on n.id=pedido
 where e.id=execucao and e.automacao_id='alerta_34s' and e.status='falhou'
   and e.payload->>'whatsapp'='conferencia' and e.payload->>'pedido'=pedido::text
   and n.status_code=200 and n.timed_out is false and n.error_msg is null;
 if jsonb_typeof(lista) is distinct from 'array' then return false;end if;
 if jsonb_array_length(lista)<>1 then return false;end if;
 r:=lista->0;
 return coalesce(r @> jsonb_build_object('canal','whatsapp_interno','ok',true,'destino',destino,'idExterno',mensagem) and not (r ? 'motivo'),false);
exception when no_data_found or too_many_rows or data_exception then return false;
end$$;
revoke all on function privado.kz_corresponde131(uuid,bigint,text,text) from public,anon,authenticated,service_role;
commit;
