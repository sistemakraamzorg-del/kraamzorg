-- =============================================================================
-- 0055_portal_familia_fechado.sql · Revisão 1, item 10 (reunião de 15/10):
-- portal da família visível só para a equipe, sem acesso externo por enquanto.
--
-- Interruptor parametro.portal_familia.externo_ativo (jsonb). Ausente vale
-- falso: o portal nasce FECHADO. Nada é apagado: a equipe continua vendo a
-- tela /portal-familia (lista de acessos e a prévia do bloco) e os acessos
-- que já existem ficam guardados; só a porta externa fecha.
--
-- 1. Seed: a chave entra com falso em relacao_seed.sql. Aqui, a chave é
--    acrescentada aos parâmetros já existentes que ainda não a têm (banco que
--    já tinha o seed da 0027). Os que já a têm não são mexidos.
-- 2. privado.portal_acesso() recusa com 42501 quando o portal está fechado.
--    Como api.portal_familia (e tudo que usa portal_acesso) chama essa função,
--    a família não entra no portal com o interruptor desligado.
-- 3. public.portal_familia_localizar() devolve {"situacao":"fechado"} antes de
--    qualquer outra checagem, sem contar no limite de taxa e sem mandar e-mail.
-- 4. api.portal_familia_liberar() recusa com 'portal_fechado' logo depois do
--    privado.autorizar: nenhum convite (tarefa portal_convite) sai para família
--    enquanto o portal estiver fechado.
--
-- Funções redefinidas com a mesma assinatura (0027). Os grants são os mesmos
-- da 0027 e são repetidos aqui por clareza.
-- =============================================================================

update public.parametro
   set valor = valor || '{"externo_ativo": false}'::jsonb
 where chave = 'portal_familia' and not (valor ? 'externo_ativo');

-- -----------------------------------------------------------------------------
-- 2. Acesso ao portal: fechado para todos (inclusive a equipe, que não é família)
-- -----------------------------------------------------------------------------

-- A linha de acesso do usuário logado, ativa, de família que não foi mesclada.
-- 42501 para quem não é da família de ninguém (inclusive a equipe) e, na
-- Revisão 1, enquanto o acesso externo ao portal estiver fechado.
create or replace function privado.portal_acesso() returns privado.acesso_familia
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_a privado.acesso_familia;
begin
  if not coalesce((privado.venda_parametro('portal_familia') ->> 'externo_ativo')::boolean, false) then
    raise exception 'acesso negado: o portal da família ainda não está aberto para as famílias'
      using errcode = '42501';
  end if;
  select a.* into v_a
  from privado.acesso_familia a
  join public.familia f on f.id = a.familia_id
  where auth.uid() is not null and a.usuario_id = auth.uid() and a.ativo and f.mesclada_em_id is null;
  if not found then
    raise exception 'acesso negado: esta conta não tem acesso ao portal da família'
      using errcode = '42501';
  end if;
  return v_a;
end;
$$;
comment on function privado.portal_acesso() is '[P49] Acesso ativo do usuário logado ao portal da família; 42501 se não houver. Sem grant. [Revisão 1] Interruptor parametro.portal_familia.externo_ativo: com o acesso externo fechado (ausente ou falso), recusa para todos com 42501, sem apagar os acessos.';

revoke all on function privado.portal_acesso() from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Link mágico: fechado responde antes de tudo (sem limite, sem e-mail)
-- -----------------------------------------------------------------------------

create or replace function public.portal_familia_localizar(email text, origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg   jsonb := coalesce(privado.venda_parametro('portal_familia'), '{}'::jsonb);
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(portal_familia_localizar.email, '')));
  v_janela integer := (v_cfg ->> 'link_janela_minutos')::integer;
  v_a     privado.acesso_familia;
  v_f     public.familia;
begin
  -- [Revisão 1] Portal fechado: não conta no limite de taxa e não manda e-mail.
  if not coalesce((privado.venda_parametro('portal_familia') ->> 'externo_ativo')::boolean, false) then
    return pg_catalog.jsonb_build_object('situacao', 'fechado');
  end if;
  if privado.relacao_limite('portal_link', portal_familia_localizar.origem, (v_cfg ->> 'link_max_por_origem')::integer, v_janela, true)
     or (v_email <> '' and privado.relacao_limite('portal_link', v_email, (v_cfg ->> 'link_max_por_email')::integer, v_janela, true)) then
    return pg_catalog.jsonb_build_object('situacao', 'limite', 'minutos', v_janela);
  end if;
  if v_email = '' or pg_catalog.char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return pg_catalog.jsonb_build_object('situacao', 'nao_encontrado');
  end if;

  select a.* into v_a
  from privado.acesso_familia a
  join public.pessoa p on p.id = a.pessoa_id
  where a.ativo and pg_catalog.lower(pg_catalog.btrim(p.email)) = v_email
  order by a.criado_em, a.id limit 1;
  if not found then
    return pg_catalog.jsonb_build_object('situacao', 'nao_encontrado');
  end if;
  select f.* into v_f from public.familia f where f.id = v_a.familia_id;
  -- Família em estado sensível não recebe e-mail do sistema (freio, PRD 8.2);
  -- a resposta é a mesma de e-mail desconhecido.
  if v_f.mesclada_em_id is not null or not privado.freio_permite('operacional', v_f.estado_sensivel) then
    return pg_catalog.jsonb_build_object('situacao', 'nao_encontrado');
  end if;
  return pg_catalog.jsonb_build_object('situacao', 'ok', 'acesso_id', v_a.id);
end;
$$;
comment on function public.portal_familia_localizar(text, text) is '[P49] Passo 1 do link mágico: limite por origem e por e-mail (HMAC) e confere que há acesso ativo para o e-mail do cadastro. Só com resposta ok o servidor pede ao Supabase Auth que envie o link (o e-mail é do Supabase Auth, com o texto de mensagem_modelo portal_email_*; o app não envia e-mail direto). E-mail desconhecido, família em estado sensível e família mesclada respondem igual (nao_encontrado). Só o servidor (service_role). Não devolve o e-mail. [Revisão 1] Com o interruptor parametro.portal_familia.externo_ativo fechado, responde {"situacao":"fechado"} antes de qualquer outra checagem, sem contar no limite e sem e-mail.';

revoke execute on function public.portal_familia_localizar(text, text) from public, anon, authenticated;
grant execute on function public.portal_familia_localizar(text, text) to service_role;

-- -----------------------------------------------------------------------------
-- 4. Liberar acesso: nenhum convite sai com o portal fechado
-- -----------------------------------------------------------------------------

create or replace function api.portal_familia_liberar(pessoa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_p      public.pessoa;
  v_f      public.familia;
  v_a      privado.acesso_familia;
  v_tarefa uuid;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  -- [Revisão 1] Com o acesso externo fechado, nenhum convite sai para família.
  if not coalesce((privado.venda_parametro('portal_familia') ->> 'externo_ativo')::boolean, false) then
    perform privado.relacao_recusar('portal_fechado', 'o acesso externo ao portal está fechado (Revisão 1)');
  end if;
  select p.* into v_p from public.pessoa p where p.id = portal_familia_liberar.pessoa_id;
  if not found then
    perform privado.relacao_recusar('pessoa_inexistente');
  end if;
  select f.* into v_f from public.familia f where f.id = v_p.familia_id;
  if v_f.mesclada_em_id is not null then
    perform privado.relacao_recusar('familia_mesclada');
  end if;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') then
    perform privado.relacao_recusar('freio', 'nenhum convite sai para uma família em estado sensível');
  end if;
  if v_p.papel not in ('mae', 'parceiro', 'acompanhante', 'responsavel') then
    perform privado.relacao_recusar('papel_sem_portal');
  end if;
  if nullif(pg_catalog.btrim(v_p.email), '') is null or v_p.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform privado.relacao_recusar('sem_email', 'a pessoa não tem e-mail válido no cadastro');
  end if;
  if not exists (select 1 from public.contrato k where k.familia_id = v_f.id and k.status = 'assinado') then
    perform privado.relacao_recusar('sem_contrato_assinado');
  end if;

  select a.* into v_a from privado.acesso_familia a where a.pessoa_id = v_p.id;
  if found and v_a.ativo then
    return pg_catalog.jsonb_build_object('ok', true, 'acesso_id', v_a.id, 'ja_liberado', true, 'tarefa_id', null);
  end if;
  if found then
    update privado.acesso_familia a set ativo = true, suspenso_em = null where a.id = v_a.id returning * into v_a;
  else
    insert into privado.acesso_familia (familia_id, pessoa_id, criado_por)
    values (v_f.id, v_p.id, auth.uid()) returning * into v_a;
  end if;

  -- O convite sai por uma pessoa da equipe, pela tarefa com texto sugerido, que
  -- passa pelo freio (nada sai para família em estado sensível).
  v_tarefa := privado.venda_criar_tarefa(
    v_f.id, 'enviar_guia', 'Enviar à ' || coalesce(privado.relacao_primeiro_nome(v_p.nome), 'família') || ' o acesso ao portal',
    auth.uid(), 'normal', pg_catalog.now() + interval '1 day', 'portal_convite',
    pg_catalog.jsonb_build_object('endereco', privado.venda_parametro('portal_familia') ->> 'endereco'),
    'operacional', pg_catalog.jsonb_build_object('acao', 'portal_familia', 'pessoaId', v_p.id));
  perform privado.relacao_log('portal_liberar', 'acesso_familia', v_a.id::text, null,
    pg_catalog.jsonb_build_object('familia_id', v_f.id, 'pessoa_id', v_p.id));
  return pg_catalog.jsonb_build_object('ok', true, 'acesso_id', v_a.id, 'ja_liberado', false, 'tarefa_id', v_tarefa);
end;
$$;
comment on function api.portal_familia_liberar(uuid) is '[P49] Libera o portal para uma pessoa da família: precisa de contrato assinado, e-mail no cadastro e família fora do estado sensível. Cria a tarefa de envio do convite com texto de mensagem_modelo (portal_convite), que segue o freio. Comercial, coordenação e diretoria. [Revisão 1] Com parametro.portal_familia.externo_ativo fechado (ausente ou falso), recusa com portal_fechado antes de qualquer outra checagem: nenhum convite sai.';

revoke execute on function api.portal_familia_liberar(uuid) from public, anon, service_role;
grant execute on function api.portal_familia_liberar(uuid) to authenticated;
