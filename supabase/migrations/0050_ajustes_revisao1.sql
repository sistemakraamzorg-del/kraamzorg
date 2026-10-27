-- =============================================================================
-- 0050_ajustes_revisao1.sql · ajustes comerciais da Revisão 1 (reunião de 15/10,
-- decisões do Gabriel em 21/10; PRD 3.2, 6.3, 22.2 C-01, C-04, C-05)
--
-- 1. Taxa de deslocamento proporcional aos dias do pacote: a taxa cadastrada na
--    cidade (ou na região) vale para parametro.taxa_deslocamento_dias_base dias
--    (6). Pacote de 12 dias paga o dobro; de 8 dias, 8/6 da taxa, arredondado ao
--    centavo (R$ 350 vira R$ 466,67). privado.taxa_deslocamento faz a conta e é
--    usada pela proposta e pelo contrato (api.salvar_proposta grava o valor
--    proporcional no contrato).
-- 2. Pacote fora do padrão (ex.: 8 dias): pacote.sob_medida. Entra na proposta
--    como qualquer pacote ativo, com taxa proporcional, e fica fora da lista de
--    planos da Isadora (privado.agente_planos), que só oferece os da
--    apresentação.
-- 3. Cartão em até 4x sem juros: nova versão de preço de cada pacote vigente
--    com parcelas_max_sem_juros abaixo de 4. A versão atual é só fechada
--    (vigência até ontem), nunca editada em preço ou parcelas; contrato antigo
--    continua na versão dele. Não existe opção de juros por conta do cliente.
-- 4. Pix com 5% automático: a condição "Pix à vista" deixa de pedir aprovação
--    (C-04 revisado no PRD). Desconto manual continua pedindo aprovação da
--    diretoria. api.salvar_proposta passa a ler o requer_aprovacao da condição
--    em vez de exigir aprovação para todo percentual.
--
-- Funções redefinidas com a mesma assinatura e os mesmos grants:
-- api.proposta, api.salvar_proposta (0018) e privado.agente_planos (0013).
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('taxa_deslocamento_dias_base', '6',
   'Revisão 1 (15/10): a taxa de deslocamento cadastrada na cidade ou na região vale para este número de dias. A proposta cobra a taxa proporcional aos dias do pacote (taxa x dias / este número, arredondado ao centavo).')
on conflict (chave) do nothing;

alter table public.pacote add column sob_medida boolean not null default false;
comment on column public.pacote.sob_medida is 'Revisão 1 (15/10): pacote com duração fora do padrão (ex.: 8 dias), criado pela diretoria para uma proposta. Entra na proposta e no contrato, nunca na lista de planos da Isadora nem na apresentação.';

create function privado.taxa_deslocamento(cidade_id uuid, dias integer) returns integer
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_base  integer;
  v_dias  numeric := privado.venda_numero('taxa_deslocamento_dias_base');
begin
  select coalesce(nullif(c.taxa_deslocamento_centavos, 0), r.taxa_deslocamento_centavos, 0)
    into v_base
  from public.cidade c
  left join public.regiao r on r.id = c.regiao_id
  where c.id = taxa_deslocamento.cidade_id;
  v_base := coalesce(v_base, 0);
  if v_base = 0 or taxa_deslocamento.dias is null then
    return v_base;
  end if;
  if v_dias is null or v_dias <= 0 then
    raise exception 'venda:parametro_ausente taxa_deslocamento_dias_base' using errcode = 'P0001';
  end if;
  return pg_catalog.round(v_base::numeric * taxa_deslocamento.dias / v_dias)::integer;
end;
$$;
comment on function privado.taxa_deslocamento(uuid, integer) is 'Revisão 1 (15/10): taxa de deslocamento em centavos para um pacote de N dias. Base: taxa da cidade, ou da região quando a cidade tem zero (mesma regra de privado.agente_cobertura). Proporcional a parametro.taxa_deslocamento_dias_base, arredondada ao centavo. Dias nulo devolve a taxa base. Sem grant.';
revoke execute on function privado.taxa_deslocamento(uuid, integer) from public, anon, authenticated, service_role;

create or replace function privado.agente_planos() returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'pacote_id', p.id,
           'chave', privado.agente_chave_plano(p.nome),
           'nome', p.nome,
           'linha', p.linha,
           'dias', p.dias,
           'horas_por_visita', pg_catalog.trim_scale(v.horas_por_visita),
           'horas_totais', pg_catalog.trim_scale(p.dias * v.horas_por_visita),
           'valor_centavos', v.valor_centavos,
           'valor', privado.formatar_reais(v.valor_centavos),
           'parcelas', v.parcelas_max_sem_juros,
           'valor_parcela_centavos', pg_catalog.round(v.valor_centavos::numeric / greatest(v.parcelas_max_sem_juros, 1))::bigint,
           'valor_parcela', privado.formatar_reais(pg_catalog.round(v.valor_centavos::numeric / greatest(v.parcelas_max_sem_juros, 1))::bigint),
           'parcela_texto', v.parcelas_max_sem_juros::text || 'x de '
                            || privado.formatar_reais(pg_catalog.round(v.valor_centavos::numeric / greatest(v.parcelas_max_sem_juros, 1))::bigint),
           'destaque', v.destaque,
           'pagina', p.pagina_pdf,
           'gemelar', p.gemelar)
         order by p.ordem, p.nome), '[]'::jsonb)
  from public.pacote p
  join public.pacote_versao v on v.pacote_id = p.id
  where p.ativo
    and not p.sob_medida
    and v.vigencia_inicio <= privado.agente_hoje()
    and (v.vigencia_fim is null or v.vigencia_fim >= privado.agente_hoje())
$$;

create or replace function api.proposta(oportunidade_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_o        public.oportunidade;
  v_f        public.familia;
  v_k        public.contrato;
  v_cidade   jsonb;
  v_contrato jsonb;
  v_hoje     date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  v_cond     public.condicao_comercial;
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'diretoria']::public.papel_usuario[], true);

  select o.* into v_o from public.oportunidade o where o.id = proposta.oportunidade_id;
  if not found then
    perform privado.venda_recusar('oportunidade_inexistente');
  end if;
  if privado.tem_papel('financeiro') and not privado.tem_papel('comercial') and not privado.tem_papel('diretoria')
     and not exists (select 1 from public.contrato k where k.familia_id = v_o.familia_id) then
    raise exception 'venda:sem_permissao financeiro só vê família com contrato (PRD 13)' using errcode = '42501';
  end if;
  select f.* into v_f from public.familia f where f.id = v_o.familia_id;

  select pg_catalog.jsonb_build_object('nome', c.nome, 'uf', c.uf, 'atendida', c.atendida,
           'requer_confirmacao', c.requer_confirmacao,
           'taxa_centavos', privado.taxa_deslocamento(c.id, null),
           'taxa_dias_base', privado.venda_numero('taxa_deslocamento_dias_base'))
    into v_cidade
  from public.cidade c where c.id = v_f.cidade_id;

  select k.* into v_k
  from public.contrato k
  where k.familia_id = v_f.id and k.status not in ('cancelado', 'distrato')
  order by k.criado_em desc, k.id
  limit 1;

  if v_k.id is not null then
    select c.* into v_cond from public.condicao_comercial c where c.id = v_o.condicao_id;
    v_contrato := pg_catalog.jsonb_build_object(
      'id', v_k.id,
      'status', v_k.status,
      'pacote_versao_id', v_k.pacote_versao_id,
      'contratante_pessoa_id', v_k.contratante_pessoa_id,
      'pagador_pessoa_id', v_k.pagador_pessoa_id,
      'testemunha_pessoa_id', v_k.testemunha_pessoa_id,
      'template_versao', v_k.template_versao,
      'conta', privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas),
      'formulario', pg_catalog.jsonb_build_object(
        'situacao', privado.formulario_situacao(v_k.formulario_token_hash, v_k.formulario_expira_em),
        'expira_em', case when v_k.formulario_token_hash is not null then v_k.formulario_expira_em end,
        'recebido_em', case when v_k.formulario_token_hash is null then v_k.formulario_expira_em end));
  end if;

  return pg_catalog.jsonb_build_object(
    'oportunidade', pg_catalog.jsonb_build_object(
      'id', v_o.id, 'familia_id', v_o.familia_id, 'pipeline', v_o.pipeline,
      'estagio_p1', v_o.estagio_p1, 'estagio_p2', v_o.estagio_p2,
      'para_quem', v_o.para_quem, 'pagador_pessoa_id', v_o.pagador_pessoa_id,
      'condicao_id', v_o.condicao_id, 'desconto_pct', v_o.desconto_pct,
      'plano_interesse_pacote_id', v_o.plano_interesse_pacote_id,
      'pagamento_preferido', v_o.pagamento_preferido,
      'precisa_aprovacao', (v_o.desconto_pct > 0 or coalesce(v_cond.requer_aprovacao, false)),
      'desconto_aprovado', v_o.desconto_aprovado_por is not null,
      'desconto_aprovado_por_nome', privado.venda_nome_perfil(v_o.desconto_aprovado_por)),
    'familia', pg_catalog.jsonb_build_object(
      'id', v_f.id, 'nome', v_f.nome_exibicao, 'dpp', v_f.dpp, 'data_nascimento', v_f.data_nascimento,
      'gemelar', v_f.gemelar, 'estado_sensivel', v_f.estado_sensivel, 'nao_contatar', v_f.nao_contatar,
      'cidade', v_cidade),
    'pessoas', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', p.id, 'nome', p.nome, 'papel', p.papel, 'contato_principal', p.contato_principal)
             order by p.contato_principal desc, p.criado_em, p.id)
      from public.pessoa p where p.familia_id = v_f.id), '[]'::jsonb),
    'pacotes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'pacote_versao_id', pv.id, 'pacote_id', pa.id, 'nome', pa.nome, 'linha', pa.linha,
               'dias', pa.dias, 'gemelar', pa.gemelar, 'horas_por_visita', pv.horas_por_visita,
               'valor_centavos', pv.valor_centavos, 'parcelas_max_sem_juros', pv.parcelas_max_sem_juros,
               'sob_medida', pa.sob_medida, 'taxa_centavos', privado.taxa_deslocamento(v_f.cidade_id, pa.dias))
             order by pa.ordem, pa.nome)
      from public.pacote pa
      join public.pacote_versao pv on pv.pacote_id = pa.id
      where pa.ativo and pv.vigencia_inicio <= v_hoje and (pv.vigencia_fim is null or pv.vigencia_fim >= v_hoje)), '[]'::jsonb),
    'condicoes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', c.id, 'nome', c.nome, 'tipo', c.tipo, 'valor', c.valor, 'requer_aprovacao', c.requer_aprovacao)
             order by c.nome)
      from public.condicao_comercial c where c.ativa), '[]'::jsonb),
    'contrato', v_contrato,
    'formulario_validade_horas', privado.venda_numero('formulario_contrato', 'validade_horas'),
    'pode_editar', privado.tem_papel('comercial') or privado.tem_papel('diretoria'),
    'pode_aprovar', privado.tem_papel('diretoria'));
end;
$$;

create or replace function api.salvar_proposta(
  oportunidade_id   uuid,
  pacote_versao_id  uuid,
  parcelas          integer,
  condicao_id       uuid default null,
  para_quem         text default 'propria',
  pagador_pessoa_id uuid default null,
  pagador_nome      text default null,
  desconto_pct      numeric default 0,
  desconto_motivo   text default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid       uuid := auth.uid();
  v_o         public.oportunidade;
  v_f         public.familia;
  v_pv        public.pacote_versao;
  v_cond      public.condicao_comercial;
  v_k         public.contrato;
  v_gestante  public.pessoa;
  v_pagador   uuid;
  v_testemunha uuid;
  v_hoje      date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  v_pct       numeric := coalesce(salvar_proposta.desconto_pct, 0);
  v_motivo    text := privado.campo_livre(salvar_proposta.desconto_motivo);
  v_max       integer;
  v_taxa      integer := 0;
  v_conta     jsonb;
  v_template  text;
  v_mudou     boolean;
  v_precisa   boolean;
  v_nome_pag  text := privado.campo_livre(salvar_proposta.pagador_nome);
  v_pacote    text;
  v_dias      integer;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select o.* into v_o from public.oportunidade o where o.id = salvar_proposta.oportunidade_id for update;
  if not found then
    perform privado.venda_recusar('oportunidade_inexistente');
  end if;
  if v_o.estagio_p2 is not null and v_o.estagio_p2 not in ('proposta_enviada', 'em_negociacao') then
    perform privado.venda_recusar('proposta_fechada', v_o.estagio_p2::text);
  end if;
  if v_o.estagio_p2 is null and v_o.estagio_p1 not in ('qualificado', 'nutricao', 'sessao_venda_realizada') then
    perform privado.venda_recusar('estagio_nao_permite_proposta', v_o.estagio_p1::text);
  end if;

  select f.* into v_f from public.familia f where f.id = v_o.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;

  v_gestante := privado.venda_gestante(v_f.id);
  if v_gestante.id is null then
    perform privado.venda_recusar('sem_gestante');
  end if;

  select pv.* into v_pv
  from public.pacote_versao pv
  join public.pacote pa on pa.id = pv.pacote_id
  where pv.id = salvar_proposta.pacote_versao_id and pa.ativo
    and pv.vigencia_inicio <= v_hoje and (pv.vigencia_fim is null or pv.vigencia_fim >= v_hoje);
  if not found then
    perform privado.venda_recusar('pacote_fora_de_vigencia');
  end if;
  select pa.nome, pa.dias into v_pacote, v_dias from public.pacote pa where pa.id = v_pv.pacote_id;

  v_max := v_pv.parcelas_max_sem_juros;
  if salvar_proposta.condicao_id is not null then
    select c.* into v_cond from public.condicao_comercial c where c.id = salvar_proposta.condicao_id and c.ativa;
    if not found then
      perform privado.venda_recusar('condicao_inativa');
    end if;
    if v_cond.tipo = 'desconto_pct' then
      if v_pct > 0 then
        perform privado.venda_recusar('desconto_duplo');
      end if;
      v_pct := v_cond.valor;
    elsif v_cond.tipo = 'parcelamento' then
      v_max := greatest(v_max, v_cond.valor::integer);
    end if;
  end if;

  if v_pct < 0 or v_pct > 100 then
    perform privado.venda_recusar('desconto_invalido');
  end if;
  if (salvar_proposta.condicao_id is null or v_cond.tipo <> 'desconto_pct') and v_pct > 0 and v_motivo is null then
    perform privado.venda_recusar('desconto_sem_motivo');
  end if;
  if salvar_proposta.parcelas is null or salvar_proposta.parcelas < 1 or salvar_proposta.parcelas > v_max then
    perform privado.venda_recusar('parcelas_fora_da_condicao', v_max::text);
  end if;

  if salvar_proposta.para_quem is null or salvar_proposta.para_quem not in ('propria', 'presente', 'outro') then
    perform privado.venda_recusar('para_quem_invalido');
  end if;
  if salvar_proposta.para_quem = 'presente' then
    if salvar_proposta.pagador_pessoa_id is not null then
      if not exists (select 1 from public.pessoa p
                     where p.id = salvar_proposta.pagador_pessoa_id and p.familia_id = v_f.id) then
        perform privado.venda_recusar('pagador_invalido');
      end if;
      if salvar_proposta.pagador_pessoa_id = v_gestante.id then
        perform privado.venda_recusar('pagador_igual_gestante');
      end if;
      v_pagador := salvar_proposta.pagador_pessoa_id;
    elsif v_nome_pag is not null then
      insert into public.pessoa (familia_id, papel, nome, criado_por)
      values (v_f.id, 'presenteador', v_nome_pag, v_uid)
      returning id into v_pagador;
    else
      perform privado.venda_recusar('presente_sem_pagador');
    end if;
  end if;

  -- taxa proporcional aos dias do pacote (Revisão 1, 15/10)
  v_taxa := privado.taxa_deslocamento(v_f.cidade_id, v_dias);
  v_conta := privado.venda_calcular(v_pv.valor_centavos, v_taxa, v_pct, salvar_proposta.parcelas);

  -- parceiro como testemunha, prática atual (PRD 6.3) [confirmar]
  select p.id into v_testemunha from public.pessoa p
  where p.familia_id = v_f.id and p.papel = 'parceiro'
  order by p.criado_em, p.id limit 1;

  -- desconto manual sempre pede aprovação; desconto de condição só se a
  -- condição pedir (Pix 5% é automático desde a Revisão 1, C-04)
  v_precisa := (v_pct > 0 and (salvar_proposta.condicao_id is null or v_cond.tipo <> 'desconto_pct'))
            or coalesce(v_cond.requer_aprovacao, false);
  v_mudou := v_o.condicao_id is distinct from salvar_proposta.condicao_id
          or v_o.desconto_pct is distinct from (case when v_cond.tipo = 'desconto_pct' then 0 else v_pct end)
          or v_o.plano_interesse_pacote_id is distinct from v_pv.pacote_id;

  select k.* into v_k from public.contrato k
  where k.familia_id = v_f.id and k.status in ('rascunho', 'aguardando_dados')
  order by k.criado_em desc, k.id limit 1
  for update;
  if found and (v_k.parcelas is distinct from salvar_proposta.parcelas or v_k.pacote_versao_id is distinct from v_pv.id) then
    v_mudou := true;
  end if;

  update public.oportunidade o
     set plano_interesse_pacote_id = v_pv.pacote_id,
         condicao_id = salvar_proposta.condicao_id,
         desconto_pct = case when v_cond.tipo = 'desconto_pct' then 0 else v_pct end,
         desconto_motivo = case when v_pct > 0 then coalesce(v_motivo, v_cond.nome) else null end,
         desconto_aprovado_por = case when not v_precisa then null
                                      when v_mudou then null
                                      else o.desconto_aprovado_por end,
         para_quem = salvar_proposta.para_quem,
         pagador_pessoa_id = v_pagador
   where o.id = v_o.id;

  if v_k.id is null then
    v_template := privado.venda_parametro('contrato_template_versao') #>> '{}';
    if v_template is null then
      perform privado.venda_recusar('template_sem_versao');
    end if;
    insert into public.contrato (familia_id, pacote_versao_id, contratante_pessoa_id, pagador_pessoa_id, testemunha_pessoa_id,
                                 valor_centavos, taxa_deslocamento_centavos, desconto_centavos, parcelas, template_versao,
                                 status, criado_por)
    values (v_f.id, v_pv.id, v_gestante.id, v_pagador, v_testemunha,
            v_pv.valor_centavos, v_taxa, (v_conta ->> 'desconto_centavos')::integer, salvar_proposta.parcelas, v_template,
            'rascunho', v_uid)
    returning * into v_k;
  else
    update public.contrato k
       set pacote_versao_id = v_pv.id,
           contratante_pessoa_id = v_gestante.id,
           pagador_pessoa_id = v_pagador,
           testemunha_pessoa_id = coalesce(k.testemunha_pessoa_id, v_testemunha),
           valor_centavos = v_pv.valor_centavos,
           taxa_deslocamento_centavos = v_taxa,
           desconto_centavos = (v_conta ->> 'desconto_centavos')::integer,
           parcelas = salvar_proposta.parcelas
     where k.id = v_k.id
    returning * into v_k;
  end if;

  if v_o.estagio_p2 is null then
    perform privado.transicionar('p2', v_o.id, 'proposta_enviada', 'Proposta registrada');
  end if;

  perform privado.venda_evento(v_f.id, 'proposta',
    'Proposta registrada: ' || v_pacote || ', ' || privado.formatar_reais((v_conta ->> 'total_centavos')::bigint)
      || ' em ' || salvar_proposta.parcelas || 'x',
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'pacote_versao_id', v_pv.id,
                                  'total_centavos', (v_conta ->> 'total_centavos')::integer,
                                  'parcelas', salvar_proposta.parcelas));
  perform privado.venda_log('proposta_salva', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('oportunidade_id', v_o.id, 'pacote_versao_id', v_pv.id,
                                  'condicao_id', salvar_proposta.condicao_id, 'desconto_pct', v_pct,
                                  'parcelas', salvar_proposta.parcelas, 'para_quem', salvar_proposta.para_quem,
                                  'total_centavos', (v_conta ->> 'total_centavos')::integer,
                                  'precisa_aprovacao', v_precisa));

  return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id, 'conta', v_conta,
                                       'precisa_aprovacao', v_precisa,
                                       'desconto_aprovado', (select o.desconto_aprovado_por is not null
                                                             from public.oportunidade o where o.id = v_o.id));
end;
$$;

-- 3. Cartão em até 4x sem juros: nova versão de preço, sem tocar no preço nem
--    nas parcelas da versão vigente (só a vigência é fechada, como faz a tela de
--    Configurações). Versão que começou hoje fica como está (não há ontem para
--    fechá-la); a diretoria cria a nova versão pela tela.
do $$
declare
  v_hoje date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  v_pv   public.pacote_versao;
begin
  for v_pv in
    select pv.* from public.pacote_versao pv
    where pv.parcelas_max_sem_juros < 4
      and pv.vigencia_inicio < v_hoje
      and (pv.vigencia_fim is null or pv.vigencia_fim >= v_hoje)
    for update
  loop
    update public.pacote_versao set vigencia_fim = v_hoje - 1 where id = v_pv.id;
    insert into public.pacote_versao (pacote_id, valor_centavos, horas_por_visita, parcelas_max_sem_juros,
                                      destaque, vigencia_inicio, vigencia_fim, inclui, nao_inclui, criado_por)
    values (v_pv.pacote_id, v_pv.valor_centavos, v_pv.horas_por_visita, 4,
            v_pv.destaque, v_hoje, v_pv.vigencia_fim, v_pv.inclui, v_pv.nao_inclui, null);
  end loop;
end;
$$;

-- 4. Pix 5% automático, sem aprovação (C-04 revisado).
update public.condicao_comercial
   set requer_aprovacao = false,
       observacao = 'Revisão 1 (15/10, decisão do Gabriel em 21/10): 5% automático no Pix, sem aprovação (C-04, PRD 22.2).'
 where nome = 'Pix à vista' and tipo = 'desconto_pct';

-- Texto do link de pagamento: 3x passa a 4x. Só troca o número; o resto do
-- texto e o status de aprovação ficam como estão.
update public.mensagem_modelo
   set texto = pg_catalog.replace(texto, 'até 3x sem juros', 'até 4x sem juros')
 where chave = 'link_pagamento' and texto like '%até 3x sem juros%';
