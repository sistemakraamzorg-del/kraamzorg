-- =============================================================================
-- 0141_chegada_so_com_contrato_pago.sql · ata 17/12, item 21
--
-- api.registrar_chegada iniciava a visita mesmo sem contrato assinado e sem
-- pagamento (p0-1812/LEIA-ME.md: as quatro combinações iniciavam). Agora:
--   1. privado.chegada_liberada(acompanhamento): o contrato DO acompanhamento,
--      da MESMA família, está assinado e tem ao menos uma cobrança paga; ou a
--      coordenação/diretoria liberou à mão.
--   2. api.registrar_chegada recusa "equipe:aguardando_liberacao" antes de
--      qualquer transição (a visita fica como estava; a chegada já registrada
--      continua idempotente). Vale também para a fila do aparelho.
--   3. api.transicionar('visita', id, 'iniciada') pela enfermeira passa pela
--      mesma trava (sem isso ela pulava o registrar_chegada). Coordenação e
--      diretoria seguem iniciando pela máquina sem a trava.
--   4. api.liberar_chegada(acompanhamento, justificativa): coordenação ou
--      diretoria em AAL2, justificativa de 10 a 500 caracteres, guardada em
--      privado.chegada_liberacao com autor e hora. Só acompanhamento
--      aguardando ou ativo. Uma por acompanhamento; repetir não duplica. O log
--      de auditoria registra o fato sem o texto.
-- O corpo de registrar_chegada é o da 0022 (única definição) com a trava; o de
-- api.transicionar é o da 0019 (última definição; md5 do prosrc conferido com
-- produção em 17/12) com a trava.
-- Volta: supabase/voltas/0141_volta.sql.
-- =============================================================================
begin;

create table privado.chegada_liberacao (
  acompanhamento_id uuid primary key references public.acompanhamento(id),
  justificativa     text not null check (pg_catalog.length(pg_catalog.btrim(justificativa)) between 10 and 500),
  autor             uuid not null references public.perfil(id),
  liberada_em       timestamptz not null default now()
);
alter table privado.chegada_liberacao enable row level security;
revoke all on privado.chegada_liberacao from public, anon, authenticated, service_role;
comment on table privado.chegada_liberacao is '[0141, ata 17/12 item 21] Liberação manual da chegada sem contrato assinado e pagamento conferidos: quem liberou, quando e por quê. Sem acesso direto.';

create function privado.chegada_liberada(p_acompanhamento uuid) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select exists (
           select 1
             from public.acompanhamento a
             join public.contrato k on k.id = a.contrato_id and k.familia_id = a.familia_id
            where a.id = p_acompanhamento
              and k.status = 'assinado'
              and exists (select 1 from public.cobranca c where c.contrato_id = k.id and c.status = 'paga'))
      or exists (select 1 from privado.chegada_liberacao l where l.acompanhamento_id = p_acompanhamento)
$$;
revoke all on function privado.chegada_liberada(uuid) from public, anon, authenticated, service_role;
comment on function privado.chegada_liberada(uuid) is '[0141] Verdadeiro quando o contrato do acompanhamento (mesma família) está assinado e tem cobrança paga, ou quando há liberação manual. Sem grant.';

create or replace function api.registrar_chegada(
  visita_id           uuid,
  quando              timestamptz default null,
  via_sincronizacao   boolean default false
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_v       public.visita;
  v_quando  timestamptz;
  v_versao  integer;
begin
  perform privado.autorizar(array['enfermeira']::public.papel_usuario[], true);
  perform pg_catalog.set_config('app.origem',
    case when coalesce(registrar_chegada.via_sincronizacao, false) then 'sync' else 'app' end, true);

  v_v := privado.visita_do_portal(registrar_chegada.visita_id);

  if v_v.checkin_em is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'ja_registrada', true,
      'checkin_em', v_v.checkin_em, 'estado', v_v.estado, 'versao', v_v.versao);
  end if;
  if v_v.estado not in ('agendada', 'confirmada', 'a_caminho') then
    perform privado.equipe_recusar('estado_nao_permite_chegada', v_v.estado::text);
  end if;
  -- [0141] contrato assinado e pago da mesma família, ou liberação manual
  if not privado.chegada_liberada(v_v.acompanhamento_id) then
    perform privado.equipe_recusar('aguardando_liberacao');
  end if;

  v_quando := privado.horario_do_registro(registrar_chegada.quando, v_v.data);

  if v_v.estado = 'agendada' then
    perform privado.transicionar('visita', v_v.id, 'confirmada');
  end if;
  if v_v.estado in ('agendada', 'confirmada') then
    perform privado.transicionar('visita', v_v.id, 'a_caminho');
  end if;
  perform privado.transicionar('visita', v_v.id, 'iniciada');

  update public.visita v set checkin_em = v_quando where v.id = v_v.id;

  select v.versao into v_versao from public.visita v where v.id = v_v.id;
  perform privado.equipe_log('visita_chegada', 'visita', v_v.id::text, null,
    pg_catalog.jsonb_build_object('checkin_em', v_quando));

  return pg_catalog.jsonb_build_object('ok', true, 'ja_registrada', false,
    'checkin_em', v_quando, 'estado', 'iniciada', 'versao', v_versao);
end;
$$;
comment on function api.registrar_chegada(uuid, timestamptz, boolean) is '[P38 item 1; 0141] Grava a chegada da enfermeira na visita (hora do aparelho quando sem sinal) e leva o estado a iniciada, passo a passo pela máquina do PRD 7.3. Só a própria visita de família atribuída, no dia dela. [0141] Só com contrato assinado e cobrança paga da mesma família, ou liberação manual (api.liberar_chegada); senão equipe:aguardando_liberacao. Idempotente. AAL2.';

-- --- api.transicionar: corpo da 0019 com a trava para iniciada -----------------
create or replace function api.transicionar(maquina text, entidade_id uuid, para text, motivo text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_maquina privado.maquina_estado;
  v_familia uuid;
  v_propria boolean;
  v_acompanhamento uuid;
begin
  begin
    v_maquina := transicionar.maquina::privado.maquina_estado;
  exception
    when invalid_text_representation then
      raise exception 'api.transicionar: máquina desconhecida: %', transicionar.maquina
        using errcode = '22023';
  end;

  if v_maquina = 'p2' and transicionar.para in ('contrato_gerado', 'aguardando_assinatura', 'assinado',
                                                 'cobranca_gerada', 'pagamento_confirmado') then
    -- [0019] esses estágios andam junto com o documento e o pagamento de
    -- verdade (funções de contrato e cobrança), nunca por clique.
    raise exception 'venda:estagio_so_pelo_fluxo o estágio % só muda junto com o contrato e o pagamento', transicionar.para
      using errcode = '42501';
  end if;

  case v_maquina
    when 'p1' then
      perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], false);
    when 'p2' then
      perform privado.autorizar(array['comercial', 'financeiro', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
    when 'p4' then
      perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
    else
      perform privado.autorizar(array['enfermeira', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
      if not (privado.tem_papel('coordenacao') or privado.tem_papel('diretoria')) then
        if v_maquina = 'acompanhamento' then
          select a.familia_id, true
            into v_familia, v_propria
          from public.acompanhamento a
          where a.id = transicionar.entidade_id;
        else
          select a.familia_id,
                 exists (select 1 from public.profissional pr
                         where pr.id = v.profissional_id and pr.usuario_id = auth.uid() and pr.ativa),
                 a.id
            into v_familia, v_propria, v_acompanhamento
          from public.visita v
          join public.acompanhamento a on a.id = v.acompanhamento_id
          where v.id = transicionar.entidade_id;
        end if;

        if v_familia is null
           or not coalesce(v_propria, false)
           or not exists (select 1 from privado.familias_atribuidas() as f(id) where f.id = v_familia) then
          raise exception 'api.transicionar: família ou visita não atribuída a esta profissional (PRD 13)'
            using errcode = '42501';
        end if;
        -- [0141] iniciar a visita pela máquina tem a mesma trava da chegada
        if v_maquina = 'visita' and transicionar.para = 'iniciada'
           and not privado.chegada_liberada(v_acompanhamento) then
          perform privado.equipe_recusar('aguardando_liberacao');
        end if;
      end if;
  end case;

  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  return privado.transicionar(v_maquina, transicionar.entidade_id, transicionar.para, transicionar.motivo);
end;
$$;
comment on function api.transicionar(text, uuid, text, text) is 'Wrapper do app para privado.transicionar (PRD 7): confere papel, AAL e, para a enfermeira, família atribuída e visita própria; a transição e o papel_minimo são conferidos por privado.transicionar. [0019] Recusa mover o P2 para contrato_gerado, aguardando_assinatura, assinado, cobranca_gerada e pagamento_confirmado: esses estágios só andam pelas funções de contrato e cobrança. [0141] A enfermeira só leva a visita a iniciada com contrato assinado e cobrança paga da mesma família ou liberação manual; senão equipe:aguardando_liberacao. ADR 0002 seção 5.';

create function api.liberar_chegada(acompanhamento_id uuid, justificativa text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_texto text := pg_catalog.btrim(coalesce(liberar_chegada.justificativa, ''));
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if pg_catalog.length(v_texto) not between 10 and 500 then
    perform privado.equipe_recusar('justificativa_obrigatoria');
  end if;
  perform 1 from public.acompanhamento a
   where a.id = liberar_chegada.acompanhamento_id
     and a.estado in ('aguardando', 'ativo');
  if not found then
    perform privado.equipe_recusar('acompanhamento_inexistente');
  end if;
  insert into privado.chegada_liberacao (acompanhamento_id, justificativa, autor)
  values (liberar_chegada.acompanhamento_id, v_texto, auth.uid())
  on conflict on constraint chegada_liberacao_pkey do nothing;
  if not found then
    return pg_catalog.jsonb_build_object('ok', true, 'ja_liberada', true);
  end if;
  perform privado.equipe_log('chegada_liberada', 'acompanhamento', liberar_chegada.acompanhamento_id::text, null,
    pg_catalog.jsonb_build_object('justificativa_registrada', true));
  return pg_catalog.jsonb_build_object('ok', true, 'ja_liberada', false);
end;
$$;
revoke execute on function api.liberar_chegada(uuid, text) from public, anon, service_role;
grant execute on function api.liberar_chegada(uuid, text) to authenticated;
comment on function api.liberar_chegada(uuid, text) is '[0141, ata 17/12 item 21] Libera a chegada de um acompanhamento (aguardando ou ativo) sem contrato assinado e pagamento conferidos. Coordenação ou diretoria, AAL2, justificativa de 10 a 500 caracteres (guardada em privado.chegada_liberacao; o log não copia o texto). Idempotente.';

commit;
