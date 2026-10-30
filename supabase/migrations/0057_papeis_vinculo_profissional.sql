-- =============================================================================
-- 0057_papeis_vinculo_profissional.sql · Revisão 1, item 9 (reunião de 15/10)
--
-- Pedido: vários papéis por pessoa; a enfermeira só vê a família designada a
-- ela; a coordenação e a diretoria veem tudo; a designação sai por seleção a
-- partir do cadastro de equipe.
--
-- O que já existia e não muda:
--   * usuario_papel guarda vários papéis por pessoa (0002) e as políticas e
--     privado.autorizar somam os papéis com "ou" (0007).
--   * privado.familias_atribuidas (0007) só devolve as famílias com
--     designação aceita da profissional ligada ao login; as tabelas e as
--     funções de api da enfermeira passam por ela (pgTAP 057 confere).
--   * A designação na tela do radar já é por seleção (api.atribuir_designacao
--     e api.oferecer_designacao, 0021).
--
-- O que faltava, e esta migration acrescenta:
--   1. api.usuarios_para_vincular_profissional(profissional_id): a lista de
--      logins que podem ser ligados a um cadastro de profissional (papel
--      enfermeira ou coordenacao, perfil ativo, sem outro cadastro). A
--      coordenação não lê usuario_papel (só a diretoria lê): a função devolve
--      só id e nome. Sem o vínculo, familias_atribuidas não acha a
--      profissional e a enfermeira não vê família nenhuma.
--   2. api.salvar_profissional (create or replace da versão da 0022, mesma
--      assinatura e grants): o login ligado precisa ter papel enfermeira ou
--      coordenacao, e trocar ou tirar um login já ligado é só da diretoria
--      (muda quem lê o prontuário das famílias da profissional). Ligar um
--      login a um cadastro vazio continua com a coordenação.
--   3. api.definir_papeis(usuario_id, papeis): a diretoria marca e desmarca os
--      papéis de quem já entrou, numa transação só. Ninguém tira de si mesmo
--      o papel diretoria (evita a casa ficar sem quem administre). O gatilho
--      auditar de usuario_papel (0005) grava cada inclusão e exclusão.
--
-- Recusas no padrão da equipe (0022): erro P0001 "equipe:<código>".
-- =============================================================================


-- =============================================================================
-- 1. Lista de logins para o vínculo com o cadastro de profissional
-- =============================================================================

create function api.usuarios_para_vincular_profissional(profissional_id uuid default null)
  returns table (usuario_id uuid, nome text)
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  return query
    select p.id, p.nome
    from public.perfil p
    where p.ativo
      and exists (select 1 from public.usuario_papel up
                  where up.usuario_id = p.id and up.papel in ('enfermeira', 'coordenacao'))
      and not exists (select 1 from public.profissional pr
                      where pr.usuario_id = p.id
                        and pr.id is distinct from usuarios_para_vincular_profissional.profissional_id)
    order by p.nome, p.id;
end;
$$;
comment on function api.usuarios_para_vincular_profissional(uuid) is '[Revisão 1 item 9] Pessoas ativas com papel enfermeira ou coordenacao sem outro cadastro de profissional (o login já ligado ao profissional_id informado entra na lista), para o campo de seleção da Equipe. Só id e nome. Coordenação e diretoria, AAL2.';

revoke execute on function api.usuarios_para_vincular_profissional(uuid) from public, anon, service_role;
grant  execute on function api.usuarios_para_vincular_profissional(uuid) to authenticated;


-- =============================================================================
-- 2. api.salvar_profissional: regras do vínculo login x profissional
-- =============================================================================

create or replace function api.salvar_profissional(
  id                               uuid,
  nome                             text,
  funcao                           text,
  conselho_uf                      text,
  conselho_numero                  text,
  telefone_e164                    text,
  regioes                          uuid[],
  vinculo                          public.vinculo_profissional,
  valor_hora_centavos              integer,
  adicional_deslocamento_centavos  integer,
  ativa                            boolean,
  usuario_id                       uuid default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_id      uuid := salvar_profissional.id;
  v_nome    text := nullif(pg_catalog.btrim(salvar_profissional.nome), '');
  v_numero  text := nullif(pg_catalog.btrim(salvar_profissional.conselho_numero), '');
  v_uf      text := nullif(pg_catalog.upper(pg_catalog.btrim(salvar_profissional.conselho_uf)), '');
  v_tel     text := nullif(pg_catalog.btrim(salvar_profissional.telefone_e164), '');
  v_regioes uuid[] := coalesce(salvar_profissional.regioes, '{}');
  v_antes   public.profissional;
  v_novo    boolean;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if v_nome is null or pg_catalog.length(v_nome) > 120 then
    perform privado.equipe_recusar('nome_obrigatorio');
  end if;
  if salvar_profissional.funcao is null
     or salvar_profissional.funcao not in ('enfermeira_obstetrica', 'enfermeira_neonatal', 'coordenacao') then
    perform privado.equipe_recusar('funcao_invalida');
  end if;
  if v_tel is not null and v_tel !~ '^\+[1-9][0-9]{7,14}$' then
    perform privado.equipe_recusar('telefone_invalido');
  end if;
  if (v_numero is null) <> (v_uf is null) then
    perform privado.equipe_recusar('conselho_incompleto');
  end if;
  if v_uf is not null and v_uf !~ '^[A-Z]{2}$' then
    perform privado.equipe_recusar('conselho_incompleto', 'uf');
  end if;
  if exists (select 1 from pg_catalog.unnest(v_regioes) r(id)
             where not exists (select 1 from public.regiao rg where rg.id = r.id)) then
    perform privado.equipe_recusar('regiao_inexistente');
  end if;
  if salvar_profissional.valor_hora_centavos < 0 or salvar_profissional.adicional_deslocamento_centavos < 0 then
    perform privado.equipe_recusar('valor_invalido');
  end if;
  if salvar_profissional.vinculo is null then
    perform privado.equipe_recusar('vinculo_obrigatorio');
  end if;
  if salvar_profissional.usuario_id is not null
     and not exists (select 1 from public.perfil p where p.id = salvar_profissional.usuario_id) then
    perform privado.equipe_recusar('usuario_inexistente');
  end if;
  if salvar_profissional.usuario_id is not null and exists (
       select 1 from public.profissional o
       where o.usuario_id = salvar_profissional.usuario_id and o.id is distinct from v_id) then
    perform privado.equipe_recusar('usuario_ja_vinculado');
  end if;
  -- [0057] só login de quem faz visita (enfermeira, ou coordenação que também visita)
  if salvar_profissional.usuario_id is not null and not exists (
       select 1 from public.usuario_papel up
       where up.usuario_id = salvar_profissional.usuario_id
         and up.papel in ('enfermeira', 'coordenacao')) then
    perform privado.equipe_recusar('usuario_sem_papel_de_visita');
  end if;

  v_novo := v_id is null or not exists (select 1 from public.profissional p where p.id = v_id);
  if v_id is null then
    v_id := pg_catalog.gen_random_uuid();
  end if;

  if not v_novo then
    select p.* into v_antes from public.profissional p where p.id = v_id for update;
    -- [0057] trocar ou tirar um login já ligado muda quem lê o prontuário das
    -- famílias desta profissional: só a diretoria
    if v_antes.usuario_id is not null
       and v_antes.usuario_id is distinct from salvar_profissional.usuario_id
       and not privado.tem_papel('diretoria') then
      perform privado.equipe_recusar('troca_de_login_so_diretoria');
    end if;
  end if;

  if v_novo then
    insert into public.profissional (id, criado_por, usuario_id, nome, funcao, conselho, conselho_uf, conselho_numero,
                                     telefone_e164, regioes, vinculo, valor_hora_centavos,
                                     adicional_deslocamento_centavos, ativa)
    values (v_id, auth.uid(), salvar_profissional.usuario_id, v_nome, salvar_profissional.funcao,
            case when v_numero is not null then 'COREN' end, v_uf, v_numero,
            v_tel, v_regioes, salvar_profissional.vinculo, salvar_profissional.valor_hora_centavos,
            coalesce(salvar_profissional.adicional_deslocamento_centavos, 0), coalesce(salvar_profissional.ativa, true));
  else
    update public.profissional p
       set usuario_id = salvar_profissional.usuario_id,
           nome = v_nome,
           funcao = salvar_profissional.funcao,
           conselho = case when v_numero is not null then 'COREN' end,
           conselho_uf = v_uf,
           conselho_numero = v_numero,
           telefone_e164 = v_tel,
           regioes = v_regioes,
           vinculo = salvar_profissional.vinculo,
           valor_hora_centavos = salvar_profissional.valor_hora_centavos,
           adicional_deslocamento_centavos = coalesce(salvar_profissional.adicional_deslocamento_centavos, 0),
           ativa = coalesce(salvar_profissional.ativa, p.ativa)
     where p.id = v_id;
  end if;

  -- perfil.profissional_id "se for enfermeira" acompanha o vínculo
  if v_antes.usuario_id is not null and v_antes.usuario_id is distinct from salvar_profissional.usuario_id then
    update public.perfil pf set profissional_id = null
     where pf.id = v_antes.usuario_id and pf.profissional_id = v_id;
  end if;
  if salvar_profissional.usuario_id is not null then
    update public.perfil pf set profissional_id = v_id where pf.id = salvar_profissional.usuario_id;
  end if;

  perform privado.equipe_log(case when v_novo then 'profissional_criada' else 'profissional_alterada' end,
    'profissional', v_id::text, null,
    pg_catalog.jsonb_build_object('ativa', coalesce(salvar_profissional.ativa, true), 'funcao', salvar_profissional.funcao));

  return pg_catalog.jsonb_build_object('ok', true, 'id', v_id, 'nova', v_novo);
end;
$$;
comment on function api.salvar_profissional(uuid, text, text, text, text, text, uuid[], public.vinculo_profissional, integer, integer, boolean, uuid) is '[P37 item 1; 0057] Cadastra ou altera uma profissional (conselho e UF, regiões, vínculo, valor da hora e ajuda de deslocamento em centavos, ativa) e liga ao usuário. Valida função, telefone E.164, regiões e valores; mantém perfil.profissional_id. O login ligado precisa ter papel enfermeira ou coordenacao; trocar ou tirar um login já ligado é só da diretoria (Revisão 1 item 9). Desativar corta o acesso da enfermeira na hora (privado.familias_atribuidas). Coordenação e diretoria, AAL2.';


-- =============================================================================
-- 3. api.definir_papeis: a diretoria ajusta os papéis de quem já entrou
-- =============================================================================

create function api.definir_papeis(usuario_id uuid, papeis public.papel_usuario[])
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_papeis public.papel_usuario[] := coalesce(
    (select pg_catalog.array_agg(distinct x) from pg_catalog.unnest(definir_papeis.papeis) as x where x is not null),
    '{}');
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if definir_papeis.usuario_id is null
     or not exists (select 1 from public.perfil p where p.id = definir_papeis.usuario_id) then
    perform privado.equipe_recusar('usuario_inexistente');
  end if;
  if definir_papeis.usuario_id = auth.uid() and not ('diretoria' = any (v_papeis)) then
    perform privado.equipe_recusar('papel_proprio_diretoria');
  end if;

  delete from public.usuario_papel up
   where up.usuario_id = definir_papeis.usuario_id
     and not (up.papel = any (v_papeis));
  insert into public.usuario_papel (usuario_id, papel)
  select definir_papeis.usuario_id, x from pg_catalog.unnest(v_papeis) as x
  on conflict do nothing;

  return pg_catalog.jsonb_build_object('ok', true, 'papeis', pg_catalog.to_jsonb(v_papeis));
end;
$$;
comment on function api.definir_papeis(uuid, public.papel_usuario[]) is '[Revisão 1 item 9] A diretoria define o conjunto de papéis de uma pessoa (inclui os que faltam e exclui os desmarcados, numa transação). Ninguém tira de si o papel diretoria. Lista vazia deixa a pessoa sem acesso. O gatilho auditar de usuario_papel grava cada mudança. Diretoria, AAL2.';

revoke execute on function api.definir_papeis(uuid, public.papel_usuario[]) from public, anon, service_role;
grant  execute on function api.definir_papeis(uuid, public.papel_usuario[]) to authenticated;
