-- =============================================================================
-- 0086_resposta_manual_autor.sql · R6c, ação 12 da Revisão 2 (10/11/2026)
-- PRD v4.8: D-29, 6.4 ("Um número, vários atendentes") e C-44.
--
-- Com conversa_resposta_canal = manual (0076) o app só monta o link e a pessoa
-- envia pelo aparelho; a mensagem volta pelo webhook sem autor e a tela diz
-- "Equipe". Esta migration dá autor a essa resposta:
--   1. privado.conversa_resposta_intencao: a intenção de envio. Quando a pessoa
--      toca em "Abrir no WhatsApp" no app, grava-se (conversa, perfil, HMAC do
--      texto, validade curta). Nunca o texto. A linha some quando vence.
--   2. api.registrar_intencao_resposta(conversa_id, texto): grava a intenção.
--   3. agente.registrar_mensagem: ao registrar uma mensagem humana de saída,
--      procura intenção viva da mesma conversa com o mesmo texto. Achando uma
--      só pessoa, grava enviada_por_perfil_id e dá a intenção por usada.
--      Duas pessoas com o mesmo texto vivo na mesma conversa: ambíguo, vale
--      "Equipe" (conservador). Falha na casa nunca impede o registro.
--   4. parametro.conversa_resposta_intencao: a validade, em minutos.
-- Mensagem escrita direto no celular, sem passar pelo app, ou com o texto
-- mudado, continua sem autor ("Equipe"). A família nunca vê o nome (C-44).
-- Assinatura, retorno e grant de agente.registrar_mensagem não mudam: o fluxo 3
-- do n8n não precisa de novo build.
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.
-- =============================================================================

-- 1. Parâmetro ------------------------------------------------------------------

insert into public.parametro (chave, valor, descricao) values
  ('conversa_resposta_intencao', '{"validade_minutos": 30}',
   '[v4.8, R6c, D-29] Resposta manual com autor: por quantos minutos vale a intenção de envio gravada quando a pessoa toca em "Abrir no WhatsApp" na conversa do app. Se a mensagem humana chegar pelo webhook nesta conversa, com o mesmo texto, dentro desse prazo, ela recebe o nome de quem tocou. Passado o prazo, ou com o texto mudado, a mensagem fica como "Equipe". Aceita minutos inteiros maiores que zero [confirmar: Leonardo e Edilaine].')
on conflict (chave) do nothing;

-- 2. Intenção de envio -----------------------------------------------------------

create table if not exists privado.conversa_resposta_intencao (
  id          uuid primary key default gen_random_uuid(),
  criado_em   timestamptz not null default now(),
  conversa_id uuid not null references public.conversa(id) on delete cascade,
  perfil_id   uuid not null references public.perfil(id),
  texto_hmac  text not null,
  expira_em   timestamptz not null,
  usada_em    timestamptz,
  mensagem_id uuid references public.mensagem(id) on delete set null
);
comment on table privado.conversa_resposta_intencao is '[0086, D-29] Intenção de envio da resposta manual: quem tocou em "Abrir no WhatsApp", em qual conversa, com o HMAC (chave do Vault) do texto normalizado e a validade. Nunca guarda o texto. Linha vence e é apagada; o webhook que casa grava o autor em mensagem.enviada_por_perfil_id. Só por função, sem grant.';
create index if not exists conversa_resposta_intencao_conversa_id_idx on privado.conversa_resposta_intencao (conversa_id);
create index if not exists conversa_resposta_intencao_perfil_id_idx on privado.conversa_resposta_intencao (perfil_id);
create index if not exists conversa_resposta_intencao_mensagem_id_idx on privado.conversa_resposta_intencao (mensagem_id) where mensagem_id is not null;
create index if not exists conversa_resposta_intencao_expira_idx on privado.conversa_resposta_intencao (expira_em);
-- uma intenção viva por pessoa, conversa e texto: tocar de novo só renova a validade
create unique index if not exists conversa_resposta_intencao_viva_uk
  on privado.conversa_resposta_intencao (conversa_id, perfil_id, texto_hmac) where usada_em is null;
alter table privado.conversa_resposta_intencao enable row level security;
revoke all on privado.conversa_resposta_intencao from public, anon, authenticated, service_role;

-- 3. Texto normalizado e HMAC ------------------------------------------------------
-- Antes de tudo o texto é cortado no teto e mascarado como o n8n faz com o que
-- chega pelo webhook (CPF e cartão saem "[... ocultado]", 20 mil caracteres):
-- sem isso, resposta com documento nunca casaria. A máscara é idempotente.
-- Espaço e quebra de linha repetidos viram um espaço e as pontas saem: o
-- WhatsApp pode mexer nisso ao enviar. Acento, maiúscula e pontuação contam.
-- O HMAC usa a chave auditoria_hmac do Vault (nunca hash puro: o texto pode
-- citar o que a família contou). Sem a chave, recusa (55000).

create or replace function privado.texto_resposta_hmac(texto text) returns text
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select privado.hmac_auditoria(
    pg_catalog.btrim(pg_catalog.regexp_replace(
      privado.mascarar_documentos(pg_catalog.left(texto_resposta_hmac.texto, 20000)),
      '[[:space:]]+', ' ', 'g')));
$$;
comment on function privado.texto_resposta_hmac(text) is '[0086] HMAC-SHA256 (chave auditoria_hmac do Vault) do texto cortado em 20 mil caracteres, com CPF e cartão mascarados e sem espaço repetido nas pontas e no meio. Chave da casa entre a intenção de envio e a mensagem que volta pelo webhook. Sem grant.';
revoke execute on function privado.texto_resposta_hmac(text) from public, anon, authenticated, service_role;

-- 3b. A validade, lida num lugar só ---------------------------------------------------
-- Inteiro maior que zero em parametro.conversa_resposta_intencao.validade_minutos;
-- qualquer outra coisa (ausente, texto, decimal, zero, negativo) vira nulo. Sem
-- piso nem teto escritos aqui: quem manda é o valor do parâmetro.

create or replace function privado.intencao_resposta_minutos() returns integer
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_min integer;
begin
  begin
    v_min := (privado.agente_parametro('conversa_resposta_intencao') ->> 'validade_minutos')::integer;
  exception when others then
    return null;
  end;
  return case when v_min > 0 then v_min end;
end;
$$;
comment on function privado.intencao_resposta_minutos() is '[0086] Validade da intenção de envio, em minutos: parametro.conversa_resposta_intencao.validade_minutos quando é inteiro maior que zero; nulo nos demais casos. Sem grant.';
revoke execute on function privado.intencao_resposta_minutos() from public, anon, authenticated, service_role;

-- 4. Gravar a intenção -------------------------------------------------------------

create or replace function api.registrar_intencao_resposta(conversa_id uuid, texto text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_uid    uuid := auth.uid();
  v_texto  text := nullif(pg_catalog.btrim(registrar_intencao_resposta.texto), '');
  v_min    integer;
  v_expira timestamptz;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);

  if v_texto is null then
    raise exception 'api.registrar_intencao_resposta: o texto é obrigatório'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.conversa c where c.id = registrar_intencao_resposta.conversa_id) then
    raise exception 'api.registrar_intencao_resposta: conversa % não existe', registrar_intencao_resposta.conversa_id
      using errcode = 'P0002';
  end if;

  -- sem o parâmetro (ou com valor que não é inteiro maior que zero), não há o que gravar
  v_min := privado.intencao_resposta_minutos();
  if v_min is null then
    raise exception 'api.registrar_intencao_resposta: falta conversa_resposta_intencao.validade_minutos no parâmetro (inteiro maior que zero)'
      using errcode = '22023';
  end if;
  v_expira := pg_catalog.now() + pg_catalog.make_interval(mins => v_min);

  -- o que venceu não serve a ninguém: sai junto
  delete from privado.conversa_resposta_intencao i where i.expira_em < pg_catalog.now();

  insert into privado.conversa_resposta_intencao (conversa_id, perfil_id, texto_hmac, expira_em)
  values (registrar_intencao_resposta.conversa_id, v_uid, privado.texto_resposta_hmac(v_texto), v_expira)
  on conflict (conversa_id, perfil_id, texto_hmac) where usada_em is null
  do update set expira_em = excluded.expira_em;

  return pg_catalog.jsonb_build_object('ok', true, 'expira_em', v_expira);
end;
$$;
comment on function api.registrar_intencao_resposta(uuid, text) is '[0086, D-29] Grava a intenção de envio da resposta manual: a pessoa tocou em "Abrir no WhatsApp" com este texto. Guarda só o HMAC do texto, a pessoa, a conversa e a validade (conversa_resposta_intencao.validade_minutos). Quando a mensagem humana chegar pelo webhook com o mesmo texto dentro da validade, ela recebe o nome de quem tocou. Comercial, coordenação ou diretoria, AAL pela regra do perfil. Tocar de novo só renova a validade.';

-- 5. Casar a mensagem que voltou ----------------------------------------------------
-- Devolve a pessoa e dá a intenção por usada. Zero ou duas pessoas com o mesmo
-- texto vivo na conversa: nada casa. Só quem ainda atende pode ser o autor.

create or replace function privado.casar_intencao_resposta(conversa_id uuid, texto text)
  returns table (intencao_id uuid, perfil_id uuid)
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_hmac   text := privado.texto_resposta_hmac(casar_intencao_resposta.texto);
  v_n      integer;
  v_id     uuid;
  v_perfil uuid;
begin
  select pg_catalog.count(distinct i.perfil_id) into v_n
    from privado.conversa_resposta_intencao i
   where i.conversa_id = casar_intencao_resposta.conversa_id
     and i.texto_hmac = v_hmac
     and i.usada_em is null
     and i.expira_em > pg_catalog.now()
     and privado.pode_atender_conversa(i.perfil_id);
  if v_n <> 1 then
    return;
  end if;

  update privado.conversa_resposta_intencao u
     set usada_em = pg_catalog.now()
   where u.id = (select i.id
                   from privado.conversa_resposta_intencao i
                  where i.conversa_id = casar_intencao_resposta.conversa_id
                    and i.texto_hmac = v_hmac
                    and i.usada_em is null
                    and i.expira_em > pg_catalog.now()
                    and privado.pode_atender_conversa(i.perfil_id)
                  limit 1
                  for update skip locked)
  returning u.id, u.perfil_id into v_id, v_perfil;
  if v_id is null then
    return;
  end if;
  intencao_id := v_id;
  perfil_id := v_perfil;
  return next;
end;
$$;
comment on function privado.casar_intencao_resposta(uuid, text) is '[0086] Casa a mensagem humana que voltou pelo webhook com a intenção de envio viva da mesma conversa e do mesmo texto (HMAC do texto normalizado). Uma pessoa só: devolve o perfil e marca a intenção como usada. Nenhuma ou duas pessoas: não devolve nada. Sem grant; chamada por agente.registrar_mensagem.';
revoke execute on function privado.casar_intencao_resposta(uuid, text) from public, anon, authenticated, service_role;

-- 6. A validade para a tela e os grants da api ---------------------------------------
-- O comercial não lê parametro pela RLS: a tela só consegue dizer "em até N
-- minutos" por aqui. Função própria (e não mais uma chave em
-- api.atendimento_conversas) para não redefinir a leitura da 0076.

create or replace function api.intencao_resposta_minutos() returns integer
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return privado.intencao_resposta_minutos();
end;
$$;
comment on function api.intencao_resposta_minutos() is '[0086, D-29] Por quantos minutos vale a intenção de envio da resposta manual (parametro.conversa_resposta_intencao.validade_minutos), para a tela dizer quando o nome aparece. Nulo quando o parâmetro falta ou não é inteiro maior que zero. Comercial, coordenação ou diretoria, AAL pela regra do perfil. Existe porque o comercial não lê parametro pela RLS.';

revoke execute on function api.registrar_intencao_resposta(uuid, text) from public, anon, service_role;
grant execute on function api.registrar_intencao_resposta(uuid, text) to authenticated;
revoke execute on function api.intencao_resposta_minutos() from public, anon, service_role;
grant execute on function api.intencao_resposta_minutos() to authenticated;

-- 7. agente.registrar_mensagem: a mensagem humana ganha autor ------------------------
-- Mesma função da 0027 (a definição vigente; a 0016 tem a anterior). Muda só o
-- passo 5 (agora 5a e 5b), que casa a intenção de envio, e o comentário. Antes
-- de aplicar, conferir que nenhuma migration posterior à 0027 redefine a função.

create or replace function agente.registrar_mensagem(
  jid           text,
  direcao       text,
  enviado_por   text,
  conteudo      text,
  tipo          text,
  wa_message_id text,
  nome_whatsapp text,
  telefone      text,
  lid           text,
  nome_contato  text
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  -- teto técnico de segurança (não é regra de negócio): o mesmo de
  -- LIMITE_TEXTO_MENSAGEM em n8n/src/code/mascarar-documentos.js
  c_limite_texto constant integer := 20000;
  v_jid        text := nullif(pg_catalog.btrim(registrar_mensagem.jid), '');
  v_lid        text := nullif(pg_catalog.btrim(registrar_mensagem.lid), '');
  v_msg_id     text := nullif(pg_catalog.btrim(registrar_mensagem.wa_message_id), '');
  v_tipo       text := coalesce(nullif(pg_catalog.btrim(registrar_mensagem.tipo), ''), 'texto');
  v_nome_wa    text := privado.campo_livre(registrar_mensagem.nome_whatsapp);
  v_contato    text := privado.campo_livre(registrar_mensagem.nome_contato);
  v_cortado    boolean := coalesce(pg_catalog.length(registrar_mensagem.conteudo) > c_limite_texto, false);
  v_direcao    public.direcao_mensagem;
  v_por        public.enviado_por;
  v_tel        text;
  v_c          public.conversa;
  v_existente  uuid;
  v_primeira   boolean;
  v_mensagem   uuid;
  v_fam        uuid;
  v_pessoa     uuid;
  v_norm       text;
  v_estado     jsonb;
  v_intencao   uuid;
  v_autor      uuid;
begin
  perform privado.agente_contexto();

  if v_jid is null and v_lid is null and nullif(pg_catalog.btrim(registrar_mensagem.telefone), '') is null then
    raise exception 'registrar_mensagem: informe jid, lid ou telefone' using errcode = '22023';
  end if;
  v_direcao := registrar_mensagem.direcao::public.direcao_mensagem;
  v_por := registrar_mensagem.enviado_por::public.enviado_por;
  if (v_direcao = 'entrada') <> (v_por = 'cliente') then
    raise exception 'registrar_mensagem: entrada é sempre da família (cliente) e saída nunca é' using errcode = '22023';
  end if;

  v_tel := privado.telefone_e164(registrar_mensagem.telefone);
  if v_tel is null and v_jid like '%@s.whatsapp.net' then
    v_tel := privado.telefone_e164(pg_catalog.split_part(v_jid, '@', 1));
  end if;

  -- mensagem já registrada (a UAZAPI reenvia o evento): nada muda
  if v_msg_id is not null then
    select m.conversa_id into v_existente from public.mensagem m where m.wa_message_id = v_msg_id;
    if found then
      v_estado := privado.agente_estado_conversa(v_existente);
      return pg_catalog.jsonb_build_object(
        'ok', true, 'conversa_id', v_existente, 'duplicada', true, 'primeira_mensagem', false,
        'classificacao', v_estado ->> 'classificacao',
        'numero_equipe', (v_estado ->> 'numero_equipe')::boolean,
        'numero_plantao', (v_estado ->> 'numero_plantao')::boolean,
        'agrupamento_segundos', privado.agente_parametro_numero('agente_debounce_segundos'));
    end if;
  end if;

  if v_direcao = 'entrada' then
    -- 1. entrada: LID, telefone, jid
    if v_lid is not null then
      select c.* into v_c from public.conversa c
      where c.wa_lid = v_lid
      order by c.ultima_entrada_em desc nulls last, c.criado_em desc
      limit 1 for update;
    end if;
    if v_c.id is null and v_tel is not null then
      select c.* into v_c from public.conversa c
      where privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)
      order by c.ultima_entrada_em desc nulls last, c.criado_em desc
      limit 1 for update;
    end if;
    if v_c.id is null and v_jid is not null then
      select c.* into v_c from public.conversa c where c.wa_jid = v_jid for update;
    end if;
  else
    -- 1. saída: jid, telefone e, só quando o chat é o próprio LID (ou não
    --    veio jid), o LID
    if v_jid is not null then
      select c.* into v_c from public.conversa c where c.wa_jid = v_jid for update;
    end if;
    if v_c.id is null and v_tel is not null then
      select c.* into v_c from public.conversa c
      where privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)
      order by c.ultima_entrada_em desc nulls last, c.criado_em desc
      limit 1 for update;
    end if;
    if v_c.id is null and v_lid is not null and (v_jid is null or v_jid = v_lid) then
      select c.* into v_c from public.conversa c
      where c.wa_lid = v_lid
      order by c.ultima_entrada_em desc nulls last, c.criado_em desc
      limit 1 for update;
    end if;
  end if;

  if v_c.id is null then
    -- 2a. conversa nova (on conflict: duas mensagens do mesmo contato
    --     chegando juntas não criam duas conversas)
    insert into public.conversa (canal, wa_jid, wa_lid, telefone_e164, nome_whatsapp, nome_contato_salvo,
                                 iniciada_por, primeira_msg_em)
    values ('whatsapp', v_jid, v_lid, v_tel, case when v_direcao = 'entrada' then v_nome_wa end, v_contato,
            v_por, pg_catalog.now())
    on conflict (wa_jid) do nothing
    returning * into v_c;
    if v_c.id is null then
      select c.* into v_c from public.conversa c where c.wa_jid = v_jid for update;
    end if;
  else
    -- 2b. o mesmo contato pode trocar de @s.whatsapp.net para @lid: o jid
    --     mais recente fica nesta conversa (wa_jid é único; uma conversa
    --     antiga com o mesmo jid perde o jid, que não é mais dela). O LID da
    --     entrada é o da família e substitui o guardado; o da saída só
    --     preenche o que falta.
    if v_jid is not null and v_c.wa_jid is distinct from v_jid then
      update public.conversa c set wa_jid = null where c.wa_jid = v_jid and c.id <> v_c.id;
    end if;
    update public.conversa c
       set wa_jid = coalesce(v_jid, c.wa_jid),
           wa_lid = case when v_direcao = 'entrada' then coalesce(v_lid, c.wa_lid) else coalesce(c.wa_lid, v_lid) end,
           telefone_e164 = coalesce(c.telefone_e164, v_tel),
           nome_whatsapp = case when v_direcao = 'entrada' and v_nome_wa is not null then v_nome_wa else c.nome_whatsapp end,
           nome_contato_salvo = coalesce(v_contato, c.nome_contato_salvo),
           iniciada_por = coalesce(c.iniciada_por, v_por),
           primeira_msg_em = coalesce(c.primeira_msg_em, pg_catalog.now())
     where c.id = v_c.id
    returning * into v_c;
  end if;

  -- 3. conversa sem família: liga à família de quem tem o mesmo telefone
  if v_c.familia_id is null and v_c.telefone_e164 is not null then
    select privado.familia_vigente(p.familia_id), p.id
      into v_fam, v_pessoa
    from public.pessoa p
    join public.familia f on f.id = p.familia_id
    where privado.telefone_normalizado(p.telefone_e164) = privado.telefone_normalizado(v_c.telefone_e164)
    order by (f.mesclada_em_id is null) desc, f.criado_em desc
    limit 1;
    if v_fam is not null then
      update public.conversa c
         set familia_id = v_fam,
             pessoa_id = case when exists (select 1 from public.pessoa p where p.id = v_pessoa and p.familia_id = v_fam)
                              then v_pessoa else c.pessoa_id end
       where c.id = v_c.id
      returning * into v_c;
    end if;
  end if;

  -- 4. convenção do nome salvo (PRD 11.5)
  v_norm := privado.normalizar_local(v_c.nome_contato_salvo);
  if v_norm like '%paciente fechada%' and v_c.classificacao in ('nao_classificado', 'lead') then
    update public.conversa c set classificacao = 'cliente' where c.id = v_c.id returning * into v_c;
  elsif v_norm like '%paciente potencial%' and v_c.classificacao = 'nao_classificado' then
    update public.conversa c set classificacao = 'lead' where c.id = v_c.id returning * into v_c;
  end if;

  -- 5. mensagem, cortada no teto e mascarada, sem duplicar pelo wa_message_id
  v_primeira := not exists (select 1 from public.mensagem m where m.conversa_id = v_c.id);

  -- 5a. [0086, D-29] resposta da equipe que voltou pelo webhook: se alguém
  --     tocou em "Abrir no WhatsApp" no app com este mesmo texto, a mensagem
  --     leva o nome dessa pessoa. Sem intenção, ou com duas pessoas no mesmo
  --     texto, fica sem autor ("Equipe"). O n8n manda tipo "outro" quando a UAZAPI
--     traz um tipo que ele não conhece mas há texto (rota de texto do fluxo 3).
--     Falha aqui nunca impede o registro.
  if v_direcao = 'saida' and v_por = 'humano' and v_tipo in ('texto', 'outro') then
    begin
      select k.intencao_id, k.perfil_id into v_intencao, v_autor
        from privado.casar_intencao_resposta(v_c.id, registrar_mensagem.conteudo) k;
    exception when others then
      v_intencao := null;
      v_autor := null;
    end;
  end if;

  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, wa_message_id, enviada_por_perfil_id)
  values (v_c.id, v_direcao, v_por, v_tipo,
          privado.mascarar_documentos(pg_catalog.left(registrar_mensagem.conteudo, c_limite_texto)), v_msg_id, v_autor)
  on conflict (wa_message_id) do nothing
  returning id into v_mensagem;

  -- 5b. a intenção só fica usada se a mensagem entrou; senão volta a valer
  if v_intencao is not null then
    update privado.conversa_resposta_intencao i
       set mensagem_id = v_mensagem,
           usada_em = case when v_mensagem is null then null else i.usada_em end
     where i.id = v_intencao;
  end if;

  if v_mensagem is not null then
    if v_direcao = 'entrada' then
      update public.conversa c set ultima_entrada_em = pg_catalog.now() where c.id = v_c.id;
    else
      update public.conversa c set ultima_saida_em = pg_catalog.now() where c.id = v_c.id;
    end if;
  end if;

  -- 6. [P47] código de origem do link wa.me, só na primeira mensagem da
  --    conversa (texto já cortado no teto e sem mascarar: o código não é
  --    documento). Falha na atribuição nunca impede o registro da mensagem.
  if v_mensagem is not null and v_primeira and v_direcao = 'entrada' then
    begin
      perform privado.captacao_registrar_na_conversa(v_c.id, pg_catalog.left(registrar_mensagem.conteudo, c_limite_texto));
    exception when others then
      null;
    end;
  end if;

  v_estado := privado.agente_estado_conversa(v_c.id);
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'conversa_id', v_c.id,
    'mensagem_id', v_mensagem,
    'duplicada', v_mensagem is null,
    'primeira_mensagem', v_primeira and v_mensagem is not null,
    'conteudo_cortado', v_cortado,
    'classificacao', v_estado ->> 'classificacao',
    'numero_equipe', (v_estado ->> 'numero_equipe')::boolean,
    'numero_plantao', (v_estado ->> 'numero_plantao')::boolean,
    'agrupamento_segundos', privado.agente_parametro_numero('agente_debounce_segundos'));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;

comment on function agente.registrar_mensagem(text, text, text, text, text, text, text, text, text, text) is 'Apêndice A [v4.2]: resolve a conversa (entrada: LID, telefone e jid; saída: jid, telefone e o LID só quando o chat é o próprio LID, 0016 N8N-01), cria ou atualiza (wa_jid sempre com o chatid mais recente; na saída o LID só preenche o que falta), liga à família pelo telefone, lê "paciente fechada"/"paciente potencial" do nome salvo, grava a mensagem cortada em 20 mil caracteres e mascarada sem duplicar pelo wa_message_id. [0086, D-29] Mensagem humana de saída com o texto de uma intenção de envio viva da mesma conversa (api.registrar_intencao_resposta) leva o autor em enviada_por_perfil_id; sem casar ou com duas pessoas no mesmo texto, fica sem autor. Devolve {ok, conversa_id, primeira_mensagem, conteudo_cortado, classificacao, numero_equipe, numero_plantao, agrupamento_segundos, duplicada}.';
revoke execute on function agente.registrar_mensagem(text, text, text, text, text, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function agente.registrar_mensagem(text, text, text, text, text, text, text, text, text, text) to n8n_agente;

-- 8. O comentário da coluna de autor ------------------------------------------------

comment on column public.mensagem.enviada_por_perfil_id is '[v4.8, D-29; 0086, R6c] Quem da equipe escreveu a resposta humana: gravada por api.registrar_resposta_conversa quando a resposta sai pelo sistema (0076), ou por agente.registrar_mensagem quando a resposta digitada no aparelho volta pelo webhook com o texto de uma intenção de envio viva (api.registrar_intencao_resposta, 0086). Sem casar, fica nulo e a tela diz "Equipe". Nunca entra no texto que a família recebe (C-44).';
