-- Volta da 0141_chegada_so_com_contrato_pago.sql: registrar_chegada volta ao
-- corpo da 0022 e api.transicionar ao da 0019 (sem trava), e a liberação
-- manual sai. As liberações já
-- registradas ficam guardadas em privado.chegada_liberacao_0141 (nada apagado).
begin;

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
comment on function api.registrar_chegada(uuid, timestamptz, boolean) is '[P38 item 1] Grava a chegada da enfermeira na visita (hora do aparelho quando sem sinal) e leva o estado a iniciada, passo a passo pela máquina do PRD 7.3. Só a própria visita de família atribuída, no dia dela. Idempotente. O estado calculado da profissional passa a em_visita. AAL2.';

-- api.transicionar: corpo da 0019, sem a trava para iniciada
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
                         where pr.id = v.profissional_id and pr.usuario_id = auth.uid() and pr.ativa)
            into v_familia, v_propria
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
      end if;
  end case;

  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  return privado.transicionar(v_maquina, transicionar.entidade_id, transicionar.para, transicionar.motivo);
end;
$$;
comment on function api.transicionar(text, uuid, text, text) is 'Wrapper do app para privado.transicionar (PRD 7): confere papel, AAL e, para a enfermeira, família atribuída e visita própria; a transição e o papel_minimo são conferidos por privado.transicionar. [0019] Recusa mover o P2 para contrato_gerado, aguardando_assinatura, assinado, cobranca_gerada e pagamento_confirmado: esses estágios só andam pelas funções de contrato e cobrança. ADR 0002 seção 5.';

drop function api.liberar_chegada(uuid, text);
drop function privado.chegada_liberada(uuid);
alter table privado.chegada_liberacao rename to chegada_liberacao_0141;
-- o índice da chave também muda de nome, senão reaplicar a 0141 cria
-- chegada_liberacao_pkey1 e o on conflict de liberar_chegada quebra
alter index privado.chegada_liberacao_pkey rename to chegada_liberacao_0141_pkey;

commit;
