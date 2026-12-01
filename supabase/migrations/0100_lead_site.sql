-- =============================================================================
-- 0100 · Formulário do site entra no CRM por webhook (PRD D-37, C-53)
--
-- O formulário do site (nome, WhatsApp, cidade, bairro, DPP, como conheceu,
-- quer a reunião online, aceita conteúdo) chega por /api/webhooks/site, que
-- confere origem, campo isca e chama public.site_lead_receber com o
-- service_role (motivo de cliente_servico "webhook_site").
--
-- 1. public.site_lead_receber: limite por IP (HMAC, privado.relacao_limite),
--    acha ou abre a conversa do telefone e grava o lead pelo mesmo caminho da
--    Isadora (agente.atualizar_lead: dedupe pelo telefone, família, pessoa,
--    oportunidade em novo, cidade, DPP, origem). Canal SITE na atribuição.
--    Conversa aberta pelo formulário nasce com iniciada_por = 'cliente': a
--    família iniciou o contato pelo site (exceção à D-35 registrada na D-37).
-- 2. agente.leads_site_devidos: quem preencheu e não escreveu no WhatsApp em
--    site_lead.minutos_espera recebe a primeira mensagem da Isadora (texto
--    aprovado isadora_lead_site, sem modelo de linguagem), uma vez por
--    telefone em site_lead.dias_sem_repetir, até site_lead.teto_diario por
--    dia. A linha vira "enviando" antes de sair (marco): se o processo morrer,
--    expira em tarefa e nunca reenvia.
-- 3. agente.fechar_lead_site: fecha o envio (enviada, de volta à fila quando
--    só a janela de horário barrou, ou tarefa do comercial).
-- =============================================================================

-- --- parâmetro e texto ---------------------------------------------------------

insert into public.parametro (chave, valor, descricao) values
  ('site_lead',
   '{"tentativas_max": 5, "janela_minutos": 60, "minutos_espera": 30, "dias_sem_repetir": 30, "teto_diario": 30, "reserva_minutos": 15}',
   '[0100, D-37] Formulário do site: limite por IP (tentativas_max em janela_minutos), espera antes de a Isadora chamar (minutos_espera), uma primeira mensagem por telefone em dias_sem_repetir, teto_diario de primeiras mensagens e reserva_minutos até um envio parado virar tarefa.')
on conflict (chave) do nothing;

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('isadora_lead_site', 'whatsapp', 'familia',
   'Oi, {nome}! Aqui é a Isadora, da Kraamzorg Brasil. Recebi o seu contato pelo nosso site. Posso te contar como funciona o cuidado da Kraamzorg no pós-parto?',
   array['nome']::text[], 'rascunho')
on conflict (chave) do nothing;

alter table privado.limite_publico drop constraint limite_publico_escopo_check;
alter table privado.limite_publico add constraint limite_publico_escopo_check
  check (escopo in ('captacao', 'portal_link', 'candidatura', 'site_lead'));

-- --- tabela ----------------------------------------------------------------------

create table privado.site_lead (
  id           uuid primary key default gen_random_uuid(),
  criado_em    timestamptz not null default now(),
  conversa_id  uuid not null references public.conversa(id) on delete cascade,
  familia_id   uuid references public.familia(id) on delete set null,
  estado       text not null default 'aguardando'
               check (estado in ('aguardando', 'respondeu', 'enviando', 'enviada', 'tarefa', 'descartado')),
  reservada_em timestamptz,
  fechada_em   timestamptz,
  motivo       text
);
comment on table privado.site_lead is '[0100, D-37] Envio do formulário do site: a conversa do telefone e o estado da primeira mensagem da Isadora. Nenhum dado da pessoa aqui (ficam em família, pessoa e oportunidade). Sem grant.';
create index on privado.site_lead (estado, criado_em);
create index on privado.site_lead (conversa_id);
create index on privado.site_lead (familia_id);
alter table privado.site_lead enable row level security;
revoke all on privado.site_lead from public, anon, authenticated, service_role;

-- Tarefa do comercial para o lead do site que ficou sem a primeira mensagem.
create function privado.site_lead_tarefa(site_lead_id uuid, motivo text) returns void
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_l privado.site_lead;
begin
  update privado.site_lead l
     set estado = 'tarefa', fechada_em = pg_catalog.now(), motivo = site_lead_tarefa.motivo
   where l.id = site_lead_tarefa.site_lead_id
  returning * into v_l;
  if v_l.familia_id is null then
    return;
  end if;
  insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
  values ('followup_comercial', v_l.familia_id, 'comercial', 'alta', 'lead_site_chamar',
          pg_catalog.jsonb_build_object('conversa_id', v_l.conversa_id, 'site_lead_id', v_l.id,
                                        'motivo', site_lead_tarefa.motivo));
end;
$$;
comment on function privado.site_lead_tarefa(uuid, text) is '[0100] Fecha o lead do site como tarefa e abre a tarefa followup_comercial "lead_site_chamar". Sem grant.';
revoke execute on function privado.site_lead_tarefa(uuid, text) from public, anon, authenticated, service_role;

-- --- 1. entrada pública ------------------------------------------------------------

create function public.site_lead_receber(dados jsonb, origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg     jsonb := privado.venda_parametro('site_lead');
  v_tel     text;
  v_nome    text;
  v_conv    uuid;
  v_nova    boolean := false;
  v_lead    jsonb := '{}'::jsonb;
  v_origem  text;
  v_dpp     date;
  v_res     jsonb;
  v_c       public.conversa;
  v_o       public.oportunidade;
  v_canal   uuid;
  v_prefixo text := privado.venda_parametro('captacao') ->> 'prefixo';
  v_ok      constant jsonb := '{"situacao": "ok"}'::jsonb;
begin
  if v_cfg is null then
    return pg_catalog.jsonb_build_object('situacao', 'indisponivel');
  end if;
  if privado.relacao_limite('site_lead', site_lead_receber.origem,
       (v_cfg ->> 'tentativas_max')::integer, (v_cfg ->> 'janela_minutos')::integer, true) then
    return pg_catalog.jsonb_build_object('situacao', 'limite');
  end if;
  if site_lead_receber.dados is null or pg_catalog.jsonb_typeof(site_lead_receber.dados) <> 'object' then
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;

  v_tel := privado.relacao_telefone(pg_catalog.left(site_lead_receber.dados ->> 'whatsapp', 40));
  v_nome := privado.campo_livre(pg_catalog.left(site_lead_receber.dados ->> 'nome', 80));
  if v_tel is null or v_nome is null then
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;

  -- telefone já conhecido (pessoa cadastrada ou conversa ligada a família):
  -- o formulário é público e não sobrescreve nome nem dado de quem já existe.
  -- A mensagem que a família manda pelo WhatsApp segue o caminho de sempre.
  if exists (select 1 from public.pessoa p
             where privado.telefone_normalizado(p.telefone_e164) = privado.telefone_normalizado(v_tel))
     or exists (select 1 from public.conversa c
                where c.familia_id is not null
                  and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)) then
    return v_ok;
  end if;

  -- conversa do telefone: a mais recente; sem nenhuma, abre uma (a família
  -- iniciou o contato pelo formulário, D-37)
  select c.id into v_conv
  from public.conversa c
  where privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)
  order by c.criado_em desc
  limit 1;
  if v_conv is null then
    insert into public.conversa (canal, telefone_e164, wa_jid, iniciada_por)
    values ('whatsapp', v_tel, pg_catalog.regexp_replace(v_tel, '\D', '', 'g') || '@s.whatsapp.net', 'cliente')
    returning id into v_conv;
    v_nova := true;
  end if;

  -- campos que agente.atualizar_lead aceita; texto livre cortado e limpo lá dentro
  v_lead := pg_catalog.jsonb_build_object('nome', v_nome);
  if privado.campo_livre(pg_catalog.left(site_lead_receber.dados ->> 'cidade', 80)) is not null then
    v_lead := v_lead || pg_catalog.jsonb_build_object('cidade', pg_catalog.left(site_lead_receber.dados ->> 'cidade', 80));
  end if;
  if privado.campo_livre(pg_catalog.left(site_lead_receber.dados ->> 'bairro', 80)) is not null then
    v_lead := v_lead || pg_catalog.jsonb_build_object('bairro', pg_catalog.left(site_lead_receber.dados ->> 'bairro', 80));
  end if;
  begin
    v_dpp := (pg_catalog.left(site_lead_receber.dados ->> 'dpp', 10))::date;
  exception when others then
    v_dpp := null;
  end;
  if v_dpp is not null and v_dpp between privado.agente_hoje() and privado.agente_hoje() + 300 then
    v_lead := v_lead || pg_catalog.jsonb_build_object('dpp', v_dpp::text);
  end if;
  -- como conheceu: só valor da lista de origem_lead; sem escolha, "site"
  v_origem := pg_catalog.left(site_lead_receber.dados ->> 'origem', 40);
  if v_origem is null or v_origem = 'desconhecida'
     or not exists (select 1 from pg_catalog.pg_enum e
                    where e.enumtypid = 'public.origem_lead'::regtype and e.enumlabel = v_origem) then
    v_origem := 'site';
  end if;
  v_lead := v_lead || pg_catalog.jsonb_build_object('origem', v_origem);

  v_res := agente.atualizar_lead(v_conv, v_lead);
  if coalesce((v_res ->> 'ok')::boolean, false) is false then
    -- número da equipe, não lead ou falha: a resposta ao site não muda
    if v_nova then
      delete from public.conversa c where c.id = v_conv and c.familia_id is null;
    end if;
    return v_ok;
  end if;

  select c.* into v_c from public.conversa c where c.id = v_conv;

  -- atribuição ao canal SITE (marketing), sem mexer em origem já gravada
  select k.id into v_canal from privado.canal_captacao k where k.codigo = 'SITE';
  if v_canal is not null then
    insert into privado.conversa_origem (conversa_id, canal_id, codigo, familia_id)
    values (v_conv, v_canal, coalesce(v_prefixo || '-', '') || 'SITE', v_c.familia_id)
    on conflict (conversa_id) do nothing;
  end if;

  if coalesce(privado.agente_booleano(site_lead_receber.dados -> 'quer_reuniao'), false) then
    v_o := privado.agente_oportunidade_aberta(v_c.familia_id);
    if v_o.id is not null then
      update public.oportunidade o
         set qualificacao = o.qualificacao || '{"quer_reuniao_online": true}'::jsonb
       where o.id = v_o.id;
    end if;
  end if;
  if coalesce(privado.agente_booleano(site_lead_receber.dados -> 'aceita_conteudo'), false) and v_c.pessoa_id is not null then
    update public.pessoa p
       set consentimentos = p.consentimentos || pg_catalog.jsonb_build_object('conteudo_site',
             pg_catalog.jsonb_build_object('aceito', true, 'versao', '1', 'em', pg_catalog.now(), 'canal', 'site'))
     where p.id = v_c.pessoa_id;
  end if;

  -- um envio pendente por conversa; quem já conversa não recebe primeira mensagem
  if not exists (select 1 from privado.site_lead l where l.conversa_id = v_conv and l.estado in ('aguardando', 'enviando')) then
    insert into privado.site_lead (conversa_id, familia_id, estado, fechada_em, motivo)
    values (v_conv, v_c.familia_id,
            case when v_c.ultima_entrada_em is not null then 'respondeu' else 'aguardando' end,
            case when v_c.ultima_entrada_em is not null then pg_catalog.now() end,
            case when v_c.ultima_entrada_em is not null then 'ja_conversava' end);
  end if;

  return v_ok;
exception
  when others then
    -- nada do erro sai do banco (o texto pode citar o telefone)
    return pg_catalog.jsonb_build_object('situacao', 'erro');
end;
$$;
comment on function public.site_lead_receber(jsonb, text) is '[0100, D-37] Formulário do site: limite por IP (HMAC), grava o lead por agente.atualizar_lead (dedupe pelo telefone), atribui ao canal SITE, guarda reunião desejada e aceite de conteúdo, e põe a primeira mensagem da Isadora na fila. Responde só a situação, nunca dado. Só o servidor do app (service_role).';
revoke execute on function public.site_lead_receber(jsonb, text) from public, anon, authenticated;
grant execute on function public.site_lead_receber(jsonb, text) to service_role;

-- --- 2. primeira mensagem da Isadora ----------------------------------------------

create function agente.leads_site_devidos() returns jsonb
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
comment on function agente.leads_site_devidos() is '[0100, D-37] Leads do site sem mensagem no WhatsApp depois de minutos_espera: reserva cada um como "enviando" (marco: nunca reenvia) e devolve conversa, jid e o texto aprovado isadora_lead_site já com o primeiro nome. Sem texto aprovado ou acima do teto diário, vira tarefa do comercial.';
revoke execute on function agente.leads_site_devidos() from public, anon, authenticated, service_role;
grant execute on function agente.leads_site_devidos() to n8n_agente;

create function agente.fechar_lead_site(site_lead_id uuid, saiu boolean, motivo text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_motivo text := pg_catalog.left(coalesce(fechar_lead_site.motivo, 'nao_saiu'), 60);
begin
  perform privado.agente_contexto();
  if not exists (select 1 from privado.site_lead l where l.id = fechar_lead_site.site_lead_id and l.estado = 'enviando') then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'nao_reservado');
  end if;
  if fechar_lead_site.saiu then
    update privado.site_lead l set estado = 'enviada', fechada_em = pg_catalog.now(), motivo = null
     where l.id = fechar_lead_site.site_lead_id;
  elsif v_motivo in ('fora_da_janela', 'conteudo_ja_enviado_hoje') then
    -- só o horário barrou: volta para a fila e sai na próxima rodada dentro da janela
    update privado.site_lead l set estado = 'aguardando', reservada_em = null
     where l.id = fechar_lead_site.site_lead_id;
  else
    perform privado.site_lead_tarefa(fechar_lead_site.site_lead_id, v_motivo);
  end if;
  return pg_catalog.jsonb_build_object('ok', true);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.fechar_lead_site(uuid, boolean, text) is '[0100, D-37] Fecha a primeira mensagem do lead do site: enviada; de volta à fila quando só a janela de horário barrou; senão tarefa do comercial com o motivo.';
revoke execute on function agente.fechar_lead_site(uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function agente.fechar_lead_site(uuid, boolean, text) to n8n_agente;
