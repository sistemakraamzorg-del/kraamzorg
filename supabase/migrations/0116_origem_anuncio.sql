-- =============================================================================
-- 0116 · Origem do lead pela evidência do anúncio (PRD D-42)
--
-- A Kraamzorg roda campanhas na Meta, mas o lead aparecia como "site" ou sem
-- origem: o anúncio que abre o WhatsApp direto não leva código de canal, e o
-- formulário do site só olhava os campos utm_*. Esta migration:
--
--   1. Guarda os dados do anúncio de clique para o WhatsApp que o webhook leu
--      no contexto da mensagem (agente.registrar_anuncio, só n8n_agente), onde
--      a 0109 guarda UTM e canal: privado.conversa_origem.utm e familia.utm,
--      com as chaves anuncio_id, anuncio_url, anuncio_titulo, anuncio_fonte e
--      ctwa_clid. Nunca o texto da conversa.
--        - Conversa sem canal: é atribuída ao canal METAWPP e a família ainda
--          "desconhecida" e sem código vira meta_ads (privado.captacao_aplicar,
--          a mesma regra do primeiro contato do P47). Sem família ainda, o
--          gatilho de conversa.familia_id aplica quando ela nascer.
--        - Conversa que já tem canal (código do link, página de captação,
--          formulário do site): só guarda os dados do anúncio. A origem fica.
--        - Família que já tinha outra origem: a origem fica; os dados do
--          anúncio e um evento "Mensagem veio de anúncio da Meta" entram.
--   2. Formulário do site: dados.clique (fbclid, gclid, gbraid, wbraid) dá a
--      origem pelo mapa parametro.site_lead.clique_origem quando não há UTM
--      mapeado. Ordem: UTM, clique, "como conheceu", "site".
--
-- site_lead_receber e captacao_aplicar são o corpo da 0109 com essas trocas.
-- =============================================================================

update public.parametro
   set valor = valor || '{"clique_origem": [
         {"chaves": ["gclid", "gbraid", "wbraid"], "origem": "google"},
         {"chaves": ["fbclid"], "origem": "meta_ads"}]}'::jsonb,
       descricao = descricao || ' [0116] clique_origem: mapa do identificador de clique que o site manda (fbclid, gclid, gbraid, wbraid) para a origem do lead, usado quando o UTM não dá a origem; a primeira regra que casa vale.'
 where chave = 'site_lead' and not (valor ? 'clique_origem');

-- Canal das conversas que chegam por anúncio de clique para o WhatsApp. O nome
-- é editável na tela de canais; o código é o que agente.registrar_anuncio procura.
insert into privado.canal_captacao (codigo, nome, origem, ativo)
values ('METAWPP', 'Anúncio da Meta que abre o WhatsApp', 'meta_ads', true)
on conflict (codigo) do nothing;


-- --- Limpeza dos dados do anúncio e do identificador de clique ------------------

create function privado.captacao_anuncio(dados jsonb) returns jsonb
  language plpgsql
  immutable
  set search_path = ''
  as $$
declare
  v_saida jsonb := '{}'::jsonb;
  v       text;
begin
  if captacao_anuncio.dados is null or pg_catalog.jsonb_typeof(captacao_anuncio.dados) <> 'object' then
    return v_saida;
  end if;
  v := pg_catalog.btrim(captacao_anuncio.dados ->> 'anuncio_id');
  if v ~ '^[A-Za-z0-9_-]{1,64}$' then
    v_saida := v_saida || pg_catalog.jsonb_build_object('anuncio_id', v);
  end if;
  v := pg_catalog.btrim(captacao_anuncio.dados ->> 'ctwa_clid');
  if v ~ '^[A-Za-z0-9_.-]{1,255}$' then
    v_saida := v_saida || pg_catalog.jsonb_build_object('ctwa_clid', v);
  end if;
  v := pg_catalog.btrim(captacao_anuncio.dados ->> 'anuncio_fonte');
  if v ~ '^[A-Za-z0-9_ -]{1,40}$' then
    v_saida := v_saida || pg_catalog.jsonb_build_object('anuncio_fonte', v);
  end if;
  v := pg_catalog.btrim(captacao_anuncio.dados ->> 'anuncio_url');
  if v ~ '^https?://[A-Za-z0-9._~:/?#@!$&()*+,;=%-]{1,255}$' then
    v_saida := v_saida || pg_catalog.jsonb_build_object('anuncio_url', v);
  end if;
  -- título do anúncio (texto da própria Kraamzorg, nunca da família)
  v := privado.campo_livre(pg_catalog.left(captacao_anuncio.dados ->> 'anuncio_titulo', 80));
  if v is not null and v_saida <> '{}'::jsonb then
    v_saida := v_saida || pg_catalog.jsonb_build_object('anuncio_titulo', v);
  end if;
  return v_saida;
end;
$$;
comment on function privado.captacao_anuncio(jsonb) is '[0116, D-42] Limpa os dados do anúncio de clique para o WhatsApp: só anuncio_id, ctwa_clid, anuncio_fonte, anuncio_url (http ou https) e anuncio_titulo, cada um curto e sem caracteres estranhos; valor fora do formato é descartado. O título sozinho não conta. Sem grant.';
revoke execute on function privado.captacao_anuncio(jsonb) from public, anon, authenticated, service_role;

create function privado.captacao_clique(clique jsonb) returns jsonb
  language plpgsql
  immutable
  set search_path = ''
  as $$
declare
  v_saida jsonb := '{}'::jsonb;
  v_chave text;
  v       text;
begin
  if captacao_clique.clique is null or pg_catalog.jsonb_typeof(captacao_clique.clique) <> 'object' then
    return v_saida;
  end if;
  foreach v_chave in array array['fbclid', 'gclid', 'gbraid', 'wbraid'] loop
    v := pg_catalog.btrim(captacao_clique.clique ->> v_chave);
    if v ~ '^[A-Za-z0-9_.-]{1,255}$' then
      v_saida := v_saida || pg_catalog.jsonb_build_object(v_chave, v);
    end if;
  end loop;
  return v_saida;
end;
$$;
comment on function privado.captacao_clique(jsonb) is '[0116, D-42] Limpa os identificadores de clique que o site manda: só fbclid, gclid, gbraid e wbraid, letras, números, ponto, hífen e sublinhado, até 255 caracteres. Sem grant.';
revoke execute on function privado.captacao_clique(jsonb) from public, anon, authenticated, service_role;

create function privado.captacao_origem_por_clique(clique jsonb) returns public.origem_lead
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_regra jsonb;
begin
  if captacao_origem_por_clique.clique is null or captacao_origem_por_clique.clique = '{}'::jsonb then
    return null;
  end if;
  for v_regra in
    select r from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(privado.venda_parametro('site_lead') -> 'clique_origem') = 'array'
           then privado.venda_parametro('site_lead') -> 'clique_origem' else '[]'::jsonb end) r
  loop
    if pg_catalog.jsonb_typeof(v_regra -> 'chaves') = 'array'
       and exists (select 1 from pg_catalog.jsonb_array_elements_text(v_regra -> 'chaves') k
                   where captacao_origem_por_clique.clique ? k)
       and v_regra ->> 'origem' <> 'desconhecida'
       and exists (select 1 from pg_catalog.pg_enum e
                   where e.enumtypid = 'public.origem_lead'::regtype and e.enumlabel = v_regra ->> 'origem') then
      return (v_regra ->> 'origem')::public.origem_lead;
    end if;
  end loop;
  return null;
end;
$$;
comment on function privado.captacao_origem_por_clique(jsonb) is '[0116, D-42] Origem do lead pelo identificador de clique já limpo (privado.captacao_clique), pelo mapa de parametro.site_lead.clique_origem: primeira regra que tem uma das chaves presentes. Origem fora do enum é ignorada. Nulo se nada casa. Sem grant.';
revoke execute on function privado.captacao_origem_por_clique(jsonb) from public, anon, authenticated, service_role;


-- --- Evento de origem com o título do anúncio -----------------------------------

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
    perform privado.venda_evento(v_familia, 'origem',
      case when v_canal.codigo = 'METAWPP' then 'Origem registrada pelo anúncio que abre o WhatsApp'
           else 'Origem registrada pelo link do canal' end,
      pg_catalog.jsonb_build_object('canal', v_canal.codigo, 'origem', v_canal.origem, 'utm', v_o.utm));
  end if;
end;
$$;
comment on function privado.captacao_aplicar(uuid) is '[P47, 0109, 0116] Grava origem, codigo_origem e utm na família ligada à conversa, uma vez (primeiro contato vale: só onde origem = desconhecida e sem código). Registra o evento na linha do tempo, com o canal, a origem e os UTM (e os dados do anúncio, quando a conversa veio de anúncio de clique para o WhatsApp). Sem grant.';


-- --- Anúncio de clique para o WhatsApp ------------------------------------------

create function agente.registrar_anuncio(conversa_id uuid, dados jsonb) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  c_chaves constant text[] := array['anuncio_id', 'anuncio_url', 'anuncio_titulo', 'anuncio_fonte', 'ctwa_clid'];
  v_an      jsonb := privado.captacao_anuncio(registrar_anuncio.dados);
  v_c       public.conversa;
  v_o       privado.conversa_origem;
  v_canal   privado.canal_captacao;
  v_familia uuid;
  v_origem  public.origem_lead;
  v_nova    boolean := false;
begin
  if v_an = '{}'::jsonb then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'sem_anuncio');
  end if;
  select c.* into v_c from public.conversa c where c.id = registrar_anuncio.conversa_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'conversa_inexistente');
  end if;

  select o.* into v_o from privado.conversa_origem o where o.conversa_id = v_c.id;
  if found then
    -- a conversa já tem canal: só guarda o anúncio, uma vez
    if v_o.utm ?| c_chaves then
      return pg_catalog.jsonb_build_object('ok', true, 'repetido', true);
    end if;
    update privado.conversa_origem o set utm = o.utm || v_an where o.conversa_id = v_c.id;
  else
    select k.* into v_canal from privado.canal_captacao k where k.codigo = 'METAWPP';
    if not found then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'sem_canal');
    end if;
    insert into privado.conversa_origem (conversa_id, canal_id, codigo, utm)
    values (v_c.id, v_canal.id, v_canal.codigo, v_an);
    v_nova := true;
    -- família "desconhecida" e sem código vira meta_ads, com o evento de origem
    perform privado.captacao_aplicar(v_c.id);
  end if;

  -- família que não recebeu a origem agora (já tinha outra, ou a conversa já
  -- tinha canal): os dados do anúncio entram, a origem fica
  v_familia := privado.familia_vigente(v_c.familia_id);
  if v_familia is not null then
    update public.familia f
       set utm = coalesce(f.utm, '{}'::jsonb) || v_an
     where f.id = v_familia and not (coalesce(f.utm, '{}'::jsonb) ?| c_chaves)
    returning f.origem into v_origem;
    if found then
      perform privado.venda_evento(v_familia, 'origem', 'Mensagem veio de anúncio da Meta',
        pg_catalog.jsonb_build_object('origem', v_origem, 'origem_mantida', true, 'utm', v_an));
    end if;
  end if;

  select f.origem into v_origem from public.familia f where f.id = v_familia;
  return pg_catalog.jsonb_build_object('ok', true, 'repetido', false, 'canal_novo', v_nova, 'origem', v_origem);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.registrar_anuncio(uuid, jsonb) is '[0116, D-42] Mensagem da família que chegou por anúncio de clique para o WhatsApp (o webhook leu o contexto da mensagem; aqui só entram anuncio_id, anuncio_url, anuncio_titulo, anuncio_fonte e ctwa_clid, limpos por privado.captacao_anuncio, nunca o texto da conversa). Conversa sem canal vai para o canal METAWPP e a família ainda desconhecida e sem código vira meta_ads (privado.captacao_aplicar; sem família, o gatilho de conversa.familia_id aplica depois). Conversa que já tem canal e família que já tem origem só guardam os dados do anúncio, com um evento na linha do tempo. Uma vez por conversa. Devolve {ok, repetido, canal_novo, origem}.';
revoke execute on function agente.registrar_anuncio(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function agente.registrar_anuncio(uuid, jsonb) to n8n_agente;


-- --- Formulário do site com identificador de clique -----------------------------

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
  v_clique  jsonb;
  v_por_clique public.origem_lead;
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
  -- [0109, 0116] origem: primeiro o UTM do anúncio (mapa em parametro.site_lead.utm_origem),
  -- depois o identificador de clique (fbclid, gclid; mapa em
  -- parametro.site_lead.clique_origem), depois o "como conheceu" do formulário
  -- (só valor da lista de origem_lead) e, sem nenhum deles, "site"
  v_utm := privado.captacao_utm(site_lead_receber.dados -> 'utm');
  v_por_utm := privado.captacao_origem_por_utm(v_utm);
  v_clique := privado.captacao_clique(site_lead_receber.dados -> 'clique');
  v_por_clique := privado.captacao_origem_por_clique(v_clique);
  -- o identificador de clique fica guardado junto dos UTM (família, conversa e evento)
  v_utm := v_utm || v_clique;
  v_origem := pg_catalog.left(site_lead_receber.dados ->> 'origem', 40);
  if v_por_utm is not null then
    v_origem := v_por_utm::text;
  elsif v_por_clique is not null then
    v_origem := v_por_clique::text;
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

  -- [0109, 0116] UTM e identificador de clique do anúncio na família, como a página de captação faz: só onde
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
comment on function public.site_lead_receber(jsonb, text) is '[0100, 0102, 0109, 0116, D-37, D-39, D-42] Formulário do site: limite por IP (HMAC), grava o lead por agente.atualizar_lead (dedupe pelo telefone, nunca sobrescreve quem já existe), guarda todas as respostas no evento formulario_site da família, atribui ao canal SITE, guarda os UTM (dados.utm, limpos por privado.captacao_utm) na família e tira deles a origem pelo mapa de parametro.site_lead.utm_origem; sem UTM mapeado, o identificador de clique (dados.clique: fbclid, gclid, gbraid, wbraid, limpos por privado.captacao_clique) dá a origem pelo mapa de parametro.site_lead.clique_origem e fica guardado junto dos UTM, e põe a primeira mensagem da Isadora na fila. Responde só a situação, nunca dado. Só o servidor do app (service_role).';
revoke execute on function public.site_lead_receber(jsonb, text) from public, anon, authenticated;
grant execute on function public.site_lead_receber(jsonb, text) to service_role;
