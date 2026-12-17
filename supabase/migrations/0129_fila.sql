begin;
create table privado.kz_designacao(unica boolean primary key check(unica), uid uuid not null references public.perfil);
create table privado.kz_tentativa(id uuid primary key,doc uuid not null references public.relatorio_medico,versao int not null,contato text not null,estado text not null check(estado in ('Ativa','Interrompida','aceite','encerrar')),evidencia text,decidida_por uuid,decidida_em timestamptz,unique(doc,versao,contato));
alter table privado.kz_designacao enable row level security;
alter table privado.kz_tentativa enable row level security;
revoke all on privado.kz_designacao,privado.kz_tentativa from public,anon,authenticated,service_role;
create function privado.kz_revisora() returns void language plpgsql security definer set search_path='' as $$
begin
 perform privado.autorizar(array['coordenacao']::public.papel_usuario[],true);
 if not exists(select 1 from privado.kz_designacao where uid=auth.uid() for share) then raise insufficient_privilege;end if;
end$$;
revoke all on function privado.kz_revisora() from public,anon,authenticated,service_role;
create function api.kz_fila(d uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform privado.kz_revisora();
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'documento',doc,'versao',versao,'contato',contato,'estado',estado) order by id),'[]') from privado.kz_tentativa where doc=d and estado='Interrompida');
end$$;
create function api.kz_resolver(d uuid,i uuid,original jsonb,decisao text,prova text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform privado.kz_revisora();
 update privado.kz_tentativa set estado=decisao,evidencia=btrim(prova),decidida_por=auth.uid(),decidida_em=clock_timestamp()
 where doc=d and id=i and estado='Interrompida' and decisao in ('aceite','encerrar') and length(btrim(prova)) between 1 and 250 and
 original=jsonb_build_object('id',id,'documento',doc,'versao',versao,'contato',contato,'estado',estado);
 if not found then raise serialization_failure;end if;
end$$;
revoke all on function api.kz_fila(uuid),api.kz_resolver(uuid,uuid,jsonb,text,text) from public,anon,service_role;
grant execute on function api.kz_fila(uuid),api.kz_resolver(uuid,uuid,jsonb,text,text) to authenticated;
commit;
