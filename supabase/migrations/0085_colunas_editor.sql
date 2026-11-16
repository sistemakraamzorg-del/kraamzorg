-- =============================================================================
-- 0085_colunas_editor.sql · Revisão 2 da interface (reunião de 10/11/2026)
-- Ação 10 da ata: "ordem das colunas customizável, para a Kraamzorg acrescentar
-- e remover etapas sem depender de desenvolvimento". PRD v4.8 [R6c]: 6.8 e 7.2.
--
-- SQL escrito, NÃO aplicado: depende de revisão humana (CLAUDE.md). Pode ser
-- colado inteiro no SQL Editor; rodar duas vezes dá o mesmo resultado.
--
-- O que muda:
--   1. A diretoria, em Configurações, passa a criar coluna nova, renomear,
--      juntar e separar estágios e remover coluna, além de reordenar e
--      esconder (0071b). O quadro de entrada (pipeline 1) ganha o mesmo, em
--      parametro.pipeline_colunas_p1 (sem linha, vale um estágio por coluna).
--   2. privado.validar_pipeline_colunas(pipeline, valor): o valor tem de ser
--      uma partição do enum do pipeline (cada estágio em uma coluna só, nenhum
--      fora, nenhum inventado), com nome em texto sem travessão e dentro do
--      limite de parametro.pipeline_colunas_rotulo_max. A lista de estágios
--      vem de enum_range: estágio novo de outra migration entra sem mexer aqui.
--   3. api.salvar_pipeline_colunas(pipeline, colunas): só a diretoria com MFA;
--      confere o papel antes de ler o valor, valida e grava em parametro.
--   4. Gatilho em parametro: gravar pipeline_colunas ou pipeline_colunas_p1
--      por outro caminho (a aba Parâmetros, por exemplo) passa pelo mesmo
--      validador.
--   5. api.pipeline_colunas_p1(): o quadro de entrada lê o seu valor, como a
--      0071b faz com api.pipeline_colunas() (que não muda).
--
-- O que NÃO muda: o enum de estágio, transicao_permitida, privado.transicionar
-- e a leitura api.pipeline_colunas(). A coluna é só de exibição: criar etapa de
-- verdade continua pedindo valor de enum, transição e migration.
--
-- Atenção a quem acrescentar valor ao enum estagio_p1 ou estagio_p2 depois
-- desta migration: um update direto de valor em pipeline_colunas que deixe o
-- estágio novo de fora passa a ser recusado. A tela e a leitura não quebram:
-- estágio que falta aparece sozinho (src/modules/crm/pipeline/colunas.ts).
-- =============================================================================


-- =============================================================================
-- 1. Dados
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('pipeline_colunas_rotulo_max',
   '40'::jsonb,
   'Tamanho máximo, em caracteres, do nome de uma coluna dos quadros de vendas (PRD 6.8 [v4.8, R6c]). Vale no editor de Configurações, Colunas de vendas, e na gravação pelo banco.')
on conflict (chave) do nothing;

-- A descrição de 0071b falava só em ordem e esconder.
update public.parametro
   set descricao = 'Colunas do quadro Venda e pré-atendimento, na ordem em que aparecem: estágios que cada uma agrupa, rótulo e se aparece (PRD 7.2). A diretoria cria, renomeia, junta, separa, remove, reordena e esconde coluna em Configurações, Colunas de vendas. Só muda a exibição: todo estágio fica em uma coluna, e criar etapa de verdade continua pedindo migration.'
 where chave = 'pipeline_colunas'
   and descricao = 'Colunas do quadro Venda e pré-atendimento, na ordem em que aparecem: estágios que cada uma agrupa, rótulo e se aparece (PRD 7.2). A diretoria muda a ordem e esconde coluna em Configurações, Colunas de vendas. Só muda a exibição: criar etapa continua pedindo migration.';


-- =============================================================================
-- 2. Validador: o valor é uma partição do enum
-- =============================================================================
-- Recusa em vez de consertar (a tela conserta na leitura, o banco só aceita o
-- que está certo). Estável: lê o enum e o limite de nome; nada grava.

create or replace function privado.validar_pipeline_colunas(p_pipeline smallint, p_valor jsonb) returns void
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_estagios text[];
  v_vistos text[] := array[]::text[];
  v_max integer;
  v_coluna jsonb;
  v_estagio text;
  v_rotulo text;
begin
  if p_pipeline = 1 then
    v_estagios := array(select e::text from pg_catalog.unnest(enum_range(null::public.estagio_p1)) as e);
  elsif p_pipeline = 2 then
    v_estagios := array(select e::text from pg_catalog.unnest(enum_range(null::public.estagio_p2)) as e);
  else
    raise exception 'colunas do quadro: o quadro % não existe', p_pipeline using errcode = '22023';
  end if;

  if p_valor is null or pg_catalog.jsonb_typeof(p_valor) <> 'array' or pg_catalog.jsonb_array_length(p_valor) = 0 then
    raise exception 'colunas do quadro: a lista de colunas está vazia ou estragada' using errcode = '22023';
  end if;

  select case when pg_catalog.jsonb_typeof(p.valor) = 'number' then (p.valor #>> '{}')::numeric::integer end
    into v_max
    from public.parametro p
   where p.chave = 'pipeline_colunas_rotulo_max';

  for v_coluna in select c from pg_catalog.jsonb_array_elements(p_valor) as c loop
    if pg_catalog.jsonb_typeof(v_coluna) <> 'object' then
      raise exception 'colunas do quadro: uma das colunas está estragada' using errcode = '22023';
    end if;
    if exists (select 1 from pg_catalog.jsonb_object_keys(v_coluna) as k where k not in ('estagios', 'rotulo', 'visivel')) then
      raise exception 'colunas do quadro: uma das colunas tem um campo que o quadro não conhece' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(v_coluna -> 'estagios') is distinct from 'array'
       or pg_catalog.jsonb_array_length(v_coluna -> 'estagios') = 0 then
      raise exception 'colunas do quadro: toda coluna precisa de pelo menos uma etapa' using errcode = '22023';
    end if;
    for v_estagio in select pg_catalog.jsonb_array_elements_text(v_coluna -> 'estagios') loop
      if v_estagio is null then
        raise exception 'colunas do quadro: uma das colunas tem etapa vazia' using errcode = '22023';
      end if;
      if v_estagio <> all (v_estagios) then
        raise exception 'colunas do quadro: etapa que não existe neste quadro: %', v_estagio using errcode = '22023';
      end if;
      if v_estagio = any (v_vistos) then
        raise exception 'colunas do quadro: a etapa % está em duas colunas', v_estagio using errcode = '22023';
      end if;
      v_vistos := v_vistos || v_estagio;
    end loop;
    if pg_catalog.jsonb_typeof(v_coluna -> 'visivel') is distinct from 'boolean' then
      raise exception 'colunas do quadro: uma das colunas não diz se aparece' using errcode = '22023';
    end if;
    if v_coluna ? 'rotulo' then
      if pg_catalog.jsonb_typeof(v_coluna -> 'rotulo') <> 'string' then
        raise exception 'colunas do quadro: o nome de uma das colunas não é texto' using errcode = '22023';
      end if;
      v_rotulo := pg_catalog.btrim(v_coluna ->> 'rotulo');
      if v_rotulo = '' then
        raise exception 'colunas do quadro: o nome de uma das colunas está em branco' using errcode = '22023';
      end if;
      if pg_catalog.strpos(v_rotulo, pg_catalog.chr(8211)) > 0 or pg_catalog.strpos(v_rotulo, pg_catalog.chr(8212)) > 0 then
        raise exception 'colunas do quadro: o nome da coluna não leva travessão nem meia-risca' using errcode = '22023';
      end if;
      if v_max is not null and pg_catalog.char_length(v_rotulo) > v_max then
        raise exception 'colunas do quadro: o nome da coluna cabe em até % caracteres', v_max using errcode = '22023';
      end if;
    end if;
  end loop;

  if exists (select 1 from pg_catalog.unnest(v_estagios) as e where e <> all (v_vistos)) then
    raise exception 'colunas do quadro: toda etapa precisa estar em alguma coluna' using errcode = '22023';
  end if;
end;
$$;
comment on function privado.validar_pipeline_colunas(smallint, jsonb) is '[0085] Confere se o valor de pipeline_colunas (quadro 2) ou pipeline_colunas_p1 (quadro 1) é uma partição do enum do pipeline: lista não vazia, cada coluna com estágios do enum sem repetir, visivel booleano, rotulo opcional em texto sem travessão e até pipeline_colunas_rotulo_max caracteres, e nenhum estágio fora. Recusa com 22023. Sem grant.';


-- =============================================================================
-- 3. Gravação pela api e pelo gatilho
-- =============================================================================

create or replace function api.salvar_pipeline_colunas(p_pipeline smallint, p_colunas jsonb) returns void
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  perform privado.validar_pipeline_colunas(p_pipeline, p_colunas);

  insert into public.parametro (chave, valor, descricao, atualizado_por)
  values (
    case p_pipeline when 1 then 'pipeline_colunas_p1' else 'pipeline_colunas' end,
    p_colunas,
    case p_pipeline
      when 1 then 'Colunas do quadro de entrada (pipeline 1), na ordem em que aparecem: estágios que cada uma agrupa, rótulo e se aparece (PRD 7.1 e 7.2). A diretoria edita em Configurações, Colunas de vendas. Sem este parâmetro vale um estágio por coluna. Só muda a exibição.'
      else 'Colunas do quadro Venda e pré-atendimento (PRD 7.2). A diretoria edita em Configurações, Colunas de vendas. Só muda a exibição.'
    end,
    auth.uid()
  )
  on conflict (chave) do update
    set valor = excluded.valor,
        atualizado_por = excluded.atualizado_por;
end;
$$;
comment on function api.salvar_pipeline_colunas(smallint, jsonb) is '[0085] Grava as colunas de exibição de um quadro de vendas (1 entrada, 2 venda e pré-atendimento) em parametro, só a diretoria com MFA. Confere o papel antes de olhar o valor; recusa com 22023 o que não for partição do enum (privado.validar_pipeline_colunas). Não muda estágio, transição nem família.';
revoke execute on function api.salvar_pipeline_colunas(smallint, jsonb) from public, anon, service_role;
grant execute on function api.salvar_pipeline_colunas(smallint, jsonb) to authenticated;

-- Quem grava parametro por outro caminho (a aba Parâmetros, o SQL Editor)
-- passa pelo mesmo validador.
create or replace function privado.validar_parametro_colunas() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.chave = 'pipeline_colunas' then
    perform privado.validar_pipeline_colunas(2::smallint, new.valor);
  elsif new.chave = 'pipeline_colunas_p1' then
    perform privado.validar_pipeline_colunas(1::smallint, new.valor);
  end if;
  return new;
end;
$$;
comment on function privado.validar_parametro_colunas() is 'Gatilho de public.parametro (0085): pipeline_colunas e pipeline_colunas_p1 só gravam o que privado.validar_pipeline_colunas aceita. Sem grant.';

drop trigger if exists validar_colunas on public.parametro;
create trigger validar_colunas
  before insert or update of valor on public.parametro
  for each row execute function privado.validar_parametro_colunas();


-- =============================================================================
-- 4. Leitura do quadro de entrada
-- =============================================================================
-- parametro só é lido pela diretoria (RLS); o quadro é de quem lê oportunidade.

create or replace function api.pipeline_colunas_p1() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'financeiro', 'diretoria']::public.papel_usuario[], false);
  return (select p.valor from public.parametro p where p.chave = 'pipeline_colunas_p1');
end;
$$;
comment on function api.pipeline_colunas_p1() is '[0085] Valor de parametro.pipeline_colunas_p1 (colunas de exibição do quadro de entrada, PRD 7.1) para quem lê oportunidade: comercial, coordenação, financeiro e diretoria. Nulo se o parâmetro não existe; a tela então usa um estágio por coluna.';
revoke execute on function api.pipeline_colunas_p1() from public, anon, service_role;
grant execute on function api.pipeline_colunas_p1() to authenticated;
