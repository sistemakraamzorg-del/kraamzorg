-- =============================================================================
-- 0087_extracao_confirmar_familia.sql · R6c, ações 16 e 17 (PRD v4.8: D-30, 6.3,
-- 6.10 item 3, 13, O-24)
--
-- Fecha as duas lacunas que a R6 deixou na confirmação da extração (0077):
--
--   a. A DPP confirmada na entrevista entrava só no DOC 1 e nunca chegava a
--      familia.dpp. Agora a coordenação vê a DPP atual e a nova e escolhe
--      também atualizar a DPP da família (api.atualizar_dpp_da_familia).
--   b. Na tela da conversa de orientação só dava para descartar. Agora quem
--      conduziu, a coordenação e a diretoria confirmam (api.confirmar_sugestao_
--      sessao): a DPP pode atualizar a família na hora; o resto fica como
--      confirmado e preenche o DOC 1 quando a entrevista for aberta
--      (api.sugestoes_confirmadas_para_ficha lê, api.marcar_sugestoes_aplicadas marca o que já entrou).
--
-- Nada é gravado sem a confirmação de uma pessoa. A idade gestacional nunca é
-- gravada. A extração continua desligada por parametro.transcricao_extracao_ativa
-- até a aprovação escrita da controladora (L-06).
--
-- Endereço e origem confirmados NÃO gravam em familia (PRD 6.3, O-24): o endereço
-- da família é estruturado e entra no contrato e na visita, e a origem do lead é a
-- atribuição do marketing, sem acesso para a coordenação (13). Ficam confirmados
-- para o DOC 1. O destino de cada campo mora em parametro.transcricao_extracao_
-- destinos; campo fora dele só vai para o DOC 1.
--
-- Mudança de familia.dpp é um update comum: o gatilho recalcular_score_update
-- (0010) recalcula a pontuação, e o radar, a idade gestacional e o alerta das 34
-- semanas leem a coluna (recalculo_alertas_dpp, 0073). Nenhuma mensagem à família
-- e nenhum estágio mudam por isso (6.10, item 3).
--
-- Recria, com a mesma assinatura, privado.extracao_campos e api.sugestoes_extracao
-- da 0077 (a 0077 não é editada). Idempotente: pode ser colada de novo.
-- =============================================================================

-- 1. Colunas -------------------------------------------------------------------
alter table public.sugestao_extracao add column if not exists aplicada_em timestamptz;
alter table public.sugestao_extracao add column if not exists familia_atualizada_em timestamptz;
comment on column public.sugestao_extracao.aplicada_em is '[0087] Quando a sugestão confirmada entrou no DOC 1. Nula e status confirmada: confirmada na conversa de orientação, ainda espera a entrevista ser aberta.';
comment on column public.sugestao_extracao.familia_atualizada_em is '[0087] Quando a DPP confirmada atualizou familia.dpp (PRD 6.3, R6c). Nula: a DPP da família não mudou por esta sugestão.';

-- 2. Parâmetros ----------------------------------------------------------------
insert into public.parametro (chave, valor, descricao) values
  ('transcricao_extracao_destinos', '{"B.data_provavel_do_parto":"familia_dpp"}',
   '[v4.8, R6c] PRD 6.3: para onde, além do DOC 1, a sugestão confirmada pode ir na família, como "bloco.campo": "destino". Hoje só a data provável do parto, para familia.dpp. Campo que não está aqui só vai para o DOC 1. Endereço e origem ficam de fora de propósito (O-24).'),
  ('dpp_confirmada_faixa_dias', '{"antes":60,"depois":300}',
   '[v4.8, R6c] PRD 6.3: faixa aceita para a DPP confirmada atualizar familia.dpp, em dias antes e depois de hoje. Os mesmos limites da ficha do pedido (0051).')
on conflict (chave) do nothing;

-- 3. Destino do campo ----------------------------------------------------------
create or replace function privado.extracao_destino(campo text) returns text
  language sql
  stable
  set search_path = ''
  as $$
  select case when pg_catalog.jsonb_typeof(privado.venda_parametro('transcricao_extracao_destinos')) = 'object'
              then privado.venda_parametro('transcricao_extracao_destinos') ->> extracao_destino.campo end
$$;
comment on function privado.extracao_destino(text) is '[0087] Destino na família do campo "bloco.campo" (parametro.transcricao_extracao_destinos), ou nulo: só DOC 1. Sem grant.';

-- Os campos da 0077, agora com o destino de cada um.
create or replace function privado.extracao_campos() returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'campo', x.endereco,
           'bloco', b.valor ->> 'id',
           'id', c.valor ->> 'id',
           'rotulo', c.valor ->> 'rotulo',
           'tipo', c.valor ->> 'tipo',
           'opcoes', coalesce(c.valor -> 'opcoes', '[]'::jsonb),
           'destino', privado.extracao_destino(x.endereco)) order by x.n), '[]'::jsonb)
  from pg_catalog.jsonb_array_elements_text(
         case when pg_catalog.jsonb_typeof(privado.venda_parametro('transcricao_extracao_campos')) = 'array'
              then privado.venda_parametro('transcricao_extracao_campos') else '[]'::jsonb end
       ) with ordinality as x(endereco, n)
  cross join lateral (
    select i.definicao from public.instrumento i
    where i.codigo = 'DOC1_ENTREVISTA' and i.vigente
    order by i.criado_em desc, i.id limit 1) d
  cross join lateral pg_catalog.jsonb_array_elements(d.definicao -> 'blocos') as b(valor)
  cross join lateral pg_catalog.jsonb_array_elements(b.valor -> 'campos') as c(valor)
  where x.endereco = (b.valor ->> 'id') || '.' || (c.valor ->> 'id')
    and c.valor ->> 'tipo' in ('texto', 'texto_longo', 'data', 'opcao_unica')
    and not coalesce((b.valor ->> 'repete_por_bebe')::boolean, false)
$$;
comment on function privado.extracao_campos() is '[0077, 0087] Campos que a extração pode sugerir: parametro.transcricao_extracao_campos cruzado com o DOC 1 vigente (rótulo, tipo e opções do instrumento) e o destino na família (parametro.transcricao_extracao_destinos). Só texto, texto_longo, data e opcao_unica: a idade gestacional (automático) nunca entra. Sem grant.';

-- 4. A DPP confirmada atualiza a família ----------------------------------------
-- Interna: só as duas funções de api abaixo a chamam, depois de conferir o papel e
-- de confirmar a sugestão. Devolve verdadeiro quando a DPP mudou.
create or replace function privado.extracao_aplicar_dpp(sugestao_id uuid, familia_id uuid) returns boolean
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_s      public.sugestao_extracao;
  v_f      public.familia;
  v_dpp    date;
  v_hoje   date := privado.hoje_sp();
  v_antes  numeric := privado.venda_numero('dpp_confirmada_faixa_dias', 'antes');
  v_depois numeric := privado.venda_numero('dpp_confirmada_faixa_dias', 'depois');
  v_mudou  boolean;
begin
  select s.* into v_s from public.sugestao_extracao s where s.id = extracao_aplicar_dpp.sugestao_id;
  select f.* into v_f from public.familia f where f.id = extracao_aplicar_dpp.familia_id for update;
  if not found or v_f.mesclada_em_id is not null then
    perform privado.venda_recusar('familia_inexistente');
  end if;
  -- Depois do nascimento a DPP é só história: a data que vale é a do nascimento.
  if v_f.data_nascimento is not null then
    perform privado.venda_recusar('nascimento_registrado');
  end if;
  if v_antes is null or v_depois is null then
    perform privado.venda_recusar('parametro_ausente', 'dpp_confirmada_faixa_dias');
  end if;
  begin
    v_dpp := v_s.valor_sugerido::date;
  exception when others then
    v_dpp := null;
  end;
  if v_dpp is null then
    perform privado.venda_recusar('dpp_invalida');
  end if;
  if v_dpp < v_hoje - v_antes::integer or v_dpp > v_hoje + v_depois::integer then
    perform privado.venda_recusar('dpp_fora_da_faixa');
  end if;

  v_mudou := v_f.dpp is distinct from v_dpp;
  if v_mudou then
    update public.familia f set dpp = v_dpp where f.id = v_f.id;
    perform privado.venda_evento(v_f.id, 'dpp_atualizada', 'Data provável do parto atualizada',
      pg_catalog.jsonb_build_object('origem', 'transcricao'));
  end if;
  update public.sugestao_extracao s
     set familia_atualizada_em = coalesce(s.familia_atualizada_em, pg_catalog.now())
   where s.id = v_s.id;
  -- a data é dado sensível: o log guarda só o campo, a origem e se mudou
  perform privado.venda_log('dpp_familia_atualizada', 'familia', v_f.id::text, null,
    pg_catalog.jsonb_build_object('campo', v_s.campo, 'origem', 'transcricao',
                                  'sugestao_id', v_s.id, 'mudou', v_mudou));
  return v_mudou;
end;
$$;
comment on function privado.extracao_aplicar_dpp(uuid, uuid) is '[0087] Grava a DPP da sugestão confirmada em familia.dpp: só família sem nascimento e não mesclada, DPP dentro de parametro.dpp_confirmada_faixa_dias. É um update comum: a pontuação recalcula pelo gatilho, o radar e o alerta das 34 semanas leem a coluna. Evento na linha do tempo e log sem a data. Sem grant.';

-- (a) Na entrevista: a coordenação escolheu também atualizar a DPP da família.
create or replace function api.atualizar_dpp_da_familia(sugestao_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_s       public.sugestao_extracao;
  v_familia uuid;
  v_mudou   boolean;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select s.* into v_s from public.sugestao_extracao s where s.id = atualizar_dpp_da_familia.sugestao_id for update;
  if not found then
    perform privado.venda_recusar('sugestao_inexistente');
  end if;
  -- a família é a da reunião de origem (a sessão muda de família numa mesclagem)
  v_familia := coalesce(
    (select sv.familia_id from public.sessao_venda sv where sv.id = v_s.sessao_venda_id),
    (select cp.familia_id from public.consulta_prenatal cp where cp.id = v_s.consulta_prenatal_id));
  if privado.extracao_destino(v_s.campo) is distinct from 'familia_dpp' then
    perform privado.venda_recusar('sugestao_sem_destino');
  end if;
  -- só o valor que a pessoa confirmou: sugestão corrigida ou descartada não grava
  if v_s.status <> 'confirmada' then
    perform privado.venda_recusar('sugestao_nao_confirmada');
  end if;

  v_mudou := privado.extracao_aplicar_dpp(v_s.id, v_familia);
  -- o campo da entrevista já foi preenchido por quem confirmou
  update public.sugestao_extracao s
     set aplicada_em = coalesce(s.aplicada_em, pg_catalog.now())
   where s.id = v_s.id;
  return pg_catalog.jsonb_build_object('ok', true, 'mudou', v_mudou);
end;
$$;
comment on function api.atualizar_dpp_da_familia(uuid) is '[v4.8, 0087] A coordenação ou a diretoria escolhe, ao confirmar a DPP sugerida na entrevista, atualizar também familia.dpp. Só sugestão confirmada de campo com destino familia_dpp; AAL2; log sem a data. Sem esta chamada a DPP da família não muda.';

-- (b) Na tela da conversa de orientação: confirmar a sugestão.
create or replace function api.confirmar_sugestao_sessao(
  sugestao_id   uuid,
  atualizar_dpp boolean default false
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_s       public.sugestao_extracao;
  v_familia uuid;
  v_mudou   boolean := false;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  -- decide pela mesma função da entrevista: quem pode (coordenação, diretoria e
  -- quem conduziu), só pendente, descarta as outras pendentes do mesmo campo
  perform api.decidir_sugestao_extracao(confirmar_sugestao_sessao.sugestao_id, 'confirmada');

  select s.* into v_s from public.sugestao_extracao s where s.id = confirmar_sugestao_sessao.sugestao_id;
  if v_s.sessao_venda_id is null then
    -- a da consulta pré-natal se confirma na entrevista; a transação inteira volta
    perform privado.venda_recusar('sugestao_da_consulta');
  end if;
  if coalesce(confirmar_sugestao_sessao.atualizar_dpp, false) then
    if privado.extracao_destino(v_s.campo) is distinct from 'familia_dpp' then
      perform privado.venda_recusar('sugestao_sem_destino');
    end if;
    select sv.familia_id into v_familia from public.sessao_venda sv where sv.id = v_s.sessao_venda_id;
    v_mudou := privado.extracao_aplicar_dpp(v_s.id, v_familia);
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'campo', v_s.campo,
    'familia_atualizada', coalesce(confirmar_sugestao_sessao.atualizar_dpp, false), 'mudou', v_mudou);
end;
$$;
comment on function api.confirmar_sugestao_sessao(uuid, boolean) is '[v4.8, 0087] Confirma uma sugestão da conversa de orientação (quem conduziu, coordenação e diretoria; AAL2). Com atualizar_dpp, a DPP também grava em familia.dpp. O resto fica confirmado e preenche o DOC 1 quando a entrevista abrir (api.marcar_sugestoes_aplicadas marca o que entrou). Não grava endereço nem origem na família (O-24).';

-- Marca o que já entrou no DOC 1.
create or replace function api.marcar_sugestoes_aplicadas(familia_id uuid, sugestao_ids uuid[]) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_n integer;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  update public.sugestao_extracao s
     set aplicada_em = pg_catalog.now()
   where s.id = any (coalesce(marcar_sugestoes_aplicadas.sugestao_ids, '{}'::uuid[]))
     and s.status = 'confirmada' and s.aplicada_em is null
     and coalesce((select sv.familia_id from public.sessao_venda sv where sv.id = s.sessao_venda_id),
                  (select cp.familia_id from public.consulta_prenatal cp where cp.id = s.consulta_prenatal_id))
         = marcar_sugestoes_aplicadas.familia_id;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform privado.venda_log('sugestoes_extracao_aplicadas', 'familia', marcar_sugestoes_aplicadas.familia_id::text, null,
      pg_catalog.jsonb_build_object('quantidade', v_n, 'origem', 'transcricao'));
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'quantidade', v_n);
end;
$$;
comment on function api.marcar_sugestoes_aplicadas(uuid, uuid[]) is '[v4.8, 0087] A entrevista avisa que as sugestões confirmadas já entraram no DOC 1 (ou que o campo já tinha resposta). Coordenação e diretoria, AAL2; só sugestão confirmada da família da reunião de origem.';

-- 5. Leitura da entrevista e da tela da conversa ----------------------------------
-- Igual à da 0077, mais a sessão de origem, aplicada_em e familia_atualizada_em em
-- cada sugestão (a tela da conversa mostra se a DPP da família foi atualizada).
create or replace function api.sugestoes_extracao(
  sessao_venda_id      uuid default null,
  consulta_prenatal_id uuid default null,
  familia_id           uuid default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_ativa     boolean := privado.extracao_ativa();
  v_diretoria boolean;
  v_lista     jsonb;
begin
  if sugestoes_extracao.familia_id is not null then
    -- Na entrevista e na tela da conversa: as pendentes da família, da consulta e
    -- da sessão de orientação. A família é a da reunião de origem, não a coluna copiada na busca. O trecho da sessão só vai para quem
    -- conduziu e para a diretoria (PRD 13); a coordenação recebe o campo e o valor.
    perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
    v_diretoria := privado.tem_papel('diretoria');
    if v_ativa then
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', s.id, 'campo', s.campo, 'valor', s.valor_sugerido,
               'trecho', case when s.consulta_prenatal_id is not null or v_diretoria
                                   or sv.conduzida_por is not distinct from auth.uid()
                              then s.trecho end,
               'status', s.status,
               'origem', case when s.sessao_venda_id is not null then 'sessao' else 'prenatal' end,
               'sessao_venda_id', s.sessao_venda_id,
               'criado_em', s.criado_em, 'decidido_em', s.decidido_em,
               'aplicada_em', s.aplicada_em, 'familia_atualizada_em', s.familia_atualizada_em)
               order by s.criado_em, s.id)
        into v_lista
      from public.sugestao_extracao s
      left join public.sessao_venda sv on sv.id = s.sessao_venda_id
      left join public.consulta_prenatal cp on cp.id = s.consulta_prenatal_id
      where coalesce(sv.familia_id, cp.familia_id) = sugestoes_extracao.familia_id
        and s.status = 'pendente';
    end if;
    -- só vai para o log a leitura que devolveu sugestão
    if v_lista is not null then
      perform privado.registrar_leitura('sugestao_extracao', sugestoes_extracao.familia_id::text,
        pg_catalog.jsonb_build_object('funcao', 'api.sugestoes_extracao', 'familia_id', sugestoes_extracao.familia_id));
    end if;
  else
    perform privado.extracao_pode(sugestoes_extracao.sessao_venda_id, sugestoes_extracao.consulta_prenatal_id);
    if v_ativa then
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', s.id, 'campo', s.campo, 'valor', s.valor_sugerido, 'trecho', s.trecho, 'status', s.status,
               'origem', case when s.sessao_venda_id is not null then 'sessao' else 'prenatal' end,
               'sessao_venda_id', s.sessao_venda_id,
               'criado_em', s.criado_em, 'decidido_em', s.decidido_em,
               'aplicada_em', s.aplicada_em, 'familia_atualizada_em', s.familia_atualizada_em)
               order by s.criado_em, s.id)
        into v_lista
      from public.sugestao_extracao s
      where (sugestoes_extracao.sessao_venda_id is not null and s.sessao_venda_id = sugestoes_extracao.sessao_venda_id)
         or (sugestoes_extracao.consulta_prenatal_id is not null and s.consulta_prenatal_id = sugestoes_extracao.consulta_prenatal_id);
    end if;
    if v_lista is not null then
      perform privado.registrar_leitura('sugestao_extracao',
        coalesce(sugestoes_extracao.sessao_venda_id, sugestoes_extracao.consulta_prenatal_id)::text,
        pg_catalog.jsonb_build_object('funcao', 'api.sugestoes_extracao',
          'sessao_venda_id', sugestoes_extracao.sessao_venda_id,
          'consulta_prenatal_id', sugestoes_extracao.consulta_prenatal_id));
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'ativa', v_ativa,
    'campos', case when v_ativa then privado.extracao_campos() else '[]'::jsonb end,
    'sugestoes', coalesce(v_lista, '[]'::jsonb));
end;
$$;
comment on function api.sugestoes_extracao(uuid, uuid, uuid) is '[v4.8, D-30; 0087 acrescenta sessao_venda_id, aplicada_em e familia_atualizada_em] Sugestões da extração de uma reunião (sessão de orientação ou consulta pré-natal) ou as pendentes de uma família, para a entrevista e para a tela da conversa. Por reunião: permissão da transcrição de origem. Por família: coordenação e diretoria, e o trecho que veio da sessão de orientação só para quem a conduziu e para a diretoria (PRD 6.3, 13). AAL2; a leitura que devolve sugestão vai para o log. Com parametro.transcricao_extracao_ativa falso, devolve ativa = false e nenhuma sugestão.';

-- As confirmadas na conversa de orientação que esperam o DOC 1: a entrevista as
-- preenche (só em campo vazio, pelo caminho de quem digita) quando é aberta.
create or replace function api.sugestoes_confirmadas_para_ficha(familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_lista jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.extracao_ativa() then
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'campo', s.campo, 'valor', s.valor_sugerido)
                                order by s.criado_em, s.id)
      into v_lista
    from public.sugestao_extracao s
    left join public.sessao_venda sv on sv.id = s.sessao_venda_id
    left join public.consulta_prenatal cp on cp.id = s.consulta_prenatal_id
    where coalesce(sv.familia_id, cp.familia_id) = sugestoes_confirmadas_para_ficha.familia_id
      and s.status = 'confirmada' and s.aplicada_em is null;
  end if;
  -- só vai para o log a leitura que devolveu sugestão
  if v_lista is not null then
    perform privado.registrar_leitura('sugestao_extracao', sugestoes_confirmadas_para_ficha.familia_id::text,
      pg_catalog.jsonb_build_object('funcao', 'api.sugestoes_confirmadas_para_ficha',
                                    'familia_id', sugestoes_confirmadas_para_ficha.familia_id));
  end if;
  return coalesce(v_lista, '[]'::jsonb);
end;
$$;
comment on function api.sugestoes_confirmadas_para_ficha(uuid) is '[v4.8, 0087] Sugestões confirmadas (na conversa de orientação) que ainda não entraram no DOC 1, de uma família, para a entrevista preencher os campos vazios ao abrir. Coordenação e diretoria, AAL2; sem o trecho; a leitura que devolve algo vai para o log. Com a extração desligada, devolve lista vazia.';

-- 6. Execute -------------------------------------------------------------------
revoke execute on function privado.extracao_destino(text)                  from public, anon, authenticated, service_role;
revoke execute on function privado.extracao_aplicar_dpp(uuid, uuid)        from public, anon, authenticated, service_role;

revoke execute on function api.atualizar_dpp_da_familia(uuid)              from public, anon, service_role;
revoke execute on function api.confirmar_sugestao_sessao(uuid, boolean)    from public, anon, service_role;
revoke execute on function api.marcar_sugestoes_aplicadas(uuid, uuid[])    from public, anon, service_role;
revoke execute on function api.sugestoes_confirmadas_para_ficha(uuid)      from public, anon, service_role;

grant execute on function api.atualizar_dpp_da_familia(uuid)               to authenticated;
grant execute on function api.confirmar_sugestao_sessao(uuid, boolean)     to authenticated;
grant execute on function api.marcar_sugestoes_aplicadas(uuid, uuid[])     to authenticated;
grant execute on function api.sugestoes_confirmadas_para_ficha(uuid)       to authenticated;
