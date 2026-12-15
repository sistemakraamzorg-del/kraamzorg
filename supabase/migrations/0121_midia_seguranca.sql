-- 0121: segurança da mídia do chat da equipe (PRD D-41 e C-59, R13).
--
-- Três pendências da revisão de segurança do R11:
--
--   1. Limite de taxa por usuário, conferido no servidor, para abrir e para
--      enviar mídia. Reaproveita privado.relacao_limite (0027) com a chave
--      auth.uid() (em HMAC, como as demais) e os tetos em
--      parametro.conversa_midia: aberturas_por_minuto e envios_por_minuto.
--   2. Abrir mídia da família exige a verificação em duas etapas (AAL2),
--      ligada por parametro.conversa_midia.abrir_exige_mfa. Só o valor false
--      desliga; chave ausente exige.
--   3. Cada abertura autorizada grava uma linha em log_auditoria: quem, a ação
--      (leitura) e o id da mensagem. Nunca conteúdo, nome, telefone ou nome de
--      arquivo. Se o log falhar, a função falha e nada é devolvido.
--
-- api.abrir_midia_mensagem confere papel, AAL, limite e grava o log numa
-- chamada só, e é a única que entrega à rota o id da mensagem no provedor:
-- a rota não tem como baixar o arquivo sem passar por ela.
--
-- Abertura: teto ausente ou inválido recusa (fail closed). Envio: teto ausente
-- deixa passar, como o envio de texto, que não tem limite.
--
-- privado.relacao_limite (0027) ganha uma trava por chave (advisory lock até o
-- fim da transação). Sem ela, contar e inserir não era atômico: chamadas
-- paralelas da mesma chave não viam a linha ainda não confirmada umas das
-- outras e todas passavam do teto. A função é a mesma das páginas públicas
-- (captacao, portal_link, candidatura, site_lead), que ganham a trava junto.
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.

alter table privado.limite_publico drop constraint if exists limite_publico_escopo_check;
alter table privado.limite_publico add constraint limite_publico_escopo_check
  check (escopo in ('captacao', 'portal_link', 'candidatura', 'site_lead', 'midia_abrir', 'midia_enviar'));

-- Corpo igual ao da 0027, mais a trava logo depois do HMAC.
create or replace function privado.relacao_limite(escopo text, chave text, maximo integer, janela_minutos integer, registrar boolean default true)
  returns boolean
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hmac  text;
  v_desde timestamptz;
begin
  if relacao_limite.maximo is null or relacao_limite.janela_minutos is null then
    return false;
  end if;
  v_hmac := privado.hmac_auditoria('publico:' || relacao_limite.escopo || ':'
              || coalesce(nullif(pg_catalog.btrim(relacao_limite.chave), ''), 'sem-origem'));
  -- Uma chamada por chave de cada vez: a seguinte espera esta transação
  -- terminar e só então conta, já enxergando a linha confirmada.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_hmac, 0));
  v_desde := pg_catalog.now() - pg_catalog.make_interval(mins => relacao_limite.janela_minutos);
  delete from privado.limite_publico l
   where l.escopo = relacao_limite.escopo
     and l.criado_em < pg_catalog.now() - pg_catalog.make_interval(mins => relacao_limite.janela_minutos * 2);
  if (select pg_catalog.count(*) from privado.limite_publico l
      where l.escopo = relacao_limite.escopo and l.chave_hmac = v_hmac and l.criado_em >= v_desde) >= relacao_limite.maximo then
    return true;
  end if;
  if relacao_limite.registrar then
    insert into privado.limite_publico (escopo, chave_hmac) values (relacao_limite.escopo, v_hmac);
  end if;
  return false;
end;
$$;
comment on function privado.relacao_limite(text, text, integer, integer, boolean) is '[P47/P49/P51, 0121] Verdadeiro quando a chave (origem, e-mail ou usuário, em HMAC) já fez o máximo de chamadas na janela; senão conta esta chamada. Trava por chave até o fim da transação, para o teto valer também com chamadas paralelas. Sem grant.';

-- As chaves novas entram sem trocar o que já estiver configurado (o valor que
-- existe ganha). Sem a linha da 0115, nasce completa.
insert into public.parametro (chave, valor, descricao) values
  ('conversa_midia',
   '{"max_bytes": 4000000, "abrir_exige_mfa": true, "aberturas_por_minuto": 30, "envios_por_minuto": 15}',
   '[R11 e R13, D-41] Mídia da conversa do app (foto, documento, nota de voz). max_bytes: tamanho máximo do arquivo que a equipe envia, em bytes (o app nunca passa de 4000000). abrir_exige_mfa: abrir mídia exige a verificação em duas etapas (só false desliga). aberturas_por_minuto e envios_por_minuto: teto por usuário; sem aberturas_por_minuto ninguém abre mídia, sem envios_por_minuto o envio fica sem teto. O arquivo não é guardado.')
on conflict (chave) do update
  set valor = excluded.valor || public.parametro.valor,
      descricao = excluded.descricao;

create or replace function api.abrir_midia_mensagem(mensagem_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg   jsonb := coalesce(privado.agente_parametro('conversa_midia'), '{}'::jsonb);
  v_max   integer;
  v_tipo  text;
  v_wamid text;
begin
  -- Mesmo recorte da RLS de mensagem (0007), que security definer não aplica.
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if coalesce(v_cfg -> 'abrir_exige_mfa', 'true'::jsonb) <> 'false'::jsonb and not privado.aal2() then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'exige_mfa');
  end if;

  if pg_catalog.jsonb_typeof(v_cfg -> 'aberturas_por_minuto') = 'number' then
    v_max := (v_cfg ->> 'aberturas_por_minuto')::numeric::integer;
  end if;
  if v_max is null or v_max < 1 then
    raise exception 'api.abrir_midia_mensagem: parametro.conversa_midia.aberturas_por_minuto ausente ou inválido'
      using errcode = '55000';
  end if;
  -- Chamadas paralelas do mesmo usuário passam uma de cada vez (trava por
  -- chave em privado.relacao_limite), então o teto vale também em rajada.
  if privado.relacao_limite('midia_abrir', auth.uid()::text, v_max, 1, true) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'limite');
  end if;

  select m.tipo, nullif(pg_catalog.btrim(m.wa_message_id), '')
    into v_tipo, v_wamid
    from public.mensagem m
   where m.id = abrir_midia_mensagem.mensagem_id;
  if v_wamid is null or v_tipo not in ('imagem', 'audio', 'documento', 'video', 'figurinha') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'indisponivel');
  end if;

  -- Antes de devolver: se o log falhar, a função falha e a rota não baixa nada.
  perform privado.registrar_leitura('mensagem_midia', abrir_midia_mensagem.mensagem_id::text, null);

  return pg_catalog.jsonb_build_object('ok', true, 'tipo', v_tipo, 'wa_message_id', v_wamid);
end;
$$;
comment on function api.abrir_midia_mensagem(uuid) is '[0121, D-41, C-59] Porta única para abrir a mídia de uma mensagem da conversa: confere papel (comercial, coordenação ou diretoria), AAL2 quando parametro.conversa_midia.abrir_exige_mfa não é false, o teto aberturas_por_minuto por usuário (privado.relacao_limite; teto ausente recusa com 55000) e grava a leitura em log_auditoria (entidade mensagem_midia, só o id da mensagem) antes de devolver o tipo e o id da mensagem no provedor. Recusas previstas voltam como ok false com motivo exige_mfa, limite ou indisponivel, sem log. Volatile porque grava.';

create or replace function api.conferir_envio_midia() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg jsonb := coalesce(privado.agente_parametro('conversa_midia'), '{}'::jsonb);
  v_max integer;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if pg_catalog.jsonb_typeof(v_cfg -> 'envios_por_minuto') = 'number' then
    v_max := (v_cfg ->> 'envios_por_minuto')::numeric::integer;
  end if;
  -- Sem teto, sem limite (privado.relacao_limite devolve falso), como o texto.
  if privado.relacao_limite('midia_enviar', auth.uid()::text, v_max, 1, true) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'limite');
  end if;
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
comment on function api.conferir_envio_midia() is '[0121, D-41] Limite de taxa do envio de mídia pela conversa: conta a chamada do usuário e devolve ok false, motivo limite, acima de parametro.conversa_midia.envios_por_minuto. Sem o teto, deixa passar. Comercial, coordenação ou diretoria, AAL pela regra do perfil. Volatile porque conta.';

revoke execute on function api.abrir_midia_mensagem(uuid) from public, anon, service_role;
revoke execute on function api.conferir_envio_midia() from public, anon, service_role;
grant execute on function api.abrir_midia_mensagem(uuid) to authenticated;
grant execute on function api.conferir_envio_midia() to authenticated;
