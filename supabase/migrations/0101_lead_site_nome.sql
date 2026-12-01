-- =============================================================================
-- 0101 · Nome do formulário do site na primeira mensagem da Isadora (revisão
-- de segurança da 0100, D-37)
--
-- O nome vem de um formulário público e o telefone também: sem filtro, quem
-- preenchesse "https://..." no nome faria o número oficial mandar um link a
-- um terceiro. Agora o primeiro nome só entra no texto quando é só letras
-- (com apóstrofo ou hífen), de 2 a 30. A rota /api/webhooks/site também
-- recusa nome com link, número, e-mail ou barra.
-- =============================================================================

create or replace function agente.leads_site_devidos() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg     jsonb := privado.venda_parametro('site_lead');
  v_espera  integer := coalesce((v_cfg ->> 'minutos_espera')::integer, 30);
  v_dias    integer := coalesce((v_cfg ->> 'dias_sem_repetir')::integer, 30);
  v_teto    integer := coalesce((v_cfg ->> 'teto_diario')::integer, 0);
  v_reserva integer := coalesce((v_cfg ->> 'reserva_minutos')::integer, 15);
  v_modelo  public.mensagem_modelo;
  v_usados  integer;
  v_l       privado.site_lead;
  v_c       public.conversa;
  v_f       public.familia;
  v_nome    text;
  v_itens   jsonb := '[]'::jsonb;
begin
  perform privado.agente_contexto();

  -- envio que parou no meio: nunca reenvia, vira tarefa
  for v_l in
    select l.* from privado.site_lead l
    where l.estado = 'enviando' and l.reservada_em < pg_catalog.now() - pg_catalog.make_interval(mins => v_reserva)
    for update skip locked
  loop
    perform privado.site_lead_tarefa(v_l.id, 'envio_sem_registro');
  end loop;

  -- a família escreveu depois do formulário: a conversa segue com a Isadora
  update privado.site_lead l
     set estado = 'respondeu', fechada_em = pg_catalog.now(), motivo = 'familia_escreveu'
    from public.conversa c
   where c.id = l.conversa_id and l.estado = 'aguardando' and c.ultima_entrada_em is not null;

  select m.* into v_modelo from public.mensagem_modelo m where m.chave = 'isadora_lead_site';
  select pg_catalog.count(*) into v_usados
  from privado.site_lead l
  where l.estado in ('enviando', 'enviada')
    and (l.reservada_em at time zone 'America/Sao_Paulo')::date = privado.agente_hoje();

  for v_l in
    select l.* from privado.site_lead l
    where l.estado = 'aguardando' and l.criado_em <= pg_catalog.now() - pg_catalog.make_interval(mins => v_espera)
    order by l.criado_em
    for update skip locked
  loop
    select c.* into v_c from public.conversa c where c.id = v_l.conversa_id;
    select f.* into v_f from public.familia f where f.id = coalesce(v_c.familia_id, v_l.familia_id);

    if v_f.id is null or v_f.nao_contatar or v_c.wa_jid is null then
      update privado.site_lead l set estado = 'descartado', fechada_em = pg_catalog.now(), motivo = 'sem_contato'
       where l.id = v_l.id;
    elsif exists (select 1 from privado.site_lead o
                  where o.conversa_id = v_l.conversa_id and o.id <> v_l.id and o.estado in ('enviando', 'enviada')
                    and o.reservada_em > pg_catalog.now() - pg_catalog.make_interval(days => v_dias)) then
      update privado.site_lead l set estado = 'descartado', fechada_em = pg_catalog.now(), motivo = 'ja_chamada'
       where l.id = v_l.id;
    elsif v_modelo.status is distinct from 'aprovado' then
      perform privado.site_lead_tarefa(v_l.id, 'texto_nao_aprovado');
    elsif v_usados >= v_teto then
      perform privado.site_lead_tarefa(v_l.id, 'teto_diario');
    else
      select privado.venda_primeiro_nome(p.nome) into v_nome from public.pessoa p where p.id = v_c.pessoa_id;
      -- [0101] o nome veio de formulário público: só entra no texto se for nome
      -- (letras, apóstrofo ou hífen); link, número ou e-mail somem e a saudação
      -- sai sem nome
      if v_nome is not null and v_nome !~ '^[[:alpha:]''-]{2,30}$' then
        v_nome := null;
      end if;
      update privado.site_lead l set estado = 'enviando', reservada_em = pg_catalog.now() where l.id = v_l.id;
      v_usados := v_usados + 1;
      v_itens := v_itens || pg_catalog.jsonb_build_object(
        'site_lead_id', v_l.id,
        'conversa_id', v_c.id,
        'wa_jid', v_c.wa_jid,
        'telefone', v_c.telefone_e164,
        'texto', privado.aplicar_texto(v_modelo.texto, v_nome, '{}'::jsonb));
    end if;
  end loop;

  return pg_catalog.jsonb_build_object('ok', true, 'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.leads_site_devidos() is '[0100, 0101, D-37] Leads do site sem mensagem no WhatsApp depois de minutos_espera: reserva cada um como "enviando" (marco: nunca reenvia) e devolve conversa, jid e o texto aprovado isadora_lead_site com o primeiro nome só quando ele é só letras. Sem texto aprovado ou acima do teto diário, vira tarefa do comercial.';
revoke execute on function agente.leads_site_devidos() from public, anon, authenticated, service_role;
grant execute on function agente.leads_site_devidos() to n8n_agente;
