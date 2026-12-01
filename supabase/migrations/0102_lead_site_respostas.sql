-- =============================================================================
-- 0102 · Formulário do site: todas as respostas na linha do tempo (D-37)
--
-- Pedido de 01/12: qualquer formulário (de qualquer domínio, com a chave de
-- API da rota /api/webhooks/site) manda todas as respostas, e elas ficam no
-- evento "formulario_site" da família, com o nome do formulário. Telefone já
-- conhecido continua sem ter dado sobrescrito, mas as respostas entram na
-- linha do tempo dele.
-- =============================================================================

create or replace function public.site_lead_receber(dados jsonb, origem text default null) returns jsonb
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
  v_fam_conhecida uuid;
  v_evento  jsonb;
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

  -- [0102] todas as respostas do formulário vão para a linha do tempo da
  -- família (a rota já limitou quantidade e tamanho)
  v_evento := pg_catalog.jsonb_build_object(
    'formulario', pg_catalog.left(site_lead_receber.dados ->> 'formulario', 80),
    'respostas', case when pg_catalog.jsonb_typeof(site_lead_receber.dados -> 'respostas') = 'object'
                      then site_lead_receber.dados -> 'respostas' else '{}'::jsonb end);

  -- telefone já conhecido (pessoa cadastrada ou conversa ligada a família):
  -- o formulário é público e não sobrescreve nome nem dado de quem já existe.
  -- As respostas entram na linha do tempo dela, e a mensagem que a família
  -- manda pelo WhatsApp segue o caminho de sempre.
  select privado.familia_vigente(p.familia_id) into v_fam_conhecida
  from public.pessoa p
  where privado.telefone_normalizado(p.telefone_e164) = privado.telefone_normalizado(v_tel)
  order by p.criado_em desc limit 1;
  if v_fam_conhecida is null then
    select privado.familia_vigente(c.familia_id) into v_fam_conhecida
    from public.conversa c
    where c.familia_id is not null
      and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)
    order by c.criado_em desc limit 1;
  end if;
  if v_fam_conhecida is not null then
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
    values (v_fam_conhecida, 'formulario_site', 'Formulário do site', v_evento, false);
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
  insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
  values (v_c.familia_id, 'formulario_site', 'Formulário do site', v_evento, false);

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
comment on function public.site_lead_receber(jsonb, text) is '[0100, 0102, D-37] Formulário do site: limite por IP (HMAC), grava o lead por agente.atualizar_lead (dedupe pelo telefone, nunca sobrescreve quem já existe), guarda todas as respostas no evento formulario_site da família, atribui ao canal SITE e põe a primeira mensagem da Isadora na fila. Responde só a situação, nunca dado. Só o servidor do app (service_role).';
revoke execute on function public.site_lead_receber(jsonb, text) from public, anon, authenticated;
grant execute on function public.site_lead_receber(jsonb, text) to service_role;
