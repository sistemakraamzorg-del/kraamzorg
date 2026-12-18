-- Volta da 0141_chegada_so_com_contrato_pago.sql: registrar_chegada volta ao
-- corpo da 0022 (sem trava) e a liberação manual sai. As liberações já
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

drop function api.liberar_chegada(uuid, text);
drop function privado.chegada_liberada(uuid);
alter table privado.chegada_liberacao rename to chegada_liberacao_0141;

commit;
