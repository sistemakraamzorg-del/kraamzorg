-- Volta da 0161_importar_cliente_legado.sql: api.importar_cliente_legado sai e
-- privado.pode_executar volta ao corpo da 0009 (sem a flag de DPP).
-- ATENÇÃO: com isso as famílias importadas passam a receber as regras de DPP.
-- As colunas contrato.assinado_fora_do_sistema, familia.automacoes_dpp_ativas
-- e automacao.usa_dpp ficam (nada apagado); as famílias importadas continuam
-- no banco.
begin;

drop function if exists api.importar_cliente_legado(text, text, date, text);

create or replace function privado.pode_executar(familia_id uuid, automacao_id text, execucao_id uuid default null)
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_categoria public.categoria_automacao;
  v_estado    public.estado_sensivel;
  v_vigente   uuid;
  v_exec      public.automacao_execucao;
begin
  if pode_executar.automacao_id is null then
    raise exception 'pode_executar: automacao_id é obrigatório'
      using errcode = '22023';
  end if;

  select a.categoria into v_categoria
  from public.automacao a
  where a.id = pode_executar.automacao_id;
  if not found then
    raise exception 'pode_executar: automação % não existe', pode_executar.automacao_id
      using errcode = 'P0002';
  end if;

  if pode_executar.execucao_id is not null then
    select e.* into v_exec
    from public.automacao_execucao e
    where e.id = pode_executar.execucao_id
    for update;
    if not found then
      raise exception 'pode_executar: execução % não existe', pode_executar.execucao_id
        using errcode = 'P0002';
    end if;
    if v_exec.automacao_id <> pode_executar.automacao_id
       or v_exec.familia_id is distinct from pode_executar.familia_id then
      raise exception 'pode_executar: a execução % não é desta automação e família', pode_executar.execucao_id
        using errcode = '22023';
    end if;
    if v_exec.status <> 'agendada' then
      return false;
    end if;
  end if;

  if pode_executar.familia_id is null then
    return true;
  end if;

  select f.estado_sensivel into v_estado
  from public.familia f
  where f.id = pode_executar.familia_id
  for share;
  if not found then
    raise exception 'pode_executar: família % não existe', pode_executar.familia_id
      using errcode = 'P0002';
  end if;

  -- família mesclada: vale o estado mais restritivo entre ela e a que ficou
  v_vigente := privado.familia_vigente(pode_executar.familia_id);
  if v_vigente is distinct from pode_executar.familia_id then
    select greatest(v_estado, f.estado_sensivel) into v_estado
    from public.familia f
    where f.id = v_vigente
    for share;
  end if;

  if privado.freio_permite(v_categoria, v_estado) then
    return true;
  end if;

  -- aborto pelo freio: fica registrado, com o estado no motivo (PRD 8.2)
  if pode_executar.execucao_id is not null then
    update public.automacao_execucao e
       set status = 'abortada_freio',
           motivo_aborto = v_estado::text
     where e.id = pode_executar.execucao_id;
  else
    insert into public.automacao_execucao (automacao_id, familia_id, agendada_para, status, motivo_aborto)
    values (pode_executar.automacao_id, pode_executar.familia_id, pg_catalog.clock_timestamp(),
            'abortada_freio', v_estado::text);
  end if;

  return false;
end;
$$;
revoke execute on function privado.pode_executar(uuid, text, uuid) from public, anon, authenticated, service_role;

commit;
