begin;
create table privado.kz_aprovacao(doc uuid references public.relatorio_medico, versao int, resumo bytea not null, revisora uuid not null, instante timestamptz default now(),primary key(doc,versao));
create table privado.kz_prova(registro uuid unique not null default gen_random_uuid(),revogada_por uuid references public.perfil,prova text primary key,doc uuid,versao int,resumo bytea not null,papel text not null,destino uuid not null,telefone bytea not null,autor uuid not null,instante timestamptz default now(),revogada timestamptz,foreign key(doc,versao) references privado.kz_aprovacao);
create unique index kz_uma_ativa on privado.kz_prova(doc,versao,papel,destino,telefone) where revogada is null;
alter table privado.kz_aprovacao enable row level security;
alter table privado.kz_prova enable row level security;
revoke all on privado.kz_aprovacao,privado.kz_prova from public,anon,authenticated,service_role;
alter table privado.kz_prova add column vinculo text, add column motivo_revogacao text;
create function privado.kz_invalidar_vinculo() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update privado.kz_prova set revogada=clock_timestamp(), motivo_revogacao='mudanca_vinculo'
 where papel='família' and destino=old.id and revogada is null;
 return new;
end$$;
revoke all on function privado.kz_invalidar_vinculo() from public,anon,authenticated,service_role;
create trigger kz_mudanca_vinculo after update on public.pessoa
 for each row when (old.papel is distinct from new.papel or old.familia_id is distinct from new.familia_id or old.telefone_e164 is distinct from new.telefone_e164)
 execute function privado.kz_invalidar_vinculo();
create function api.kz_aprovar130(p_relatorio_id uuid,p_versao_base integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.relatorio_medico;
begin
 perform privado.kz_revisora();
 select * into strict r from public.relatorio_medico where id=p_relatorio_id for update;
 if r.status<>'em_revisao' or r.edicao is distinct from p_versao_base or r.erros_validacao is distinct from '[]'::jsonb or
 r.conteudo#>>'{dados,formato}' is distinct from 'texto_livre' or coalesce(btrim(r.conteudo#>>'{dados,texto}'),'')='' or
 exists(select 1 from public.profissional where id=r.profissional_id and usuario_id=auth.uid()) then raise serialization_failure;end if;
 perform set_config('app.origem','app',true);
 update public.relatorio_medico set status='aprovado',aprovado_por=auth.uid(),aprovado_em=now(),destinatarios='[]'::jsonb where id=r.id returning * into r;
 insert into privado.kz_aprovacao(doc,versao,resumo,revisora) values(r.id,r.edicao,sha256(convert_to(r.conteudo::text,'UTF8')),auth.uid());
 perform privado.venda_log('evolucao_aprovada','relatorio_medico',r.id::text,null,jsonb_build_object('tipo',r.tipo));
 return jsonb_build_object('id',r.id,'status',r.status);
end$$;
create function api.kz_destinos(d uuid,v int,alvo uuid default null,p text default null,referencia text default null,selo text default null,revogar uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.relatorio_medico;f uuid;x record;res jsonb:='[]';h bytea;token text;ativa uuid;ambiguo boolean;gravou boolean:=false;
begin
 perform privado.kz_revisora();
 select * into strict r from public.relatorio_medico where id=d and edicao=v and status='aprovado' for update;
 h:=sha256(convert_to(r.conteudo::text,'UTF8'));
 if not exists(select from privado.kz_aprovacao a where a.doc=d and a.versao=v and a.resumo=h and a.revisora=auth.uid()) then raise insufficient_privilege;end if;
 select familia_id into strict f from public.acompanhamento where id=r.acompanhamento_id;
 if alvo is not null and p='família' then
   perform 1 from public.pessoa where id=alvo and familia_id=f for share;
   if not found then raise serialization_failure;end if;
 end if;
 for x in select id,'família' as papel,telefone_e164 as tel,
 case papel when 'mae' then 'mãe' when 'responsavel' then 'responsável' when 'parceiro' then 'parceiro' end as vinculo from public.pessoa where familia_id=f and papel in ('mae','responsavel','parceiro')
 union all select id,especialidade::text,telefone_e164,null::text from public.medico where familia_id=f and especialidade::text=case r.tipo when 'puerperal' then 'obstetra' when 'neonatal' then 'pediatra' end
 loop
 if x.tel is null or x.tel!~ '^\+[1-9][0-9]{7,14}$' then continue;end if;
 token:=encode(sha256(convert_to(jsonb_build_array(d,v,h,x.papel,x.id,x.vinculo,x.tel)::text,'UTF8')),'hex');
 select a.registro into ativa from privado.kz_prova a
 where a.doc=d and a.versao=v and a.resumo=h and a.papel=x.papel and a.destino=x.id and a.vinculo is not distinct from x.vinculo
 and a.telefone=sha256(convert_to(x.tel,'UTF8')) and a.revogada is null;
 ambiguo:=x.papel='família' and exists(
     select 1 from public.pessoa outra join public.pessoa atual on atual.id=x.id
      where outra.familia_id=f and outra.papel=atual.papel and outra.id<>x.id
      and outra.telefone_e164 ~ '^\+[1-9][0-9]{7,14}$' and right(outra.telefone_e164,4)=right(x.tel,4)
   ) or
 x.papel<>'família' and exists(
     select 1 from public.medico outro where outro.familia_id=f and outro.especialidade::text=x.papel
      and outro.id<>x.id and outro.telefone_e164 ~ '^\+[1-9][0-9]{7,14}$'
      and right(outro.telefone_e164,4)=right(x.tel,4)
   ) ;
 if x.id=alvo and p=x.papel and selo=token then
   if ambiguo and revogar is null then raise serialization_failure;end if;
   if revogar is not null and referencia is null and ativa=revogar then
     update privado.kz_prova set revogada=clock_timestamp(),revogada_por=auth.uid(),motivo_revogacao='manual'
     where registro=ativa and revogada is null;
     gravou:=found;
     ativa:=null;
   elsif revogar is null and ativa is null and referencia ~ '^[A-Za-z0-9_-]{6,100}$' then
     insert into privado.kz_prova(prova,doc,versao,resumo,papel,destino,telefone,autor,vinculo)
     values(lower(referencia),d,v,h,p,alvo,sha256(convert_to(x.tel,'UTF8')),auth.uid(),x.vinculo) returning registro into ativa;
     gravou:=true;
   end if;
 end if;
 res:=res||jsonb_build_object('id',x.id,'papel',x.papel,'vinculo',x.vinculo,'final',right(x.tel,4),'selo',token,'ambigua',ambiguo,'valida',ativa is not null and not ambiguo,'registro',ativa);
 end loop;
 if (alvo is not null or revogar is not null or referencia is not null) and not gravou then raise serialization_failure;end if;
 return res;
end$$;

create function api.kz_pre_envio(d uuid,v int,alvo uuid,p text,selo text,registro uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 return exists(select from jsonb_array_elements(api.kz_destinos(d,v)) y
 where y->>'id'=alvo::text and y->>'papel'=p and y->>'selo'=selo and y->>'registro'=registro::text and y->>'valida'='true');
end$$;
alter table public.pessoa disable trigger kz_mudanca_vinculo;

create table privado.kz_config130(alerta boolean primary key check(alerta));
alter table privado.kz_config130 enable row level security;
revoke all on privado.kz_config130 from public,anon,authenticated,service_role;
create function privado.kz_alerta130() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hoje        date := privado.op_hoje();
  v_limite      numeric := privado.venda_numero('prenatal_semanas_alerta');
  v_rec         record;
  v_exec uuid;
  v_retomada boolean;
  v_pedido bigint;
  v_avaliadas   integer := 0;
  v_notificadas integer := 0;
  v_whatsapp    integer := 0;
  v_modelo      text;
  v_telefone    text;
  v_ig          text;
  v_corpo       text;
  c_titulo text;
begin
  if not exists(select from privado.kz_config130 where alerta) then return '{"ativa":false}'::jsonb;end if;
  if not coalesce((select a.ativa from public.automacao a where a.id = 'alerta_34s'), false) then
    return pg_catalog.jsonb_build_object('ativa', false);
  end if;
  if v_limite is null then
    return pg_catalog.jsonb_build_object('ativa', true, 'parametro_ausente', 'prenatal_semanas_alerta');
  end if;

  -- [0073] D-10 ajustada: o texto que pede o agendamento mora em mensagem_modelo
  -- e só sai depois de aprovado (C-43); o telefone é o da coordenadora
  -- (parametro.coordenacao_clinica_telefone). Sem um dos dois, o aviso continua
  -- no app e no aparelho, com o texto de antes, e nada vai ao WhatsApp.
  select m.texto into v_modelo from public.mensagem_modelo m
   where m.chave = 'alerta_34s' and m.status = 'aprovado';
  v_telefone := nullif(pg_catalog.btrim(coalesce(privado.venda_parametro('coordenacao_clinica_telefone') #>> '{}', '')), '');

  for v_rec in
    select distinct f.id as familia_id, f.dpp, plano.gemelar,
           (select cp.status::text from public.consulta_prenatal cp
             where cp.familia_id = f.id and cp.status in ('pendente', 'agendada', 'realizada')) as prenatal
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    -- Um registro de família por gestação (0002). DPP corrigida não cria nova chave.
    join lateral (
      select bool_and(p.gemelar) as gemelar
      from public.contrato c
      join public.pacote_versao pv on pv.id = c.pacote_versao_id
      join public.pacote p on p.id = pv.pacote_id
      where c.familia_id = f.id and c.status = 'assinado'
      having count(distinct p.gemelar) = 1
    ) plano on true
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2::text in ('pagamento_confirmado', 'nota_fiscal_emitida', 'aguardando_consulta_prenatal',
                                 'consulta_prenatal_agendada', 'consulta_realizada', 'enfermeira_designada',
                                 'aguardando_nascimento')
      and (v_hoje - (f.dpp - 280)) >= (case when plano.gemelar then 32 else v_limite::integer end) * 7
      and not exists (select 1 from public.automacao_execucao e
                        where e.automacao_id = 'alerta_34s' and e.familia_id = f.id and (e.status <> 'falhou' or e.payload->>'whatsapp' is distinct from 'pendente'))
    order by f.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('alerta_34s:' || v_rec.familia_id::text, 0));
    -- Releitura após o lock. Histórico anterior sem marca explícita nunca é reenviado.
    if exists (select from public.automacao_execucao e where e.automacao_id='alerta_34s'
      and e.familia_id=v_rec.familia_id and (e.status <> 'falhou' or e.payload->>'whatsapp' is distinct from 'pendente')) then
      continue;
    end if;
    select id into v_exec from public.automacao_execucao
      where automacao_id='alerta_34s' and familia_id=v_rec.familia_id
        and status='falhou' and payload->>'whatsapp'='pendente' for update;
    v_retomada := found;
    v_pedido := null;
    c_titulo := 'Uma família chegou às ' || (case when v_rec.gemelar then 32 else v_limite::integer end)::text || ' semanas';
    v_avaliadas := v_avaliadas + 1;
    if v_retomada then
      -- 0009 exige agendada. Passagem transitória dentro desta transação e com lock.
      update public.automacao_execucao set status='agendada', erro=null where id=v_exec;
      if not privado.pode_executar(v_rec.familia_id,'alerta_34s',v_exec) then continue; end if;
    else
      v_exec := privado.op_iniciar_automacao('alerta_34s', v_rec.familia_id, true);
    end if;
    if v_exec is null then
      continue;
    end if;

    v_ig := (public.ig(v_rec.dpp, v_hoje)).texto;
    -- Só pede o agendamento a quem ainda não agendou. O texto não leva nome
    -- de família nem dado clínico; quem abre o link vê a ficha. [0073] Sem
    -- "falta a titular": antes do nascimento não há titular (D-25).
    if v_modelo is not null and coalesce(v_rec.prenatal, 'pendente') = 'pendente' then
      v_corpo := pg_catalog.replace(pg_catalog.replace(v_modelo, '{ig}', v_ig), '{link_ficha}',
                   pg_catalog.replace(coalesce(privado.venda_parametro('link_ficha_modelo') #>> '{}', ''),
                                      '{familia_id}', v_rec.familia_id::text));
      if v_telefone is not null then
        v_pedido := privado.whatsapp_interno_enviar(v_telefone, c_titulo, v_corpo);
      end if;
      if v_pedido is not null then
        v_whatsapp := v_whatsapp + 1;
      end if;
    else
      v_corpo := 'Gestação com ' || v_ig || '. ' || case v_rec.prenatal
                   when 'realizada' then 'A consulta pré-natal já foi feita.'
                   when 'agendada' then 'A consulta pré-natal já está agendada.'
                   else 'A consulta pré-natal ainda não foi feita.' end;
    end if;

    -- Sem confirmação de aceite, não concluir nem expor ao executor genérico de agendadas.
    if coalesce(v_rec.prenatal,'pendente')='pendente' then
      update public.automacao_execucao
         set status='falhou', executada_em=null,
             erro=case when v_pedido is null then 'pendente_antes_da_fila' else 'conferir_aceite' end,
             payload=coalesce(payload,'{}'::jsonb) || pg_catalog.jsonb_build_object(
               'whatsapp',case when v_pedido is null then 'pendente' else 'conferencia' end,
               'pedido',v_pedido)
       where id=v_exec;
    elsif v_retomada then
      update public.automacao_execucao set status='cancelada',erro=null,
        payload=payload || '{"whatsapp":"dispensado"}'::jsonb where id=v_exec;
    end if;
    if v_retomada then continue; end if;
    insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
    values ('coordenacao', 'normal', c_titulo, v_corpo,
            '/familias/' || v_rec.familia_id::text,
            array['app', 'push']);
    v_notificadas := v_notificadas + 1;
  end loop;

  return pg_catalog.jsonb_build_object('ativa', true, 'familias_avaliadas', v_avaliadas, 'notificadas', v_notificadas,
                                       'whatsapp_coordenadora', v_whatsapp);
end;
$$;
-- Apenas operador privilegiado com resultado inequívoco. Nunca chamar por timeout.
create function privado.conferir_aviso5(exec_id uuid, requisicao bigint, aceito boolean)
returns boolean language plpgsql set search_path='' as $$
begin
  if aceito is null then return false; end if;
  update public.automacao_execucao
     set payload = (payload - 'pedido') || pg_catalog.jsonb_build_object(
           'whatsapp', case when aceito then 'aceito' else 'pendente' end,
           'ultimo_pedido', requisicao),
         status = case when aceito then 'executada'::public.status_execucao else 'falhou'::public.status_execucao end,
         executada_em = case when aceito then pg_catalog.clock_timestamp() end,
         erro = case when not aceito then 'recusa_confirmada' end
   where id=exec_id and automacao_id='alerta_34s' and status='falhou'
     and payload->>'whatsapp'='conferencia' and payload->>'pedido'=requisicao::text;
  return found;
end $$;
revoke execute on function privado.conferir_aviso5(uuid,bigint,boolean) from public,anon,authenticated,service_role;
revoke all on function api.kz_aprovar130(uuid,int),api.kz_destinos(uuid,int,uuid,text,text,text,uuid),api.kz_pre_envio(uuid,int,uuid,text,text,uuid),privado.kz_alerta130(),privado.conferir_aviso5(uuid,bigint,boolean) from public,anon,authenticated,service_role;
commit;
