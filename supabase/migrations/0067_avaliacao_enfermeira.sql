-- =============================================================================
-- 0067_avaliacao_enfermeira.sql · Auditoria 2 (Camila, 02/11), itens 42 e 43
--
-- A família escolhe, na pesquisa, a enfermeira que a atendeu, e a resposta
-- fica ligada a ela. A enfermeira vê a média e os comentários das próprias
-- avaliações (sem nome de família, só o mês); coordenação e diretoria veem por
-- enfermeira.
--
--   * privado.pos_venda_enfermeira: vínculo da resposta com a(s) enfermeira(s).
--     Sem grant: só as funções abaixo leem e gravam.
--   * public.pesquisa_abrir passa a devolver as enfermeiras das designações
--     aceitas da família (titular e backup), só id, nome e papel.
--   * public.pesquisa_enviar valida as escolhidas contra as designações da
--     própria família e grava o vínculo. A escolha é opcional: não trava o NPS.
--   * api.avaliacoes_enfermeira(profissional_id): enfermeira (só as próprias),
--     coordenação e diretoria. AAL2. Cada leitura entra no log, só com ids.
--
-- Create or replace mantém os grants de 0024 (só service_role nas public.*).
-- =============================================================================

create table privado.pos_venda_enfermeira (
  pos_venda_id    uuid not null references public.pos_venda(id) on delete cascade,
  profissional_id uuid not null references public.profissional(id),
  papel           public.papel_designacao not null,
  criado_em       timestamptz not null default now(),
  primary key (pos_venda_id, profissional_id)
);
comment on table privado.pos_venda_enfermeira is '[0067] Enfermeira(s) que a família escolheu na pesquisa (titular e backup, se as duas atenderam). Fonte da média e dos comentários por enfermeira. Sem grant: só api.avaliacoes_enfermeira lê.';
create index on privado.pos_venda_enfermeira (profissional_id);
create trigger auditar after insert or update or delete on privado.pos_venda_enfermeira
  for each row execute function privado.auditar('pos_venda_id', 'profissional_id');
alter table privado.pos_venda_enfermeira enable row level security;
revoke all on privado.pos_venda_enfermeira from public, anon, authenticated, service_role;

create or replace function public.pesquisa_abrir(p_token text, p_origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_origem text := privado.pesquisa_origem(p_origem);
  v_pv     public.pos_venda;
  v_f      public.familia;
  v_nome   text;
  v_janela numeric := privado.venda_numero('pesquisa', 'tentativas_janela_minutos');
begin
  if privado.pesquisa_limite(v_origem) then
    return pg_catalog.jsonb_build_object('situacao', 'limite', 'minutos', v_janela,
      'textos', privado.pesquisa_textos(null));
  end if;
  select pv.* into v_pv from public.pos_venda pv
   where p_token is not null and pg_catalog.length(p_token) between 20 and 100
     and pv.pesquisa_token_hash = privado.formulario_hash(p_token)
     and pv.pesquisa_expira_em > pg_catalog.now()
     and pv.estagio = 'pesquisa_enviada';
  if not found then
    insert into privado.pesquisa_tentativa (origem_hmac) values (v_origem);
    return pg_catalog.jsonb_build_object('situacao', 'invalido', 'textos', privado.pesquisa_textos(null));
  end if;
  select f.* into v_f from public.familia f join public.acompanhamento a on a.familia_id = f.id
   where a.id = v_pv.acompanhamento_id;
  -- Freio: a família em qualquer estado sensível ou em não contatar não recebe pesquisa. A
  -- resposta é a mesma do link inválido, e não conta como tentativa recusada.
  if privado.pesquisa_bloqueio(v_f.id) is not null then
    return pg_catalog.jsonb_build_object('situacao', 'invalido', 'textos', privado.pesquisa_textos(null));
  end if;
  v_nome := privado.venda_primeiro_nome((privado.venda_contato(v_f.id)).nome);
  return pg_catalog.jsonb_build_object(
    'situacao', 'valido', 'nome', v_nome,
    'perguntas', coalesce(privado.venda_parametro('pesquisa_perguntas'), '[]'::jsonb),
    'enfermeiras', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', pr.id, 'nome', pr.nome, 'papel', d.papel)
             order by (d.papel = 'titular') desc, pr.nome)
      from public.designacao d join public.profissional pr on pr.id = d.profissional_id
      where d.acompanhamento_id = v_pv.acompanhamento_id and d.status = 'aceita'), '[]'::jsonb),
    'textos', privado.pesquisa_textos(v_nome));
end;
$$;

create or replace function public.pesquisa_enviar(p_token text, p_respostas jsonb, p_origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_origem text := privado.pesquisa_origem(p_origem);
  v_pv     public.pos_venda;
  v_f      public.familia;
  v_perg   jsonb := coalesce(privado.venda_parametro('pesquisa_perguntas'), '[]'::jsonb);
  v_p      jsonb;
  v_val    jsonb;
  v_id     text;
  v_tipo   text;
  v_obrig  boolean;
  v_erros  jsonb := '{}'::jsonb;
  v_limpo  jsonb := '{}'::jsonb;
  v_nps    integer;
  v_dep    boolean;
  v_img    boolean;
  v_class  public.classificacao_nps;
  v_enf    jsonb := coalesce(p_respostas -> 'enfermeiras', '[]'::jsonb);
  v_e      text;
begin
  if privado.pesquisa_limite(v_origem) then
    return pg_catalog.jsonb_build_object('situacao', 'limite',
      'minutos', privado.venda_numero('pesquisa', 'tentativas_janela_minutos'));
  end if;
  select pv.* into v_pv from public.pos_venda pv
   where p_token is not null and pg_catalog.length(p_token) between 20 and 100
     and pv.pesquisa_token_hash = privado.formulario_hash(p_token)
     and pv.pesquisa_expira_em > pg_catalog.now()
     and pv.estagio = 'pesquisa_enviada'
  for update;
  if not found then
    insert into privado.pesquisa_tentativa (origem_hmac) values (v_origem);
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;
  select f.* into v_f from public.familia f join public.acompanhamento a on a.familia_id = f.id
   where a.id = v_pv.acompanhamento_id;
  if privado.pesquisa_bloqueio(v_f.id) is not null then
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;
  if pg_catalog.jsonb_typeof(p_respostas) is distinct from 'object' then
    return pg_catalog.jsonb_build_object('situacao', 'corrigir', 'erros', '{"respostas":"obrigatorio"}'::jsonb);
  end if;

  -- validação pelas perguntas cadastradas; chave desconhecida é descartada
  for v_p in select e.value from pg_catalog.jsonb_array_elements(v_perg) e loop
    v_id := v_p ->> 'id';
    v_tipo := v_p ->> 'tipo';
    v_obrig := coalesce((v_p ->> 'obrigatoria')::boolean, false);
    v_val := p_respostas -> v_id;
    if v_val is null or pg_catalog.jsonb_typeof(v_val) = 'null'
       or (pg_catalog.jsonb_typeof(v_val) = 'string' and pg_catalog.btrim(v_val #>> '{}') = '') then
      if v_obrig then
        v_erros := v_erros || pg_catalog.jsonb_build_object(v_id, 'obrigatorio');
      end if;
      continue;
    end if;
    if v_tipo = 'escala_0_10' then
      if pg_catalog.jsonb_typeof(v_val) = 'number' and (v_val #>> '{}') ~ '^(10|[0-9])$' then
        v_limpo := v_limpo || pg_catalog.jsonb_build_object(v_id, v_val);
        if v_id = 'nps' then v_nps := (v_val #>> '{}')::integer; end if;
      else
        v_erros := v_erros || pg_catalog.jsonb_build_object(v_id, 'invalido');
      end if;
    elsif v_tipo = 'sim_nao' then
      if pg_catalog.jsonb_typeof(v_val) = 'boolean' then
        v_limpo := v_limpo || pg_catalog.jsonb_build_object(v_id, v_val);
        if v_id = 'depoimento_autorizado' then v_dep := (v_val #>> '{}')::boolean; end if;
        if v_id = 'autorizacao_imagem' then v_img := (v_val #>> '{}')::boolean; end if;
      else
        v_erros := v_erros || pg_catalog.jsonb_build_object(v_id, 'invalido');
      end if;
    elsif v_tipo = 'opcao' then
      if pg_catalog.jsonb_typeof(v_val) = 'string'
         and exists (select 1 from pg_catalog.jsonb_array_elements(v_p -> 'opcoes') o where o.value ->> 'valor' = v_val #>> '{}') then
        v_limpo := v_limpo || pg_catalog.jsonb_build_object(v_id, v_val);
      else
        v_erros := v_erros || pg_catalog.jsonb_build_object(v_id, 'invalido');
      end if;
    elsif v_tipo = 'texto' then
      if pg_catalog.jsonb_typeof(v_val) = 'string' and pg_catalog.length(v_val #>> '{}') <= 2000 then
        v_limpo := v_limpo || pg_catalog.jsonb_build_object(v_id, pg_catalog.to_jsonb(pg_catalog.btrim(v_val #>> '{}')));
      else
        v_erros := v_erros || pg_catalog.jsonb_build_object(v_id, 'invalido');
      end if;
    end if;
  end loop;
  -- enfermeiras escolhidas: só quem tem designação aceita nesta família (opcional)
  if pg_catalog.jsonb_typeof(v_enf) <> 'array' or pg_catalog.jsonb_array_length(v_enf) > 5 then
    v_erros := v_erros || '{"enfermeiras":"invalido"}'::jsonb;
  else
    for v_e in select e.value #>> '{}' from pg_catalog.jsonb_array_elements(v_enf) e loop
      if v_e is null or not exists (
           select 1 from public.designacao d
            where d.acompanhamento_id = v_pv.acompanhamento_id and d.status = 'aceita'
              and d.profissional_id::text = v_e) then
        v_erros := v_erros || '{"enfermeiras":"invalido"}'::jsonb;
      end if;
    end loop;
  end if;
  if v_erros <> '{}'::jsonb then
    return pg_catalog.jsonb_build_object('situacao', 'corrigir', 'erros', v_erros);
  end if;
  if v_nps is null then
    return pg_catalog.jsonb_build_object('situacao', 'corrigir', 'erros', '{"nps":"obrigatorio"}'::jsonb);
  end if;

  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'formulario', true);
  end if;
  v_class := privado.pesquisa_classificar(v_nps);

  update public.pos_venda pv
     set respostas = v_limpo, nps = v_nps, classificacao = v_class,
         depoimento_autorizado = v_dep, autorizacao_imagem = v_img,
         pesquisa_respondida_em = pg_catalog.now(), pesquisa_token_hash = null
   where pv.id = v_pv.id;
  insert into privado.pos_venda_enfermeira (pos_venda_id, profissional_id, papel)
  select distinct on (d.profissional_id) v_pv.id, d.profissional_id, d.papel
    from public.designacao d
   where d.acompanhamento_id = v_pv.acompanhamento_id and d.status = 'aceita'
     and d.profissional_id::text in (select e.value #>> '{}' from pg_catalog.jsonb_array_elements(v_enf) e)
   order by d.profissional_id, (d.papel = 'titular') desc
  on conflict do nothing;
  perform privado.transicionar('p4', v_pv.id, 'pesquisa_respondida', 'Pesquisa respondida');
  perform privado.transicionar('p4', v_pv.id, 'classificado', 'NPS classificado');
  perform privado.pesquisa_agir(v_pv.id);
  return pg_catalog.jsonb_build_object('situacao', 'recebido');
end;
$$;

comment on function public.pesquisa_abrir(text, text) is '[P42, 0067] Abre a pesquisa pública: token de uso único, validade, fase, limite por origem e freio como em 0024. Devolve o primeiro nome, as perguntas, os textos aprovados e as enfermeiras das designações aceitas da família (id, nome e papel). Só service_role.';
comment on function public.pesquisa_enviar(text, jsonb, text) is '[P42, 0067] Recebe a pesquisa pública como em 0024 e, se vierem enfermeiras em respostas.enfermeiras, confere cada uma contra as designações aceitas da família e grava o vínculo em privado.pos_venda_enfermeira. Só service_role.';

-- Avaliações por enfermeira. Sem profissional_id: coordenação e diretoria recebem
-- o resumo de todas; a enfermeira recebe o das próprias. Com profissional_id:
-- o resumo e os comentários dela. Comentário = "destaque" e "sugestao" da
-- pesquisa; nunca o nome nem o id da família, só o mês da resposta.
create function api.avaliacoes_enfermeira(profissional_id uuid default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_gestao boolean;
  v_alvo   uuid := avaliacoes_enfermeira.profissional_id;
  v_resumo jsonb;
  v_itens  jsonb := '[]'::jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria', 'enfermeira']::public.papel_usuario[], true);
  v_gestao := privado.tem_papel('coordenacao') or privado.tem_papel('diretoria');
  if not v_gestao then
    select pr.id into v_alvo from public.profissional pr where pr.usuario_id = auth.uid() and pr.ativa;
    if v_alvo is null or (avaliacoes_enfermeira.profissional_id is not null and avaliacoes_enfermeira.profissional_id <> v_alvo) then
      raise exception 'acesso negado: a enfermeira só vê as próprias avaliações' using errcode = '42501';
    end if;
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'profissional_id', pr.id, 'nome', pr.nome, 'respostas', coalesce(x.respostas, 0),
           'media', x.media, 'promotores', coalesce(x.promotores, 0), 'detratores', coalesce(x.detratores, 0))
           order by pr.nome), '[]'::jsonb)
    into v_resumo
    from public.profissional pr
    left join lateral (
      select count(*)::integer as respostas, round(avg(pv.nps), 1) as media,
             count(*) filter (where pv.classificacao = 'promotor')::integer as promotores,
             count(*) filter (where pv.classificacao = 'detrator')::integer as detratores
        from privado.pos_venda_enfermeira ve join public.pos_venda pv on pv.id = ve.pos_venda_id
       where ve.profissional_id = pr.id and pv.nps is not null) x on true
   where pr.funcao <> 'coordenacao' and (v_alvo is null or pr.id = v_alvo)
     and (v_alvo is not null or x.respostas > 0 or pr.ativa);

  if v_alvo is not null then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'mes', pg_catalog.to_char(pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo', 'YYYY-MM'),
             'nota', pv.nps, 'papel', ve.papel,
             'destaque', nullif(pg_catalog.btrim(pv.respostas ->> 'destaque'), ''),
             'sugestao', nullif(pg_catalog.btrim(pv.respostas ->> 'sugestao'), ''))
             order by pv.pesquisa_respondida_em desc), '[]'::jsonb)
      into v_itens
      from privado.pos_venda_enfermeira ve join public.pos_venda pv on pv.id = ve.pos_venda_id
     where ve.profissional_id = v_alvo and pv.nps is not null;
    if privado.origem_atual() is null then
      perform pg_catalog.set_config('app.origem', 'app', true);
    end if;
    perform privado.equipe_log('avaliacoes_enfermeira_lidas', 'profissional', v_alvo::text, null, null);
  end if;
  return pg_catalog.jsonb_build_object('resumo', v_resumo, 'itens', v_itens);
end;
$$;
comment on function api.avaliacoes_enfermeira(uuid) is '[0067] Média do NPS, promotores, detratores e (com a enfermeira escolhida) comentários mês a mês das avaliações ligadas a ela na pesquisa, sem nome nem id de família. Enfermeira: só a própria. Coordenação e diretoria: todas. AAL2. Grava a leitura no log (só ids).';

revoke execute on function api.avaliacoes_enfermeira(uuid) from public, anon, service_role;
grant execute on function api.avaliacoes_enfermeira(uuid) to authenticated;
