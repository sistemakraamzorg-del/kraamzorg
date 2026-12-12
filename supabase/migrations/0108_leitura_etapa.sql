-- =============================================================================
-- 0108 · Etapa por leitura da conversa (PRD D-39, item 1)
--
-- A Isadora lê toda conversa de lead, em qualquer modo menos `desligado`
-- (inclusive `humano_comercial` e as conversas que a equipe atende desde o
-- início, contando as mensagens da equipe), e move o lead no funil para a etapa
-- em que a conversa está. Ler não é responder: nada aqui cria mensagem, envio,
-- execução de follow-up ou transferência.
--
--   1. parametro.agente_leitura_etapa: liga e desliga, lista de etapas
--      permitidas por máquina, modelo, confiança mínima, teto por rodada,
--      janela da leitura contínua. Vem DESLIGADO (o prompt novo espera o OK do
--      Leonardo); o dry run do backfill funciona desligado.
--   2. agente.leitura_etapa: a marca de leitura por conversa (até qual
--      mensagem, pelo criado_em, a conversa já foi lida).
--   3. privado.leitura_autorizacao + privado.transicionar: transição não
--      automática (nao_qualificado, sessao_venda_realizada, em_negociacao) só
--      com a autorização que privado.transicionar_por_leitura deixa para a
--      própria transação, numa tabela sem grant. Para qualquer outro chamador
--      nada muda: sem usuário, só transição automática.
--   4. privado.leitura_etapa_caminho: o caminho mais curto na tabela viva de
--      transições, com passos intermediários só no caminho principal e só em
--      etapas permitidas.
--   5. agente.conversas_para_leitura e agente.aplicar_leitura_etapa, só para
--      n8n_agente. O conversa_id vem sempre do banco (da lista), nunca do modelo.
--
-- Teto da lista de etapas, independente do parâmetro (o parâmetro só restringe):
--   p1: em_conversa_ia, qualificado, sessao_venda_agendada,
--       sessao_venda_realizada, nutricao, nao_qualificado, perdido
--   p2: em_negociacao
-- Fora, por efeito colateral ou por fato no sistema:
--   * fora_de_cobertura: decidida por agente.verificar_cobertura (cidade x
--     tabela de cobertura) e muda o retorno da família para a mensagem única
--     cadencia_j_fora_area (agente.followups_devidos).
--   * proposta_enviada: nasce de api.salvar_proposta, que cria o contrato
--     (rascunho); sem ele o formulário do contrato recusa (sem_proposta).
--   * perdido do P2: não tem saída na tabela (a equipe não desfaz) e tira a
--     oportunidade de agente.oportunidade_aberta.
--   * ganho, contrato_gerado e tudo depois: fatos (Autentique, InfinitePay,
--     coordenação).
--
-- Regras de cada movimento (agente.aplicar_leitura_etapa):
--   * só com confiança >= confianca_minima; código de motivo de lista fechada
--     (nunca texto do modelo na linha do tempo);
--   * só para frente no caminho principal (novo, em_conversa_ia, qualificado,
--     sessao_venda_agendada, sessao_venda_realizada); nutricao, perdido e
--     nao_qualificado como saída lateral e a volta delas ao caminho principal,
--     sempre pelo que a tabela de transições permite;
--   * etapa que a equipe moveu (último evento de estágio com sistema = false):
--     só anda para frente no caminho principal, nunca sai para o lado nem volta;
--   * reunião registrada ainda agendada (sessao_venda): não marca realizada (o
--     desfecho no CRM é quem marca, cria a tarefa do Leonardo e muda o modo);
--   * freio da família: a matriz de privado.freio_permite na categoria
--     operacional (a leitura não é automação de envio; não entra no catálogo
--     do PRD 10.1 nem gera automacao_execucao);
--   * cada passo é privado.transicionar, com motivo "leitura_isadora:<código>"
--     no evento da ficha e app.origem = 'leitura_isadora' no log_auditoria.
-- =============================================================================

-- 1. parâmetro ----------------------------------------------------------------
insert into public.parametro (chave, valor, descricao) values
  ('agente_leitura_etapa',
   '{"ativo": false,
     "modelo": "claude-haiku-5-5",
     "esforco": "low",
     "max_tokens": 2048,
     "confianca_minima": "alta",
     "historico_mensagens": 40,
     "max_conversas_por_rodada": 10,
     "janela_horas": 48,
     "etapas_permitidas": {
       "p1": ["em_conversa_ia", "qualificado", "sessao_venda_agendada", "sessao_venda_realizada", "nutricao", "nao_qualificado", "perdido"],
       "p2": ["em_negociacao"]}}'::jsonb,
   '[0108, D-39] Etapa por leitura da conversa. ativo: liga a leitura contínua e o backfill que aplica (o dry run roda desligado). etapas_permitidas por máquina (o banco ainda corta pelo teto da migration 0108). modelo e esforco do classificador; confianca_minima (alta, media ou baixa); historico_mensagens lidas por conversa; max_conversas_por_rodada (teto de chamadas ao modelo por rodada); janela_horas: a leitura contínua só olha conversas com mensagem nova nesse prazo.')
on conflict (chave) do nothing;

-- 2. marca de leitura ------------------------------------------------------------
create table agente.leitura_etapa (
  conversa_id  uuid primary key references public.conversa (id) on delete cascade,
  lida_ate     timestamptz not null,
  lida_em      timestamptz not null default now(),
  resultado    text
);
comment on table agente.leitura_etapa is '[0108, D-39] Marca da etapa por leitura: até qual mensagem (criado_em) a conversa já foi lida e o último resultado (código, nunca texto). Só agente.aplicar_leitura_etapa grava; agente.conversas_para_leitura lê.';
alter table agente.leitura_etapa enable row level security;
revoke all on agente.leitura_etapa from public, anon, authenticated, service_role, n8n_agente;

-- 3. autorização de transição não automática -------------------------------------
create table privado.leitura_autorizacao (
  transacao    bigint not null,
  maquina      privado.maquina_estado not null,
  entidade_id  uuid not null,
  para         text not null,
  criado_em    timestamptz not null default now(),
  primary key (transacao, maquina, entidade_id, para)
);
comment on table privado.leitura_autorizacao is '[0108, D-39] Autorização de uma transição não automática pela leitura da conversa, válida só na transação que a criou (txid). privado.transicionar_por_leitura grava e privado.transicionar consome. Sem grant: nenhum papel chega aqui fora das funções.';
alter table privado.leitura_autorizacao enable row level security;
revoke all on privado.leitura_autorizacao from public, anon, authenticated, service_role, n8n_agente;

-- privado.transicionar: igual à versão viva, mais a autorização da leitura no ramo sem usuário.
create or replace function privado.transicionar(maquina privado.maquina_estado, entidade_id uuid, para text, motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid         uuid := auth.uid();
  v_familia     uuid;
  v_de          text;
  v_p2_atual    text;
  v_regra       privado.transicao_permitida;
  v_pode        boolean;
  v_anterior    text;
  v_motivo      text := nullif(pg_catalog.btrim(transicionar.motivo), '');
  v_tabela      text;
  v_restrito    boolean;
begin
  if transicionar.maquina is null or transicionar.entidade_id is null or transicionar.para is null then
    raise exception 'transicionar: maquina, entidade_id e para são obrigatórios'
      using errcode = '22023';
  end if;

  -- 1. estado atual e família, com a linha travada até o fim da transação
  case transicionar.maquina
    when 'p1', 'p2' then
      v_tabela := 'oportunidade';
      select o.familia_id, o.estagio_p1::text, o.estagio_p2::text
        into v_familia, v_de, v_p2_atual
      from public.oportunidade o
      where o.id = transicionar.entidade_id
      for update;
      if not found then
        raise exception 'transicionar: oportunidade % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;
      if transicionar.maquina = 'p1' and v_p2_atual is not null then
        raise exception 'transicionar: a oportunidade já está no pipeline 2 (estágio %), o pipeline 1 não anda mais', v_p2_atual
          using errcode = '22023';
      end if;
      -- no P2 a origem é o estagio_p2; sem ele, a passagem vem do estagio_p1
      if transicionar.maquina = 'p2' and v_p2_atual is not null then
        v_de := v_p2_atual;
      end if;

    when 'acompanhamento' then
      v_tabela := 'acompanhamento';
      select a.familia_id, a.estado::text
        into v_familia, v_de
      from public.acompanhamento a
      where a.id = transicionar.entidade_id
      for update;
      if not found then
        raise exception 'transicionar: acompanhamento % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;

    when 'visita' then
      v_tabela := 'visita';
      select a.familia_id, v.estado::text
        into v_familia, v_de
      from public.visita v
      join public.acompanhamento a on a.id = v.acompanhamento_id
      where v.id = transicionar.entidade_id
      for update of v;
      if not found then
        raise exception 'transicionar: visita % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;

    when 'p4' then
      v_tabela := 'pos_venda';
      select a.familia_id, pv.estagio::text
        into v_familia, v_de
      from public.pos_venda pv
      join public.acompanhamento a on a.id = pv.acompanhamento_id
      where pv.id = transicionar.entidade_id
      for update of pv;
      if not found then
        raise exception 'transicionar: pos_venda % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;
  end case;

  -- 2. a transição está prevista?
  select t.*
    into v_regra
  from privado.transicao_permitida t
  where t.maquina = transicionar.maquina
    and t.de = v_de
    and t.para = transicionar.para;

  if not found then
    raise exception 'transição não prevista na máquina %: % para % (PRD 7)', transicionar.maquina, coalesce(v_de, 'nulo'), transicionar.para
      using errcode = '22023';
  end if;

  -- 3. quem pede pode?
  if v_uid is null then
    -- chamada de sistema (automação, webhook, agente): só transição automática.
    -- Requisição anônima nunca conta como sistema.
    if coalesce(auth.role(), '') in ('anon', 'authenticated') then
      raise exception 'transicionar: requisição sem usuário identificado'
        using errcode = '42501';
    end if;
    if not v_regra.automatica then
      -- [0108, D-39] única exceção: a leitura da conversa (privado.transicionar_por_leitura)
      -- deixa uma autorização para esta transação, esta oportunidade e este destino, numa
      -- tabela sem grant. A autorização é consumida aqui; sem ela, a regra de sempre.
      delete from privado.leitura_autorizacao a
       where a.transacao = pg_catalog.txid_current()
         and a.maquina = transicionar.maquina
         and a.entidade_id = transicionar.entidade_id
         and a.para = transicionar.para;
      if not found then
        raise exception 'transicionar: % para % na máquina % exige usuário com papel (não é automática)', v_de, transicionar.para, transicionar.maquina
          using errcode = '42501';
      end if;
    end if;
  else
    if v_regra.papel_minimo is null then
      v_pode := exists (
        select 1
        from public.usuario_papel up
        join public.perfil p on p.id = up.usuario_id
        where up.usuario_id = v_uid and p.ativo
      );
    else
      v_pode := privado.tem_papel(v_regra.papel_minimo)
             or (v_de <> 'intercorrencia' and privado.tem_papel('diretoria'))
             or (v_regra.papel_minimo = 'enfermeira' and privado.tem_papel('coordenacao'));
    end if;
    if not v_pode then
      raise exception 'transicionar: % para % na máquina % exige o papel %', v_de, transicionar.para, transicionar.maquina, coalesce(v_regra.papel_minimo::text, 'qualquer papel ativo')
        using errcode = '42501';
    end if;
  end if;

  -- 4. pausas (intercorrencia, suspenso) só voltam para o estado anterior,
  --    e a saída de intercorrencia exige motivo (decisão da coordenação,
  --    PRD 7.2 e 8.3).
  --    "Voltar" = sair da pausa para um estado comum de onde se entra nela
  --    (existe a transição inversa). Ir de uma pausa para a outra, ou da
  --    pausa para uma interrupção, não é voltar e não passa por esta conferência.
  --    O estado anterior é o "de" da última vez que a entidade entrou numa
  --    pausa vindo de um estado comum (ativo → suspenso → intercorrencia →
  --    suspenso só volta para ativo), lido da linha do tempo.
  if v_de = 'intercorrencia' and v_motivo is null then
    raise exception 'transicionar: sair de intercorrencia exige motivo (decisão da coordenação)'
      using errcode = '22023';
  end if;

  if v_de in ('intercorrencia', 'suspenso')
     and transicionar.para not in ('intercorrencia', 'suspenso')
     and exists (
       select 1 from privado.transicao_permitida t
       where t.maquina = transicionar.maquina and t.de = transicionar.para and t.para = v_de
     ) then
    select e.dados ->> 'de'
      into v_anterior
    from public.evento_familia e
    where e.familia_id = v_familia
      and e.tipo = 'estagio'
      and e.dados ->> 'maquina' = transicionar.maquina::text
      and e.dados ->> 'entidade_id' = transicionar.entidade_id::text
      and e.dados ->> 'para' in ('intercorrencia', 'suspenso')
      and e.dados ->> 'de' not in ('intercorrencia', 'suspenso')
    order by e.id desc
    limit 1;

    if v_anterior is distinct from transicionar.para then
      raise exception 'transicionar: de % só volta para o estado anterior (%), não para %', v_de, coalesce(v_anterior, 'desconhecido'), transicionar.para
        using errcode = '22023';
    end if;
  end if;

  -- 5. grava o novo estado. app.transicao marca esta transição exata
  --    (máquina, entidade e destino) só durante o update; o gatilho de
  --    proteção confere a marca e que o update vem da função (dono).
  perform pg_catalog.set_config(
    'app.transicao',
    transicionar.maquina::text || ':' || transicionar.entidade_id::text || ':' || transicionar.para,
    true);

  case transicionar.maquina
    when 'p1' then
      update public.oportunidade
         set estagio_p1 = transicionar.para::public.estagio_p1
       where id = transicionar.entidade_id;
    when 'p2' then
      update public.oportunidade
         set estagio_p2 = transicionar.para::public.estagio_p2,
             pipeline = 2
       where id = transicionar.entidade_id;
    when 'acompanhamento' then
      update public.acompanhamento
         set estado = transicionar.para::public.estado_acompanhamento
       where id = transicionar.entidade_id;
    when 'visita' then
      update public.visita
         set estado = transicionar.para::public.estado_visita
       where id = transicionar.entidade_id;
    when 'p4' then
      update public.pos_venda
         set estagio = transicionar.para::public.estagio_p4
       where id = transicionar.entidade_id;
  end case;

  perform pg_catalog.set_config('app.transicao', '', true);

  -- 6. linha do tempo da ficha 360º. Assistencial e intercorrência são
  --    eventos restritos (PRD 13: evento_familia restrito segue o registro
  --    assistencial). O título é código de estado, não texto de interface.
  v_restrito := transicionar.maquina in ('acompanhamento', 'visita')
             or 'intercorrencia' in (v_de, transicionar.para);

  insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
  values (
    v_familia,
    'estagio',
    v_de || ' → ' || transicionar.para,
    pg_catalog.jsonb_build_object(
      'maquina', transicionar.maquina,
      'entidade_id', transicionar.entidade_id,
      'de', v_de,
      'para', transicionar.para,
      'motivo', v_motivo,
      'sistema', v_uid is null
    ),
    v_restrito,
    v_uid
  );

  -- 7. auditoria da transição (o gatilho privado.auditar também grava o
  --    update da tabela). O motivo é texto livre: vai como "[oculto]" + HMAC.
  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (
    v_uid,
    'transicao',
    v_tabela,
    transicionar.entidade_id::text,
    pg_catalog.jsonb_build_object('maquina', transicionar.maquina, 'estado', v_de),
    privado.auditoria_recortar(
      pg_catalog.jsonb_build_object('maquina', transicionar.maquina, 'estado', transicionar.para, 'motivo', v_motivo),
      array['maquina', 'estado', 'motivo'],
      array['motivo']),
    privado.origem_atual(),
    privado.ip_requisicao()
  );

  return pg_catalog.jsonb_build_object(
    'maquina', transicionar.maquina,
    'entidade_id', transicionar.entidade_id,
    'de', v_de,
    'para', transicionar.para
  );
end;
$function$;


-- 4. caminho e passo -------------------------------------------------------------
create function privado.leitura_etapa_caminho(maquina privado.maquina_estado, de text, para text,
                                              permitidas text[], principal text[])
  returns text[]
  language sql
  stable
  set search_path = ''
  as $$
  with recursive busca(no, caminho) as (
    select leitura_etapa_caminho.de, array[]::text[]
    union all
    select t.para, b.caminho || t.para
    from busca b
    join privado.transicao_permitida t
      on t.maquina = leitura_etapa_caminho.maquina and t.de = b.no
    where t.para = any (leitura_etapa_caminho.permitidas)
      and t.para <> leitura_etapa_caminho.de
      and not (t.para = any (b.caminho))
      -- passo intermediário só no caminho principal: nunca atravessa uma saída lateral
      and (b.no = leitura_etapa_caminho.de or b.no = any (leitura_etapa_caminho.principal))
      -- e nunca anda para trás dentro do caminho principal
      and not (t.para = any (leitura_etapa_caminho.principal) and b.no = any (leitura_etapa_caminho.principal)
               and pg_catalog.array_position(leitura_etapa_caminho.principal, t.para)
                   < pg_catalog.array_position(leitura_etapa_caminho.principal, b.no))
      and pg_catalog.cardinality(b.caminho) < 6
  )
  select b.caminho from busca b
  where b.no = leitura_etapa_caminho.para
  order by pg_catalog.cardinality(b.caminho)
  limit 1
$$;
comment on function privado.leitura_etapa_caminho(privado.maquina_estado, text, text, text[], text[]) is '[0108, D-39] Caminho mais curto de "de" até "para" na tabela viva privado.transicao_permitida, só por etapas de "permitidas" e com passos intermediários só em "principal". Nulo se não houver. Sem grant.';
revoke execute on function privado.leitura_etapa_caminho(privado.maquina_estado, text, text, text[], text[]) from public, anon, authenticated, service_role;

create function privado.transicionar_por_leitura(maquina privado.maquina_estado, oportunidade_id uuid, para text, motivo text)
  returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_automatica boolean;
begin
  if transicionar_por_leitura.maquina not in ('p1', 'p2') then
    raise exception 'transicionar_por_leitura: só p1 e p2' using errcode = '22023';
  end if;
  -- o teto da leitura, independente do parâmetro: nada de fato (contrato, cobrança...)
  if not (transicionar_por_leitura.maquina = 'p1' and transicionar_por_leitura.para in
            ('em_conversa_ia', 'qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada', 'nutricao', 'nao_qualificado', 'perdido'))
     and not (transicionar_por_leitura.maquina = 'p2' and transicionar_por_leitura.para = 'em_negociacao') then
    raise exception 'transicionar_por_leitura: % fora do teto da leitura', transicionar_por_leitura.para using errcode = '42501';
  end if;
  select t.automatica into v_automatica
  from public.oportunidade o
  join privado.transicao_permitida t
    on t.maquina = transicionar_por_leitura.maquina
   and t.de = case when transicionar_por_leitura.maquina = 'p2' then coalesce(o.estagio_p2::text, o.estagio_p1::text) else o.estagio_p1::text end
   and t.para = transicionar_por_leitura.para
  where o.id = transicionar_por_leitura.oportunidade_id;
  if coalesce(v_automatica, true) = false then
    insert into privado.leitura_autorizacao (transacao, maquina, entidade_id, para)
    values (pg_catalog.txid_current(), transicionar_por_leitura.maquina, transicionar_por_leitura.oportunidade_id, transicionar_por_leitura.para)
    on conflict do nothing;
  end if;
  perform pg_catalog.set_config('app.origem', 'leitura_isadora', true);
  return privado.transicionar(transicionar_por_leitura.maquina, transicionar_por_leitura.oportunidade_id,
                              transicionar_por_leitura.para, transicionar_por_leitura.motivo);
end;
$$;
comment on function privado.transicionar_por_leitura(privado.maquina_estado, uuid, text, text) is '[0108, D-39] Um passo da etapa por leitura: confere o teto (p1 sem fora_de_cobertura; p2 só em_negociacao), deixa a autorização da transação quando a transição não é automática, marca app.origem = leitura_isadora e chama privado.transicionar (evento na ficha e log_auditoria saem de lá). Sem grant: só agente.aplicar_leitura_etapa chama.';
revoke execute on function privado.transicionar_por_leitura(privado.maquina_estado, uuid, text, text) from public, anon, authenticated, service_role;

-- 5. funções do agente ------------------------------------------------------------
-- Configuração efetiva: parâmetro cortado pelo teto da migration.
create function privado.leitura_etapa_config() returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  with p as (select coalesce(privado.agente_parametro('agente_leitura_etapa'), '{}'::jsonb) as v)
  select pg_catalog.jsonb_build_object(
    'ativo', coalesce((p.v ->> 'ativo')::boolean, false)
             and coalesce(privado.agente_parametro('agente_modo') #>> '{}', 'desligado') <> 'desligado'
             and coalesce(privado.agente_parametro('agente_motor') #>> '{}', 'n8n') = 'nativo',
    'modelo', p.v ->> 'modelo',
    'esforco', coalesce(p.v ->> 'esforco', 'low'),
    'max_tokens', coalesce((p.v ->> 'max_tokens')::integer, 2048),
    'confianca_minima', coalesce(p.v ->> 'confianca_minima', 'alta'),
    'historico_mensagens', coalesce((p.v ->> 'historico_mensagens')::integer, 40),
    'max_conversas_por_rodada', coalesce((p.v ->> 'max_conversas_por_rodada')::integer, 0),
    'janela_horas', coalesce((p.v ->> 'janela_horas')::integer, 48),
    'etapas_permitidas', pg_catalog.jsonb_build_object(
      'p1', coalesce((select pg_catalog.jsonb_agg(e) from pg_catalog.jsonb_array_elements_text(
                        case when pg_catalog.jsonb_typeof(p.v #> '{etapas_permitidas,p1}') = 'array' then p.v #> '{etapas_permitidas,p1}' else '[]'::jsonb end) e
                      where e in ('em_conversa_ia', 'qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada', 'nutricao', 'nao_qualificado', 'perdido')), '[]'::jsonb),
      'p2', coalesce((select pg_catalog.jsonb_agg(e) from pg_catalog.jsonb_array_elements_text(
                        case when pg_catalog.jsonb_typeof(p.v #> '{etapas_permitidas,p2}') = 'array' then p.v #> '{etapas_permitidas,p2}' else '[]'::jsonb end) e
                      where e in ('em_negociacao')), '[]'::jsonb)))
  from p
$$;
comment on function privado.leitura_etapa_config() is '[0108, D-39] parametro.agente_leitura_etapa com a lista de etapas cortada pelo teto da leitura. ativo só com o parâmetro ligado, agente_modo diferente de desligado e agente_motor = nativo (a leitura roda no servidor do app). Sem grant.';
revoke execute on function privado.leitura_etapa_config() from public, anon, authenticated, service_role;

create function agente.conversas_para_leitura(limite integer, backfill boolean, apos uuid)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg    jsonb := privado.leitura_etapa_config();
  v_lim    integer;
  v_itens  jsonb;
begin
  -- leitura contínua desligada: nada. O backfill lista mesmo desligado (dry run);
  -- quem aplica é agente.aplicar_leitura_etapa, que recusa com a leitura desligada.
  if not coalesce(conversas_para_leitura.backfill, false) and not (v_cfg ->> 'ativo')::boolean then
    return pg_catalog.jsonb_build_object('ok', true, 'ativo', false, 'config', v_cfg, 'itens', '[]'::jsonb);
  end if;
  v_lim := least(greatest(coalesce(conversas_para_leitura.limite, (v_cfg ->> 'max_conversas_por_rodada')::integer), 0), 500);

  with candidatas as (
    select c.id, c.familia_id, o.estagio_p1, o.estagio_p2,
           (select pg_catalog.max(m.criado_em) from public.mensagem m where m.conversa_id = c.id) as ate
    from public.conversa c
    join public.familia f on f.id = c.familia_id
    cross join lateral privado.agente_oportunidade_aberta(c.familia_id) o
    -- lead, ou ainda não classificada mas já ligada a uma família com oportunidade aberta
    -- (a conversa que a equipe atende desde o início e ligou no CRM)
    where c.classificacao in ('lead', 'nao_classificado')
      and f.mesclada_em_id is null
      and o.id is not null
      -- só onde a leitura ainda pode mover alguma coisa (não paga o modelo à toa)
      and ((o.estagio_p2 is null and o.estagio_p1 <> 'sessao_venda_realizada')
           or o.estagio_p2 = 'proposta_enviada')
      and privado.freio_permite('operacional', f.estado_sensivel)
      and (conversas_para_leitura.apos is null or c.id > conversas_para_leitura.apos)
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'conversa_id', x.id,
           'ate', x.ate,
           'maquina', case when x.estagio_p2 is null then 'p1' else 'p2' end,
           'etapa_atual', coalesce(x.estagio_p2::text, x.estagio_p1::text))
         order by x.ordem), '[]'::jsonb)
    into v_itens
  from (
    select k.*, pg_catalog.row_number() over (
             order by case when conversas_para_leitura.backfill then null else k.ate end desc nulls last, k.id) as ordem
    from candidatas k
    left join agente.leitura_etapa l on l.conversa_id = k.id
    where k.ate is not null
      and (l.lida_ate is null or k.ate > l.lida_ate)
      and (coalesce(conversas_para_leitura.backfill, false)
           or k.ate >= pg_catalog.now() - pg_catalog.make_interval(hours => (v_cfg ->> 'janela_horas')::integer))
    order by ordem
    limit v_lim
  ) x;

  return pg_catalog.jsonb_build_object('ok', true, 'ativo', (v_cfg ->> 'ativo')::boolean, 'config', v_cfg, 'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.conversas_para_leitura(integer, boolean, uuid) is '[0108, D-39] Conversas de lead (ou não classificadas já ligadas a uma família com oportunidade aberta) com mensagem nova (de qualquer lado, equipe inclusive) desde a última leitura, numa oportunidade onde a leitura ainda pode mover etapa, fora do freio da família (operacional). Leitura contínua: só com a leitura ativa e mensagem nova dentro de janela_horas, mais recentes primeiro. Backfill: sem janela, mesmo desligada (para o dry run), em ordem de id a partir de "apos". Até "limite" (padrão max_conversas_por_rodada). Devolve config, itens {conversa_id, ate, maquina, etapa_atual}. Só ids e códigos.';
revoke execute on function agente.conversas_para_leitura(integer, boolean, uuid) from public, anon, authenticated, service_role;
grant execute on function agente.conversas_para_leitura(integer, boolean, uuid) to n8n_agente;

create function agente.aplicar_leitura_etapa(conversa_id uuid, etapa text, motivo_codigo text, confianca text,
                                             lida_ate timestamptz, aplicar boolean)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  c_principal constant text[] := array['novo', 'em_conversa_ia', 'qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada'];
  c_motivos   constant text[] := array['conversa_iniciada', 'dados_informados', 'reuniao_marcada', 'reuniao_realizada',
                                       'quer_retorno_depois', 'sem_interesse', 'fechou_com_outro', 'fora_do_perfil',
                                       'negociando_proposta', 'voltou_a_conversar', 'fato_sem_registro', 'sem_mudanca',
                                       'conversa_insuficiente'];
  c_confianca constant text[] := array['baixa', 'media', 'alta'];
  v_cfg      jsonb := privado.leitura_etapa_config();
  v_c        public.conversa;
  v_o        public.oportunidade;
  v_maquina  privado.maquina_estado;
  v_atual    text;
  v_perm     text[];
  v_equipe   boolean;
  v_caminho  text[];
  v_passo    text;
  v_motivo   text;
  v_aplicado boolean := false;
begin
  perform privado.agente_contexto();
  if aplicar_leitura_etapa.aplicar and not (v_cfg ->> 'ativo')::boolean then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'leitura_desligada');
  end if;
  if aplicar_leitura_etapa.motivo_codigo is null or not (aplicar_leitura_etapa.motivo_codigo = any (c_motivos)) then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'motivo_invalido');
  end if;
  if aplicar_leitura_etapa.confianca is null or not (aplicar_leitura_etapa.confianca = any (c_confianca)) then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'confianca_invalida');
  end if;

  select c.* into v_c from public.conversa c where c.id = aplicar_leitura_etapa.conversa_id;
  if not found or v_c.familia_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  v_o := privado.agente_oportunidade_aberta(v_c.familia_id);
  if v_o.id is not null then
    perform 1 from public.oportunidade o where o.id = v_o.id for update;
    select o.* into v_o from public.oportunidade o where o.id = v_o.id;
  end if;

  v_maquina := case when v_o.estagio_p2 is null then 'p1' else 'p2' end;
  v_atual := coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text);
  select coalesce(pg_catalog.array_agg(e), '{}') into v_perm
  from pg_catalog.jsonb_array_elements_text(v_cfg -> 'etapas_permitidas' -> v_maquina::text) e;

  -- decisão (nenhuma escrita até aqui)
  if v_o.id is null then
    v_motivo := 'sem_oportunidade';
  elsif aplicar_leitura_etapa.etapa is null or aplicar_leitura_etapa.etapa = 'manter' or aplicar_leitura_etapa.etapa = v_atual then
    v_motivo := 'manter';
  elsif pg_catalog.array_position(c_confianca, aplicar_leitura_etapa.confianca)
        < coalesce(pg_catalog.array_position(c_confianca, v_cfg ->> 'confianca_minima'), 3) then
    v_motivo := 'confianca_baixa';
  elsif not (aplicar_leitura_etapa.etapa = any (v_perm)) then
    v_motivo := 'etapa_fora_da_lista';
  elsif v_maquina = 'p2' and v_atual <> 'proposta_enviada' then
    -- no P2 a leitura só anda de proposta_enviada (nunca tira de intercorrencia, que é da coordenação)
    v_motivo := 'sem_caminho';
  else
    -- quem moveu por último: a equipe (sistema = false) ou o sistema
    select coalesce(not (e.dados ->> 'sistema')::boolean, false) into v_equipe
    from public.evento_familia e
    where e.familia_id = v_o.familia_id
      and e.tipo = 'estagio'
      and e.dados ->> 'entidade_id' = v_o.id::text
      and e.dados ->> 'maquina' = v_maquina::text
    order by e.id desc
    limit 1;
    v_equipe := coalesce(v_equipe, false);

    if v_maquina = 'p1' and v_atual = any (c_principal) and aplicar_leitura_etapa.etapa = any (c_principal)
       and pg_catalog.array_position(c_principal, aplicar_leitura_etapa.etapa) <= pg_catalog.array_position(c_principal, v_atual) then
      v_motivo := 'nao_volta';
    elsif v_maquina = 'p1' and v_equipe
          and not (v_atual = any (c_principal) and aplicar_leitura_etapa.etapa = any (c_principal)) then
      v_motivo := 'etapa_da_equipe';
    else
      v_caminho := privado.leitura_etapa_caminho(v_maquina, v_atual, aplicar_leitura_etapa.etapa, v_perm,
                                                 case when v_maquina = 'p1' then c_principal else array['em_negociacao'] end);
      if v_caminho is null then
        v_motivo := 'sem_caminho';
      elsif 'sessao_venda_realizada' = any (v_caminho)
            and exists (select 1 from public.sessao_venda s
                        where s.familia_id = privado.familia_vigente(v_o.familia_id) and s.status = 'agendada') then
        v_motivo := 'reuniao_registrada';
      elsif not privado.freio_permite('operacional',
              (select f.estado_sensivel from public.familia f where f.id = privado.familia_vigente(v_o.familia_id))) then
        v_motivo := 'freio';
      end if;
    end if;
  end if;

  if aplicar_leitura_etapa.aplicar then
    if v_motivo is null then
      foreach v_passo in array v_caminho loop
        perform privado.transicionar_por_leitura(v_maquina, v_o.id, v_passo,
                                                 'leitura_isadora:' || aplicar_leitura_etapa.motivo_codigo);
      end loop;
      v_aplicado := true;
    end if;
    insert into agente.leitura_etapa as l (conversa_id, lida_ate, lida_em, resultado)
    values (v_c.id, coalesce(aplicar_leitura_etapa.lida_ate, pg_catalog.now()), pg_catalog.now(),
            case when v_aplicado then 'movida:' || aplicar_leitura_etapa.etapa else v_motivo end)
    on conflict (conversa_id) do update
      set lida_ate = greatest(l.lida_ate, excluded.lida_ate), lida_em = excluded.lida_em, resultado = excluded.resultado;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'aplicado', v_aplicado,
    'proposta', v_motivo is null,
    'maquina', v_maquina,
    'de', v_atual,
    'para', case when v_motivo is null then aplicar_leitura_etapa.etapa end,
    'caminho', case when v_motivo is null then pg_catalog.to_jsonb(v_caminho) end,
    'motivo', v_motivo);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean) is '[0108, D-39] Aplica (aplicar = verdadeiro) ou só propõe (dry run) a etapa que o classificador leu na conversa. Confere confiança mínima, código de motivo de lista fechada, lista de etapas do parâmetro cortada pelo teto, só para frente no caminho principal, etapa movida pela equipe só anda para frente, caminho na tabela viva de transições, reunião registrada ainda agendada e freio da família. Cada passo vai por privado.transicionar_por_leitura (motivo leitura_isadora:<código>). Aplicando, grava a marca de leitura (lida_ate) mesmo sem mover. Nunca cria mensagem. Devolve {ok, aplicado, proposta, maquina, de, para, caminho, motivo}.';
revoke execute on function agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean) to n8n_agente;
