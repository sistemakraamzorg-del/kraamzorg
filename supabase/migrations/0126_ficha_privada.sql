begin;
create table if not exists privado.ficha_profissional(
 profissional_id uuid primary key references public.profissional(id),
 pix text not null, cpf text not null, endereco text not null, versao integer not null
);
alter table privado.ficha_profissional enable row level security;
revoke all on privado.ficha_profissional from public,anon,authenticated,service_role;
create or replace function api.ficha_restrita(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform privado.autorizar(array['diretoria']::public.papel_usuario[],true);
 return (select jsonb_build_object('pix',f.pix,'cpf',f.cpf,'endereco',f.endereco,'versao',f.versao)
 from privado.ficha_profissional f join public.profissional p on p.id=f.profissional_id
 where p.id=p_id and p.funcao in ('enfermeira_obstetrica','enfermeira_neonatal'));
end $$;
create or replace function api.guardar_ficha_restrita(p_id uuid,p_pix text,p_cpf text,p_endereco text,p_versao integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform privado.autorizar(array['diretoria']::public.papel_usuario[],true);
 if (length(btrim(p_pix)) between 1 and 128 and length(btrim(p_endereco)) between 1 and 500
 and p_cpf ~ '^[0-9]{11}$' and p_cpf <> repeat(left(p_cpf,1),11) and privado.cpf_valido(p_cpf) and p_versao>=0) is not true then
 raise invalid_parameter_value using message='Dados inválidos';end if;
 perform 1 from public.profissional where id=p_id and funcao in ('enfermeira_obstetrica','enfermeira_neonatal') for update;
 if not found then raise invalid_parameter_value;end if;
 if p_versao=0 then
 insert into privado.ficha_profissional values(p_id,btrim(p_pix),p_cpf,btrim(p_endereco),1) on conflict do nothing;
 else
 update privado.ficha_profissional set pix=btrim(p_pix),cpf=p_cpf,endereco=btrim(p_endereco),versao=versao+1
 where profissional_id=p_id and versao=p_versao;
 end if;
 if not found then raise serialization_failure using message='Recarregue a ficha';end if;
end $$;
revoke all on function api.ficha_restrita(uuid),api.guardar_ficha_restrita(uuid,text,text,text,integer) from public,anon,service_role;
grant execute on function api.ficha_restrita(uuid),api.guardar_ficha_restrita(uuid,text,text,text,integer) to authenticated;
commit;
