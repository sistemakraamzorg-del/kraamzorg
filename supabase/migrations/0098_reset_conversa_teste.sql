-- =============================================================================
-- 0098_reset_conversa_teste.sql · [R9] Reset de conversa de teste
--
-- Em homologação a equipe testa a Isadora sempre do mesmo número, e o
-- histórico antigo influencia as respostas novas (ex.: cumprimento repetido).
-- O reset não apaga nada: a conversa ganha `historico_desde`, e a Isadora e o
-- classificador passam a ler só as mensagens registradas depois dessa hora.
-- As mensagens antigas continuam no banco e no CRM.
--
-- Só vale com parametro.agente_modo = 'teste' e para número de
-- agente_whitelist. Sem grant: roda só pelo SQL Editor do Supabase.
-- Pausa e humano_comercial não mudam: continuam saindo só por
-- "Devolver à Isadora" (privado.retomar_agente).
-- =============================================================================

alter table public.conversa add column historico_desde timestamptz;
comment on column public.conversa.historico_desde is '[0098] Reset de teste: a Isadora só lê mensagens registradas a partir daqui. Nulo: todo o histórico. Nada é apagado.';

create or replace function privado.resetar_conversa_teste(p_telefone text) returns integer
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_tel text := privado.telefone_normalizado(p_telefone);
  v_n   integer;
begin
  if coalesce(privado.agente_parametro('agente_modo') #>> '{}', '') <> 'teste' then
    raise exception 'resetar_conversa_teste: só em agente_modo teste' using errcode = '42501';
  end if;
  if v_tel is null or not exists (
       select 1 from privado.agente_lista_telefones('agente_whitelist') t(n) where t.n = v_tel) then
    raise exception 'resetar_conversa_teste: número fora de agente_whitelist' using errcode = '42501';
  end if;
  update public.conversa c
     set historico_desde = pg_catalog.now()
   where privado.telefone_normalizado(c.telefone_e164) = v_tel;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
comment on function privado.resetar_conversa_teste(text) is '[0098] Reset de teste: marca historico_desde = now() nas conversas do número (modo teste e agente_whitelist). Devolve quantas conversas mudaram. Sem grant.';
revoke execute on function privado.resetar_conversa_teste(text) from public, anon, authenticated, service_role;

-- contexto_conversa (0013) com o filtro de historico_desde. Resto igual.
create or replace function agente.contexto_conversa(conversa_id uuid, limite integer) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c         public.conversa;
  v_mensagens jsonb;
  v_posicao   integer;
begin
  perform privado.agente_contexto();
  if contexto_conversa.limite is null or contexto_conversa.limite < 1 then
    raise exception 'contexto_conversa: limite precisa ser positivo' using errcode = '22023';
  end if;
  select c.* into v_c from public.conversa c where c.id = contexto_conversa.conversa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;

  with ultimas as (
    select m.direcao, m.enviado_por, m.tipo, m.conteudo, m.transcricao, m.enviada_em, m.criado_em
    from public.mensagem m
    where m.conversa_id = v_c.id
      and (v_c.historico_desde is null or m.criado_em >= v_c.historico_desde)
    order by m.enviada_em desc, m.criado_em desc
    limit contexto_conversa.limite
  ),
  ordenadas as (
    select u.*, pg_catalog.row_number() over (order by u.enviada_em, u.criado_em) - 1 as posicao
    from ultimas u
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'de', case when o.direcao = 'entrada' then 'familia'
                      when o.enviado_por = 'ia' then 'isadora'
                      when o.enviado_por = 'humano' then 'equipe'
                      else 'sistema' end,
           'texto', coalesce(nullif(pg_catalog.btrim(o.conteudo), ''), o.transcricao),
           'tipo', o.tipo,
           'em', o.enviada_em) order by o.posicao), '[]'::jsonb),
         coalesce(max(o.posicao) filter (where o.direcao = 'saida'), -1)
    into v_mensagens, v_posicao
  from ordenadas o;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'mensagens', v_mensagens,
    'iniciada_por', v_c.iniciada_por,
    'classificacao', v_c.classificacao,
    'posicao_ultima_resposta', v_posicao);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
