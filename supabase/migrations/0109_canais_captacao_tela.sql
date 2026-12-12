-- =============================================================================
-- 0109 · Canais de captação: UTM do formulário do site e UTM na linha do tempo
-- (PRD D-39, item 5)
--
-- A agência roda anúncios na Meta, mas todo lead aparecia como "site" ou sem
-- origem. Os canais e os links já existem desde o P47 (privado.canal_captacao,
-- api.marketing_canais e api.marketing_canal_salvar, que a tela de
-- Configurações passa a usar também). Esta migration fecha o que faltava:
--
--   1. O formulário do site aceita utm_source, utm_medium, utm_campaign,
--      utm_content e utm_term. Eles passam por privado.captacao_utm, vão para
--      a família (só onde ainda não há UTM) e para privado.conversa_origem.
--   2. A origem sai do UTM por um mapa em parametro.site_lead.utm_origem,
--      nunca do código: cada regra tem as fontes (utm_source), os meios
--      (utm_medium; sem a lista, qualquer meio) e a origem_lead. A primeira
--      regra que casa vale. Valor que não está no enum é ignorado.
--      Precedência: UTM mapeado, depois o "como conheceu" do formulário,
--      depois "site".
--   3. O evento "origem" da linha do tempo leva os UTM (página de captação e
--      formulário do site), para a equipe ver de que campanha a família veio.
-- =============================================================================

update public.parametro
   set valor = valor || '{"utm_origem": [
         {"fontes": ["meta", "facebook", "fb", "instagram", "ig"],
          "meios": ["paid", "paid_social", "cpc", "ppc", "ads", "anuncio"],
          "origem": "meta_ads"},
         {"fontes": ["google"], "origem": "google"}]}'::jsonb,
       descricao = descricao || ' [0109] utm_origem: mapa do UTM do formulário para a origem do lead. Cada regra tem fontes (utm_source, sem caixa), meios (utm_medium; sem a lista, qualquer meio) e a origem_lead; a primeira que casa vale.'
 where chave = 'site_lead' and not (valor ? 'utm_origem');


-- --- Origem pelo UTM ---------------------------------------------------------

create function privado.captacao_origem_por_utm(utm jsonb) returns public.origem_lead
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_fonte text := pg_catalog.lower(pg_catalog.btrim(captacao_origem_por_utm.utm ->> 'utm_source'));
  v_meio  text := pg_catalog.lower(pg_catalog.btrim(coalesce(captacao_origem_por_utm.utm ->> 'utm_medium', '')));
  v_regra jsonb;
begin
  if v_fonte is null or v_fonte = '' then
    return null;
  end if;
  for v_regra in
    select r from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(privado.venda_parametro('site_lead') -> 'utm_origem') = 'array'
           then privado.venda_parametro('site_lead') -> 'utm_origem' else '[]'::jsonb end) r
  loop
    if pg_catalog.jsonb_typeof(v_regra -> 'fontes') = 'array'
       and exists (select 1 from pg_catalog.jsonb_array_elements_text(v_regra -> 'fontes') f
                   where pg_catalog.lower(f) = v_fonte)
       and (pg_catalog.jsonb_typeof(v_regra -> 'meios') is distinct from 'array'
            or exists (select 1 from pg_catalog.jsonb_array_elements_text(v_regra -> 'meios') m
                       where pg_catalog.lower(m) = v_meio))
       and v_regra ->> 'origem' <> 'desconhecida'
       and exists (select 1 from pg_catalog.pg_enum e
                   where e.enumtypid = 'public.origem_lead'::regtype and e.enumlabel = v_regra ->> 'origem') then
      return (v_regra ->> 'origem')::public.origem_lead;
    end if;
  end loop;
  return null;
end;
$$;
comment on function privado.captacao_origem_por_utm(jsonb) is '[0109, D-39] Origem do lead pelo UTM já limpo (privado.captacao_utm), pelo mapa de parametro.site_lead.utm_origem: primeira regra cujas fontes têm o utm_source e cujos meios (se houver a lista) têm o utm_medium. Origem fora do enum é ignorada. Nulo se nada casa. Sem grant.';
revoke execute on function privado.captacao_origem_por_utm(jsonb) from public, anon, authenticated, service_role;


-- --- UTM no evento de origem da página de captação ----------------------------

create or replace function privado.captacao_aplicar(conversa_id uuid) returns void
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_o       privado.conversa_origem;
  v_canal   privado.canal_captacao;
  v_familia uuid;
begin
  select o.* into v_o from privado.conversa_origem o where o.conversa_id = captacao_aplicar.conversa_id;
  if not found or v_o.familia_id is not null then
    return;
  end if;
  select c.familia_id into v_familia from public.conversa c where c.id = captacao_aplicar.conversa_id;
  if v_familia is null then
    return;
  end if;
  select k.* into v_canal from privado.canal_captacao k where k.id = v_o.canal_id;

  update public.familia f
     set origem = v_canal.origem,
         codigo_origem = v_o.codigo,
         utm = case when v_o.utm = '{}'::jsonb then f.utm else v_o.utm end
   where f.id = v_familia
     and f.mesclada_em_id is null
     and f.codigo_origem is null
     and f.origem = 'desconhecida';
  if found then
    update privado.conversa_origem o set familia_id = v_familia where o.conversa_id = captacao_aplicar.conversa_id;
    perform privado.venda_evento(v_familia, 'origem', 'Origem registrada pelo link do canal',
      pg_catalog.jsonb_build_object('canal', v_canal.codigo, 'origem', v_canal.origem, 'utm', v_o.utm));
  end if;
end;
$$;
comment on function privado.captacao_aplicar(uuid) is '[P47, 0109] Grava origem, codigo_origem e utm na família ligada à conversa, uma vez (primeiro contato vale: só onde origem = desconhecida e sem código). Registra o evento na linha do tempo, com o canal, a origem e os UTM. Sem grant.';


-- --- Formulário do site com UTM ----------------------------------------------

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
  v_utm     jsonb;
  v_por_utm public.origem_lead;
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
  -- [0109] origem: primeiro o UTM do anúncio (mapa em parametro.site_lead.utm_origem),
  -- depois o "como conheceu" do formulário (só valor da lista de origem_lead) e,
  -- sem nenhum dos dois, "site"
  v_utm := privado.captacao_utm(site_lead_receber.dados -> 'utm');
  v_por_utm := privado.captacao_origem_por_utm(v_utm);
  v_origem := pg_catalog.left(site_lead_receber.dados ->> 'origem', 40);
  if v_por_utm is not null then
    v_origem := v_por_utm::text;
  elsif v_origem is null or v_origem = 'desconhecida'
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
    insert into privado.conversa_origem (conversa_id, canal_id, codigo, familia_id, utm)
    values (v_conv, v_canal, coalesce(v_prefixo || '-', '') || 'SITE', v_c.familia_id, v_utm)
    on conflict (conversa_id) do nothing;
  end if;

  -- [0109] UTM do anúncio na família, como a página de captação faz: só onde
  -- ainda não há UTM (quem já existia saiu antes, sem nada sobrescrito)
  if v_utm <> '{}'::jsonb then
    update public.familia f set utm = v_utm
     where f.id = v_c.familia_id and (f.utm is null or f.utm = '{}'::jsonb);
    if found then
      perform privado.venda_evento(v_c.familia_id, 'origem', 'Origem registrada pelo formulário do site',
        pg_catalog.jsonb_build_object('canal', 'SITE', 'origem', v_origem, 'utm', v_utm));
    end if;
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
comment on function public.site_lead_receber(jsonb, text) is '[0100, 0102, 0109, D-37, D-39] Formulário do site: limite por IP (HMAC), grava o lead por agente.atualizar_lead (dedupe pelo telefone, nunca sobrescreve quem já existe), guarda todas as respostas no evento formulario_site da família, atribui ao canal SITE, guarda os UTM (dados.utm, limpos por privado.captacao_utm) na família e tira deles a origem pelo mapa de parametro.site_lead.utm_origem, e põe a primeira mensagem da Isadora na fila. Responde só a situação, nunca dado. Só o servidor do app (service_role).';
revoke execute on function public.site_lead_receber(jsonb, text) from public, anon, authenticated;
grant execute on function public.site_lead_receber(jsonb, text) to service_role;
