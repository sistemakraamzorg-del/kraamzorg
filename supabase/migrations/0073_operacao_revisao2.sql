-- =============================================================================
-- 0073_operacao_revisao2.sql · Revisão 2 da interface (reunião de 10/11/2026)
-- Frente Operação: ações 23, 25, 26, 27, 28, 31 e 32 da ata. PRD v4.8: D-10,
-- D-25, D-28, 3.4, 6.5, 10.1 e 10.2.
--
-- SQL escrito, NÃO aplicado: depende de revisão humana (CLAUDE.md). Pode ser
-- colado inteiro no SQL Editor; rodar duas vezes dá o mesmo resultado.
--
-- O que muda:
--   1. Dados: alerta de capacidade em 80% (era 85), limite mensal de 20
--      famílias, oferta pelo app desligada, reserva de backup zerada, check-in
--      na data da DPP (gatilho com 0 dias), textos novos em rascunho.
--   2. privado.whatsapp_interno_enviar: o caminho do aviso interno ao WhatsApp
--      de uma pessoa da equipe, pela rota /api/interno/notificar. Telefone,
--      rota ou segredo vazio: não envia e não quebra.
--   3. Designação só com o nascimento registrado; a mesma função registra a
--      primeira designação e a troca no meio do atendimento (com motivo, e as
--      visitas que ainda não aconteceram passam para a nova enfermeira).
--      A oferta pelo app fica no banco, atrás de
--      parametro.designacao_oferta_app_ativa.
--   4. Check-in de DPP: nasce na data da DPP, para a diretoria.
--   5. Aviso das 34 semanas: pede o agendamento da consulta pré-natal e sai
--      também no WhatsApp interno da coordenadora. O resumo das 7h15 deixa de
--      contar "sem titular" (não há titular antes do nascimento).
--   6. api.capacidade ganha a medida do mês.
--
-- O que NÃO muda: enum papel_designacao, status_designacao e
-- status_profissional, colunas de designacao, privado.status_profissional,
-- a máquina de estados do P2 (frente do pipeline) e nenhuma assinatura de
-- função (os grants de antes continuam valendo; types.ts não muda).
--
-- Funções trocadas com create or replace (se outra migration da Revisão 2
-- trocar a mesma função, vale a de número maior: conferir ao juntar):
--   api.alocacao_familia, api.oferecer_designacao, api.atribuir_designacao,
--   privado.aplicar_nascimento, privado.recalculo_alertas_dpp,
--   privado.recalculo_alerta_34s, privado.resumo_coordenacao, api.capacidade.
--
-- Funções remendadas no corpo vivo (pg_get_functiondef), sem recriar, porque
-- a 0071b da frente do pipeline remenda as mesmas e os remendos precisam
-- conviver em qualquer ordem:
--   api.prenatal_concluir (só deixa de abrir a tarefa de designar) e
--   api.radar_nascimentos (quem nasceu e está sem titular continua na lista
--   depois da alta).
--
-- Estágios comparados como texto (estagio_p2::text) onde entra
-- 'aguardando_consulta_prenatal': o valor novo do enum é de outra migration
-- da Revisão 2 e esta precisa funcionar antes e depois dela.
-- =============================================================================


-- =============================================================================
-- 1. Dados (ações 25, 27, 28, 31 e 32)
--    Cada update só troca o valor que ainda é o padrão antigo: o que a
--    Kraamzorg já editou nas Configurações fica como está.
-- =============================================================================

-- 80%: 4 de 5 famílias na semana e 16 de 20 no mês (3.4).
update public.parametro p
   set valor = '80',
       descricao = 'PRD 3.4 e 10.2 [v4.8]: percentual da capacidade (semana e mês) a partir do qual a ocupação entra em atenção. Reunião de 10/11: 80%, ou 4 famílias na semana e 16 no mês.'
 where p.chave = 'capacidade_alerta_pct' and p.valor = '85'::jsonb;

insert into public.parametro (chave, valor, descricao) values
  ('capacidade_limite_familias_mes', '20',
   'PRD 3.4 [v4.8]: limite de famílias em atendimento no mesmo mês, somando as praças. A semana continua a medida principal (regiao.limite_familias_semana). [confirmar: Leonardo e Edilaine, equipe de hoje ou projetada, C-42]'),
  ('designacao_oferta_app_ativa', 'false',
   'PRD 6.5 [v4.8], D-25 e O-21: liga a oferta de acompanhamento com aceite pelo app. Falso: a designação é combinada fora do sistema e só registrada. [confirmar: Leonardo e Edilaine]'),
  ('designacao_exige_nascimento', 'true',
   'PRD 6.5 [v4.8], D-25 e O-23: a designação só é aceita com o nascimento registrado. Falso volta à regra anterior (designar antes do parto) sem pedir código. Ausente vale como verdadeiro.'),
  ('interno_notificar_rota', '""',
   'PRD 23.3 [v4.8]: endereço completo da rota POST /api/interno/notificar do app, que leva o aviso interno ao WhatsApp. Vazio: o aviso fica só no app e no aparelho. O segredo fica no Vault (interno_notificar_segredo), nunca aqui.')
on conflict (chave) do nothing;

-- A reserva de backup sai da conta (D-25): com 0 a cobertura nunca fica
-- "sem reserva". O parâmetro fica, para a reversão não pedir código.
update public.parametro p
   set valor = '0'
 where p.chave = 'backup_reserva_profissionais' and p.valor = '1'::jsonb;

-- Check-in na data da DPP (D-28): 0 dias antes, sem confirmar alocação nem backup.
update public.automacao a
   set gatilho = pg_catalog.jsonb_set(a.gatilho, '{dias}', '0'),
       acoes = '[{"tipo":"criar_tarefa"},{"tipo":"sinalizar_radar"}]',
       descricao = 'PRD 10.1 [v4.8], D-28: na data da DPP, tarefa interna para a diretoria conferir se o bebê nasceu e a equipe não foi avisada. Sinaliza no radar. Nada à família.'
 where a.id = 'checkin_dpp' and a.gatilho ->> 'dias' = '7';

-- Texto sugerido do check-in: o de antes falava em "a data está chegando".
-- O novo entra em rascunho; a tarefa só leva texto sugerido depois de
-- aprovado (C-43). Quem escreve à família é sempre uma pessoa.
update public.mensagem_modelo m
   set texto = 'Oi, {nome}! Passando para saber como vocês estão 🤍 O bebê já chegou? Se já nasceu, me conta a data e a previsão de alta, que a gente organiza o começo do acompanhamento.',
       status = 'rascunho', aprovado_por = null, aprovado_em = null
 where m.chave = 'checkin_dpp' and m.texto like 'Oi, {nome}! A data prevista está chegando%';

-- Aviso das 34 semanas: texto para a coordenadora, sem nome e sem dado clínico.
insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('alerta_34s', 'whatsapp', 'equipe',
   'Gestação com {ig}. Combine com a paciente e agende a consulta pré-natal. Ficha: {link_ficha}',
   array['ig', 'link_ficha'], 'rascunho')
on conflict (chave) do nothing;


-- =============================================================================
-- 2. Aviso interno ao WhatsApp de uma pessoa da equipe
--    Os avisos internos já gravam o canal whatsapp_interno na notificação,
--    mas nada o despachava. Esta função chama a rota do app que já existe
--    (/api/interno/notificar), com o segredo do Vault no cabeçalho que a rota
--    espera. Nunca levanta erro: aviso interno não pode derrubar quem chama.
-- =============================================================================

create or replace function privado.whatsapp_interno_enviar(telefone text, titulo text, corpo text default null)
  returns bigint
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_tel     text := nullif(pg_catalog.btrim(coalesce(whatsapp_interno_enviar.telefone, '')), '');
  v_rota    text;
  v_segredo text;
  v_id      bigint;
begin
  if v_tel is null or nullif(pg_catalog.btrim(coalesce(whatsapp_interno_enviar.titulo, '')), '') is null then
    return null;
  end if;
  begin
    select nullif(pg_catalog.btrim(p.valor #>> '{}'), '') into v_rota
    from public.parametro p where p.chave = 'interno_notificar_rota';
    if v_rota is null then
      return null;
    end if;
    select s.decrypted_secret into v_segredo
    from vault.decrypted_secrets s where s.name = 'interno_notificar_segredo';
    if v_segredo is null or v_segredo = '' then
      return null;
    end if;

    select net.http_post(
             url     := v_rota,
             body    := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                          'titulo', pg_catalog.left(pg_catalog.btrim(whatsapp_interno_enviar.titulo), 200),
                          'corpo', nullif(pg_catalog.left(pg_catalog.btrim(coalesce(whatsapp_interno_enviar.corpo, '')), 4000), ''),
                          'canais', pg_catalog.jsonb_build_array('whatsapp_interno'),
                          'whatsappInterno', pg_catalog.jsonb_build_array(
                                               pg_catalog.jsonb_build_object('telefoneOuJid', v_tel)))),
             headers := pg_catalog.jsonb_build_object(
                          'Content-Type', 'application/json',
                          'x-kz-interno-secret', v_segredo)
           )
      into v_id;
  exception
    when others then
      return null;
  end;
  return v_id;
end;
$$;
comment on function privado.whatsapp_interno_enviar(text, text, text) is '[0073, PRD 23.3 v4.8] Manda um aviso interno ao WhatsApp de uma pessoa da equipe pela rota do app (parametro.interno_notificar_rota, POST /api/interno/notificar), com o segredo do Vault (interno_notificar_segredo) no cabeçalho x-kz-interno-secret. Categoria interna: não passa pelo freio e nunca vai à família. Telefone, título, rota ou segredo vazio, ou qualquer falha: devolve nulo e não levanta erro. Devolve o id da chamada do pg_net. Sem grant.';
revoke execute on function privado.whatsapp_interno_enviar(text, text, text) from public, anon, authenticated, service_role;


-- =============================================================================
-- 3. Designação (ações 23, 25 e 26)
-- =============================================================================

create or replace function privado.designacao_exige_nascimento() returns boolean
  language sql
  stable
  set search_path = ''
  as $$
  select coalesce((select p.valor from public.parametro p where p.chave = 'designacao_exige_nascimento')
                  is distinct from 'false'::jsonb, true)
$$;
comment on function privado.designacao_exige_nascimento() is '[0073, D-25] Verdadeiro enquanto parametro.designacao_exige_nascimento não for exatamente false: a designação e a oferta recusam família sem data_nascimento. Sem grant.';
revoke execute on function privado.designacao_exige_nascimento() from public, anon, authenticated, service_role;

create or replace function api.alocacao_familia(familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f       public.familia;
  v_o       public.oportunidade;
  v_a       public.acompanhamento;
  v_cp      public.consulta_prenatal;
  v_antes   integer := privado.venda_numero('janela_dpp_dias', 'antes')::integer;
  v_depois  integer := privado.venda_numero('janela_dpp_dias', 'depois')::integer;
  v_ini     date;
  v_fim     date;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select f.* into v_f from public.familia f where f.id = alocacao_familia.familia_id and f.mesclada_em_id is null;
  if not found then
    perform privado.operacao_recusar('familia_inexistente');
  end if;
  v_o := privado.venda_oportunidade(v_f.id);
  v_a := privado.op_acompanhamento(v_f.id);

  -- o período preferido é dado da entrevista: leitura auditada
  select cp.* into v_cp from assistencial.ler_consulta_prenatal(v_f.id) cp
  where cp.status in ('pendente', 'agendada', 'realizada') limit 1;

  if v_f.dpp is not null and v_antes is not null and v_depois is not null then
    v_ini := v_f.dpp - v_antes;
    v_fim := v_f.dpp + v_depois;
  end if;

  return pg_catalog.jsonb_build_object(
    -- [0073] D-25: a tela só mostra a oferta com aceite pelo app quando o parâmetro liga.
    'oferta_app_ativa', coalesce(privado.venda_parametro('designacao_oferta_app_ativa') = 'true'::jsonb, false),
    'familia', pg_catalog.jsonb_build_object(
      'id', v_f.id, 'nome', v_f.nome_exibicao, 'dpp', v_f.dpp, 'data_nascimento', v_f.data_nascimento,
      'data_alta', v_f.data_alta, 'data_inicio_efetivo', v_f.data_inicio_efetivo, 'gemelar', v_f.gemelar,
      'estado_sensivel', v_f.estado_sensivel,
      'ig', case when v_f.dpp is not null then (public.ig(v_f.dpp, privado.op_hoje())).texto end,
      'estagio_p2', v_o.estagio_p2,
      'cidade', (select c.nome from public.cidade c where c.id = v_f.cidade_id),
      'uf', (select c.uf from public.cidade c where c.id = v_f.cidade_id),
      'regiao_id', v_f.regiao_id,
      'janela_inicio', v_ini, 'janela_fim', v_fim,
      'periodo_preferido', case when v_cp.id is not null then pg_catalog.to_jsonb(v_cp.periodo_preferido) end,
      'consulta_status', v_cp.status),
    'acompanhamento', case when v_a.id is null then null else pg_catalog.jsonb_build_object(
      'id', v_a.id, 'estado', v_a.estado, 'dias', v_a.dias_contratados, 'horas_por_visita', v_a.horas_por_visita,
      'periodo', v_a.periodo, 'inicio_efetivo', v_a.inicio_efetivo, 'previsao_alta', v_a.previsao_alta,
      'visitas', (select pg_catalog.count(*) from public.visita v where v.acompanhamento_id = v_a.id),
      'lista_visitas', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'dia_numero', v.dia_numero, 'data', v.data, 'hora_prevista', v.hora_prevista,
                 'estado', v.estado, 'profissional_id', v.profissional_id,
                 'profissional', privado.op_nome_profissional(v.profissional_id))
               order by v.dia_numero)
        from public.visita v where v.acompanhamento_id = v_a.id), '[]'::jsonb)) end,
    'tarefas', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'tipo', t.tipo, 'titulo', t.titulo, 'prioridade', t.prioridade, 'vence_em', t.vence_em)
             order by t.prioridade desc, t.criado_em, t.id)
      from public.tarefa t
      where t.familia_id = v_f.id and t.status in ('aberta', 'em_andamento')
        and t.tipo in ('agendar_prenatal', 'designar_profissional', 'checkin_dpp', 'enviar_guia', 'outro')), '[]'::jsonb),
    'designacoes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', d.id, 'papel', d.papel, 'status', d.status, 'profissional_id', d.profissional_id,
               'profissional', pr.nome, 'oferecida_em', d.oferecida_em, 'respondida_em', d.respondida_em,
               'prazo_resposta_em', d.prazo_resposta_em, 'direta', d.direta, 'motivo_recusa', d.motivo_recusa)
             order by d.criado_em desc, d.id)
      from public.designacao d
      join public.profissional pr on pr.id = d.profissional_id
      where d.acompanhamento_id = v_a.id), '[]'::jsonb),
    'candidatas', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'profissional_id', pr.id, 'nome', pr.nome, 'funcao', pr.funcao,
               'estado_hoje', privado.op_status_seguro(pr.id),
               'na_regiao', v_f.regiao_id is null or v_f.regiao_id = any (pr.regioes),
               'titulares_na_janela', (
                 select pg_catalog.count(*) from public.designacao d2
                 join public.acompanhamento a2 on a2.id = d2.acompanhamento_id
                 join public.familia f2 on f2.id = a2.familia_id
                 where d2.profissional_id = pr.id and d2.papel = 'titular' and d2.status = 'aceita'
                   and a2.familia_id <> v_f.id and a2.estado not in ('encerrado', 'interrompido_familia', 'interrompido_clinico')
                   and v_ini is not null and f2.dpp is not null and f2.data_nascimento is null
                   and f2.dpp - v_antes <= v_fim and f2.dpp + v_depois >= v_ini),
               -- [0073] D-25: com a designação depois do nascimento, o que ajuda a escolher
               -- é quantas famílias a enfermeira já acompanha (titular aceita, não terminado).
               'familias_em_curso', (
                 select pg_catalog.count(*) from public.designacao d5
                 join public.acompanhamento a5 on a5.id = d5.acompanhamento_id
                 where d5.profissional_id = pr.id and d5.papel = 'titular' and d5.status = 'aceita'
                   and a5.familia_id <> v_f.id
                   and a5.estado not in ('encerrado', 'interrompido_familia', 'interrompido_clinico')),
               'bloqueio_na_janela', v_ini is not null and exists (
                 select 1 from public.bloqueio_agenda b
                 where b.profissional_id = pr.id and b.inicio <= v_fim and b.fim >= v_ini),
               'oferta_pendente', exists (select 1 from public.designacao d3 where d3.profissional_id = pr.id and d3.status = 'oferecida'),
               'ja_nesta_familia', exists (select 1 from public.designacao d4 where d4.acompanhamento_id = v_a.id
                                           and d4.profissional_id = pr.id and d4.status in ('oferecida', 'aceita')))
             order by (v_f.regiao_id is not null and not (v_f.regiao_id = any (pr.regioes))), pr.nome, pr.id)
      from public.profissional pr
      where pr.ativa and pr.funcao <> 'coordenacao'), '[]'::jsonb));
end;
$$;
comment on function api.alocacao_familia(uuid) is '[P36 item 1] Tudo da tela Designar de uma família: contexto (datas, janela da DPP, período preferido da entrevista com leitura auditada), acompanhamento, designações e candidatas com o estado de hoje, titulares na janela e bloqueio de agenda. [0073] Mais oferta_app_ativa (parametro.designacao_oferta_app_ativa, D-25) e, por candidata, familias_em_curso. Coordenação e diretoria, AAL2.';

create or replace function api.oferecer_designacao(
  familia_id      uuid,
  profissional_id uuid,
  papel           public.papel_designacao
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f     public.familia;
  v_o     public.oportunidade;
  v_p     public.profissional;
  v_a     uuid;
  v_ativa public.designacao;
  v_horas numeric := privado.venda_numero('designacao_prazo_resposta_horas');
  v_prazo timestamptz;
  v_id    uuid;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if oferecer_designacao.familia_id is null or oferecer_designacao.profissional_id is null
     or oferecer_designacao.papel is null then
    perform privado.operacao_recusar('dados_obrigatorios', 'familia_id, profissional_id e papel');
  end if;
  -- [0073] D-25 e O-21: a oferta pelo app fica no banco, desligada por parâmetro.
  if not coalesce(privado.venda_parametro('designacao_oferta_app_ativa') = 'true'::jsonb, false) then
    perform privado.operacao_recusar('oferta_desligada');
  end if;
  if v_horas is null or v_horas <= 0 then
    perform privado.operacao_recusar('parametro_ausente', 'designacao_prazo_resposta_horas');
  end if;

  select f.* into v_f from public.familia f where f.id = oferecer_designacao.familia_id and f.mesclada_em_id is null for update;
  if not found then
    perform privado.operacao_recusar('familia_inexistente');
  end if;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') then
    perform privado.operacao_recusar('familia_em_estado_sensivel');
  end if;
  v_o := privado.venda_oportunidade(v_f.id);
  if v_o.id is null or privado.op_posicao_p2(v_o.estagio_p2::text) is null then
    perform privado.operacao_recusar('sem_contrato', 'só se designa depois do pagamento');
  end if;
  -- [0073] D-25: só se designa com o nascimento registrado.
  if v_f.data_nascimento is null and privado.designacao_exige_nascimento() then
    perform privado.operacao_recusar('sem_nascimento');
  end if;

  select p.* into v_p from public.profissional p where p.id = oferecer_designacao.profissional_id;
  if not found or not v_p.ativa or v_p.funcao = 'coordenacao' then
    perform privado.operacao_recusar('profissional_invalida');
  end if;

  v_a := privado.garantir_acompanhamento(v_f.id);
  if v_a is null then
    perform privado.operacao_recusar('sem_acompanhamento');
  end if;

  select d.* into v_ativa from public.designacao d
  where d.acompanhamento_id = v_a and d.papel = oferecer_designacao.papel and d.status in ('oferecida', 'aceita');
  if found then
    perform privado.operacao_recusar('papel_ocupado', v_ativa.status::text);
  end if;
  if exists (select 1 from public.designacao d where d.acompanhamento_id = v_a
             and d.profissional_id = v_p.id and d.status in ('oferecida', 'aceita')) then
    perform privado.operacao_recusar('mesma_profissional');
  end if;

  v_prazo := pg_catalog.clock_timestamp() + pg_catalog.make_interval(secs => (v_horas * 3600)::double precision);
  insert into public.designacao (acompanhamento_id, profissional_id, papel, status, oferecida_em, prazo_resposta_em, criado_por)
  values (v_a, v_p.id, oferecer_designacao.papel, 'oferecida', pg_catalog.clock_timestamp(), v_prazo, auth.uid())
  returning id into v_id;

  perform privado.op_notificar('enfermeira', v_p.usuario_id, 'alta',
    'Você recebeu uma oferta de acompanhamento',
    'Responda até ' || privado.formatar_data_hora(v_prazo) || '.', '/ofertas');
  perform privado.op_evento(v_f.id, 'designacao',
    case oferecer_designacao.papel when 'titular' then 'Oferta de titular enviada' else 'Oferta de backup enviada' end,
    pg_catalog.jsonb_build_object('designacao_id', v_id, 'papel', oferecer_designacao.papel), false);
  perform privado.venda_log('designacao_oferecida', 'designacao', v_id::text, null,
    pg_catalog.jsonb_build_object('familia_id', v_f.id, 'profissional_id', v_p.id, 'papel', oferecer_designacao.papel,
                                  'prazo_resposta_em', v_prazo));
  return pg_catalog.jsonb_build_object('ok', true, 'designacao_id', v_id, 'prazo_resposta_em', v_prazo);
end;
$$;
comment on function api.oferecer_designacao(uuid, uuid, public.papel_designacao) is '[P36 item 1] Oferta com aceite pelo app. [0073, D-25] Recusa com operacao:oferta_desligada enquanto parametro.designacao_oferta_app_ativa não for verdadeiro, e com operacao:sem_nascimento sem o nascimento registrado. Coordenação ou diretoria, AAL2, família com pagamento confirmado e fora de bloqueio total, profissional ativa (não a coordenação), uma titular e um backup ativos por acompanhamento, a mesma pessoa nunca nos dois papéis. Prazo de resposta em parametro.designacao_prazo_resposta_horas. Avisa a profissional (título sem nome de família). Evento e log.';

-- Consulta pré-natal concluída: deixa de abrir a tarefa de designar (D-25).
-- Remendo no corpo vivo, e não create or replace: a 0071b (frente do
-- pipeline) remenda esta mesma função para levar o P2 a aguardando_nascimento
-- sem depender de titular, e recriar a função inteira aqui apagaria aquilo.
-- Os dois remendos mexem em trechos diferentes e valem em qualquer ordem.
-- Rodar de novo não faz nada; se o trecho tiver mudado, recusa para alguém
-- olhar à mão.
do $remendo$
declare
  c_ancora constant text := $a$elsif privado.op_tarefa_aberta(v_f.id, 'designar_profissional') is null then$a$;
  c_frase  constant text := '; sem titular, abre a tarefa designar_profissional';
  v_def text := pg_catalog.pg_get_functiondef('api.prenatal_concluir(uuid)'::regprocedure);
  v_com text := pg_catalog.obj_description('api.prenatal_concluir(uuid)'::regprocedure, 'pg_proc');
  v_ini integer := pg_catalog.strpos(v_def, c_ancora);
  v_fim integer;
begin
  if v_ini > 0 then
    -- tira do "elsif" até o "end if;" que fecha o bloco, deixando o "end if;"
    v_fim := pg_catalog.strpos(pg_catalog.substr(v_def, v_ini), 'end if;');
    if v_fim = 0 then
      raise exception '0073: api.prenatal_concluir mudou; tire à mão o ramo que abre a tarefa designar_profissional';
    end if;
    execute pg_catalog.substr(v_def, 1, v_ini - 1) || pg_catalog.substr(v_def, v_ini + v_fim - 1);
  elsif pg_catalog.strpos(v_def, $a$'designar_profissional'$a$) > 0 then
    raise exception '0073: api.prenatal_concluir ainda cita designar_profissional de outro jeito; tire a abertura da tarefa à mão';
  end if;
  if pg_catalog.strpos(coalesce(v_com, ''), c_frase) > 0 then
    execute pg_catalog.format('comment on function api.prenatal_concluir(uuid) is %L',
      pg_catalog.replace(v_com, c_frase, '')
      || ' [0073, D-25] Não abre mais a tarefa de designar: a designação é depois do nascimento (privado.aplicar_nascimento).');
  end if;
end
$remendo$;

-- Registro da designação combinada e troca no meio do atendimento (D-25).
-- Mesma assinatura da 0021. O que muda:
--   * recusa sem o nascimento registrado (operacao:sem_nascimento);
--   * a primeira designação não pede motivo, nem quando tira uma oferta que
--     ficou pendente; a troca (alguém aceita no papel) pede
--     (operacao:motivo_obrigatorio) e recusa a mesma enfermeira
--     (operacao:mesma_profissional);
--   * a troca espera a visita em andamento: com visita de quem sai em
--     a_caminho, iniciada, concluida ou ficha_pendente, recusa com
--     operacao:visita_em_andamento (ela perderia o acesso antes de fechar a
--     ficha);
--   * na troca, as visitas que ainda não começaram, de hoje em diante, passam
--     para a nova enfermeira; as já feitas ficam com quem as fez;
--   * quem sai é avisada (perde o acesso à família por
--     privado.familias_atribuidas, que só olha designação aceita).
create or replace function api.atribuir_designacao(
  familia_id      uuid,
  profissional_id uuid,
  papel           public.papel_designacao,
  motivo          text
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f       public.familia;
  v_o       public.oportunidade;
  v_p       public.profissional;
  v_a       uuid;
  v_atual   public.designacao;
  v_motivo  text := nullif(pg_catalog.left(pg_catalog.btrim(atribuir_designacao.motivo), 300), '');
  v_id      uuid;
  v_troca   boolean := false;
  v_movidas integer := 0;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if atribuir_designacao.familia_id is null or atribuir_designacao.profissional_id is null
     or atribuir_designacao.papel is null then
    perform privado.operacao_recusar('dados_obrigatorios', 'familia_id, profissional_id e papel');
  end if;

  select f.* into v_f from public.familia f where f.id = atribuir_designacao.familia_id and f.mesclada_em_id is null for update;
  if not found then
    perform privado.operacao_recusar('familia_inexistente');
  end if;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') then
    perform privado.operacao_recusar('familia_em_estado_sensivel');
  end if;
  v_o := privado.venda_oportunidade(v_f.id);
  if v_o.id is null or privado.op_posicao_p2(v_o.estagio_p2::text) is null then
    perform privado.operacao_recusar('sem_contrato', 'só se designa depois do pagamento');
  end if;
  if v_f.data_nascimento is null and privado.designacao_exige_nascimento() then
    perform privado.operacao_recusar('sem_nascimento');
  end if;
  select p.* into v_p from public.profissional p where p.id = atribuir_designacao.profissional_id;
  if not found or not v_p.ativa or v_p.funcao = 'coordenacao' then
    perform privado.operacao_recusar('profissional_invalida');
  end if;
  v_a := privado.garantir_acompanhamento(v_f.id);
  if v_a is null then
    perform privado.operacao_recusar('sem_acompanhamento');
  end if;

  -- quem ocupa o papel hoje (aceita, ou ainda em oferta no fluxo antigo)
  select d.* into v_atual from public.designacao d
  where d.acompanhamento_id = v_a and d.papel = atribuir_designacao.papel and d.status in ('oferecida', 'aceita');
  -- só a troca de fato pede motivo; oferta que ficou pendente sai sem motivo
  if found and v_atual.status = 'aceita' then
    if v_atual.profissional_id = v_p.id then
      perform privado.operacao_recusar('mesma_profissional');
    end if;
    if v_motivo is null then
      perform privado.operacao_recusar('motivo_obrigatorio');
    end if;
    -- Quem sai perde o acesso à família na hora (privado.familias_atribuidas
    -- só olha designação aceita). Com visita dela aberta, ela não conseguiria
    -- mais fechar a ficha: a troca espera a visita terminar.
    if atribuir_designacao.papel = 'titular' and exists (
         select 1 from public.visita v
         where v.acompanhamento_id = v_a
           and v.profissional_id = v_atual.profissional_id
           and v.estado in ('a_caminho', 'iniciada', 'concluida', 'ficha_pendente')) then
      perform privado.operacao_recusar('visita_em_andamento');
    end if;
    v_troca := true;
  end if;

  -- sai quem ocupava o papel (aceita ou ainda em oferta) e a própria
  -- profissional de outro papel ativo neste acompanhamento
  update public.designacao d
     set status = 'cancelada', respondida_em = coalesce(d.respondida_em, pg_catalog.clock_timestamp())
   where d.acompanhamento_id = v_a and d.status in ('oferecida', 'aceita')
     and (d.papel = atribuir_designacao.papel or d.profissional_id = v_p.id);

  insert into public.designacao (acompanhamento_id, profissional_id, papel, status, oferecida_em, respondida_em,
                                 direta, motivo_direta, criado_por)
  values (v_a, v_p.id, atribuir_designacao.papel, 'aceita', pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp(),
          true, v_motivo, auth.uid())
  returning id into v_id;

  if v_troca and atribuir_designacao.papel = 'titular' then
    update public.visita v
       set profissional_id = v_p.id
     where v.acompanhamento_id = v_a
       and v.profissional_id = v_atual.profissional_id
       and v.estado in ('agendada', 'confirmada')
       and v.checkin_em is null
       and v.data >= privado.op_hoje();
    get diagnostics v_movidas = row_count;

    -- sem login ligado ao cadastro não há a quem avisar (usuario_id nulo
    -- avisaria o papel inteiro)
    if privado.op_usuario_profissional(v_atual.profissional_id) is not null then
      perform privado.op_notificar('enfermeira', privado.op_usuario_profissional(v_atual.profissional_id), 'alta',
        'Um acompanhamento seu passou para outra enfermeira',
        'A coordenação registrou a troca. As visitas que faltavam saíram da sua agenda.', '/minhas-familias');
    end if;
  end if;

  if v_p.usuario_id is not null then
    perform privado.op_notificar('enfermeira', v_p.usuario_id, 'alta',
      case atribuir_designacao.papel when 'titular' then 'Você foi designada como titular de um acompanhamento'
                                     else 'Você foi designada como backup de um acompanhamento' end,
      'A coordenação registrou a sua designação. Os dados da família estão em Minhas famílias.', '/minhas-familias');
  end if;
  perform privado.op_evento(v_f.id, 'designacao',
    case when v_troca then 'Enfermeira trocada pela coordenação' else 'Enfermeira designada' end,
    pg_catalog.jsonb_build_object('designacao_id', v_id, 'papel', atribuir_designacao.papel, 'troca', v_troca,
                                  'visitas_transferidas', v_movidas), false);
  perform privado.venda_log('designacao_atribuida', 'designacao', v_id::text, null,
    pg_catalog.jsonb_build_object('familia_id', v_f.id, 'profissional_id', v_p.id, 'papel', atribuir_designacao.papel,
                                  'troca', v_troca, 'de_profissional_id', v_atual.profissional_id,
                                  'visitas_transferidas', v_movidas));

  if atribuir_designacao.papel = 'titular' then
    perform privado.op_fechar_tarefas(v_f.id, 'designar_profissional');
  end if;
  perform privado.avancar_designacao(v_f.id);
  return pg_catalog.jsonb_build_object('ok', true, 'designacao_id', v_id, 'troca', v_troca,
                                       'visitas_transferidas', v_movidas);
end;
$$;
comment on function api.atribuir_designacao(uuid, uuid, public.papel_designacao, text) is '[P36 item 1, O-01; 0073, D-25] Registra a designação combinada fora do sistema: coordenação ou diretoria, AAL2, só com o nascimento registrado (operacao:sem_nascimento, regra em parametro.designacao_exige_nascimento). Nasce aceita, avisa a profissional e avança o que dependia da titular (visitas depois da alta). Oferta pendente no papel sai sem motivo. Com alguém aceita no papel é troca: pede motivo, recusa a mesma profissional, recusa com operacao:visita_em_andamento enquanto quem sai tiver visita aberta (a caminho, iniciada, concluída sem ficha ou ficha pendente), cancela a designação anterior, passa à nova as visitas que ainda não começaram (agendada ou confirmada, de hoje em diante) e avisa quem saiu. Log com motivo oculto (HMAC).';

create or replace function privado.aplicar_nascimento(familia_id uuid) returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_f       public.familia;
  v_o       public.oportunidade;
  v_a       public.acompanhamento;
  v_t       public.designacao;
  v_cp      public.consulta_prenatal;
  v_exec    uuid;
  v_id      uuid;
  v_nomes   text;
  v_enf     text;
  v_tarefa  uuid;
begin
  select f.* into v_f from public.familia f where f.id = aplicar_nascimento.familia_id;
  v_o := privado.venda_oportunidade(aplicar_nascimento.familia_id);
  -- lead que ainda não contratou: o nascimento é fato de venda (P1), não de operação
  if v_f.id is null or v_f.data_nascimento is null or v_o.id is null
     or privado.op_posicao_p2(v_o.estagio_p2::text) is null then
    return pg_catalog.jsonb_build_object('aplicado', false);
  end if;

  if privado.op_posicao_p2(v_o.estagio_p2::text) < privado.op_posicao_p2('bebe_nasceu') then
    perform privado.op_avancar_p2(v_o.id, 'bebe_nasceu', 'Nascimento registrado');
  end if;

  v_a := privado.op_acompanhamento(v_f.id);
  if v_a.id is not null and v_a.previsao_alta is not null then
    perform privado.op_avancar_p2(v_o.id, 'aguardando_alta', 'Previsão de alta informada');
  end if;

  -- o que ficou para trás (PRD 7.2): pré-natal não realizado e designação
  select cp.* into v_cp from public.consulta_prenatal cp
  where cp.familia_id = v_f.id and cp.status in ('pendente', 'agendada');
  if found then
    update public.consulta_prenatal cp set urgente = true where cp.id = v_cp.id and not cp.urgente;
    v_tarefa := privado.op_tarefa_aberta(v_f.id, 'agendar_prenatal');
    if v_tarefa is null then
      insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
      values ('agendar_prenatal', v_f.id, 'coordenacao', 'maxima',
              'O bebê nasceu e o pré-natal não foi feito: decidir o que fazer',
              pg_catalog.jsonb_build_object('consulta_prenatal_id', v_cp.id, 'motivo', 'nascimento'));
    else
      update public.tarefa t set prioridade = 'maxima' where t.id = v_tarefa;
    end if;
  end if;

  -- [0073] D-25: designar é o passo normal depois do nascimento, não uma
  -- urgência por atraso. A tarefa nasce alta (não máxima) e sem "titular".
  v_t := privado.op_designada(v_f.id, 'titular');
  if v_t.id is null then
    v_tarefa := privado.op_tarefa_aberta(v_f.id, 'designar_profissional');
    if v_tarefa is null then
      insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
      values ('designar_profissional', v_f.id, 'coordenacao', 'alta',
              'O bebê nasceu: registrar a enfermeira que vai atender',
              pg_catalog.jsonb_build_object('motivo', 'nascimento'));
    else
      -- tarefa aberta pela regra antiga (depois do pré-natal): ganha o texto novo
      update public.tarefa t
         set titulo = 'O bebê nasceu: registrar a enfermeira que vai atender', prioridade = 'alta'
       where t.id = v_tarefa;
    end if;
  end if;

  v_exec := privado.op_iniciar_automacao('nascimento', v_f.id, true);
  if v_exec is not null then
    -- avisa a operação e a titular (título sem nome de família)
    perform privado.op_notificar('coordenacao', null, 'alta',
      'Um bebê nasceu', v_f.nome_exibicao || ': nascimento em ' || privado.formatar_data(v_f.data_nascimento) || '.',
      '/radar/' || v_f.id::text);
    if v_t.id is not null then
      perform privado.op_notificar('enfermeira', privado.op_usuario_profissional(v_t.profissional_id), 'alta',
        'O bebê de uma das suas famílias nasceu', 'Confira em Minhas famílias.', '/minhas-familias');
    end if;

    -- pede a previsão de alta: tarefa com o texto parabens_nascimento (23.2)
    select pg_catalog.string_agg(coalesce(nullif(pg_catalog.btrim(b.nome), ''), 'seu bebê'), ' e ' order by b.ordem)
      into v_nomes
    from public.bebe b where b.familia_id = v_f.id;
    v_enf := coalesce(privado.venda_primeiro_nome(privado.op_nome_profissional(v_t.profissional_id)), 'equipe');
    v_id := privado.venda_criar_tarefa(v_f.id, 'outro', 'Dar os parabéns e pedir a previsão de alta', null, 'alta',
              pg_catalog.clock_timestamp() + interval '2 hours',
              'parabens_nascimento',
              pg_catalog.jsonb_build_object('bebe', coalesce(v_nomes, 'seu bebê'), 'enfermeira', v_enf),
              'operacional', pg_catalog.jsonb_build_object('pedir_previsao_alta', true));
    if v_id is not null then
      update public.tarefa t set papel_responsavel = 'coordenacao', origem_automacao_id = 'nascimento' where t.id = v_id;
    end if;
  end if;

  perform privado.op_evento(v_f.id, 'nascimento', 'Nascimento registrado em ' || privado.formatar_data(v_f.data_nascimento),
    pg_catalog.jsonb_build_object('data_nascimento', v_f.data_nascimento), false);
  return pg_catalog.jsonb_build_object('aplicado', true, 'estagio_p2',
    (select o.estagio_p2 from public.oportunidade o where o.id = v_o.id));
end;
$$;
comment on function privado.aplicar_nascimento(uuid) is '[P36 item 4] Efeitos do nascimento de uma família com contrato: P2 para bebe_nasceu (e aguardando_alta se a previsão veio), tarefa para o pré-natal que ficou para trás, [0073, D-25] tarefa de registrar a enfermeira (prioridade alta: é o passo normal depois do nascimento), aviso à operação e à enfermeira já designada, se houver, e a tarefa com o texto parabens_nascimento pedindo a previsão de alta. A agenda se recalcula sozinha: public.ocupacao_projetada passa a usar a data do nascimento. Lead sem contrato: nada. Sem grant.';

-- Radar, lista de quem já nasceu: a alta pode ser registrada antes da
-- designação (a família avisa nascimento e alta juntos). Aí o P2 vai a
-- atendimento_liberado e a família sumia do radar, que é onde a designação é
-- registrada. Quem nasceu, tem acompanhamento em curso e está sem titular
-- aceita continua na lista, com o cartão "Sem titular".
create or replace function privado.op_sem_titular_em_curso(familia_id uuid) returns boolean
  language sql
  stable
  set search_path = ''
  as $$
  select (privado.op_designada(op_sem_titular_em_curso.familia_id, 'titular')).id is null
     and exists (select 1 from public.acompanhamento a
                  where a.familia_id = op_sem_titular_em_curso.familia_id
                    and a.estado not in ('encerrado', 'interrompido_familia', 'interrompido_clinico'));
$$;
comment on function privado.op_sem_titular_em_curso(uuid) is '[0073, D-25] Verdadeiro quando a família tem acompanhamento em curso e nenhuma titular aceita. Mantém no radar quem já teve a alta registrada sem enfermeira designada. Sem grant.';
revoke all on function privado.op_sem_titular_em_curso(uuid) from public;

-- Remendo no corpo vivo de api.radar_nascimentos (a 0071b remenda a mesma
-- função em dois pontos; recriar inteira apagaria aquilo). A lista de
-- estágios fica como está, com ou sem enfermeira_designada, e ganha um
-- "ou": os dois remendos valem em qualquer ordem.
do $remendo$
declare
  c_braco constant text := $a$ or (o.estagio_p2::text = 'atendimento_liberado' and privado.op_sem_titular_em_curso(f.id)))$a$;
  v_ancora text;
  v_def text := pg_catalog.pg_get_functiondef('api.radar_nascimentos(uuid)'::regprocedure);
begin
  if pg_catalog.strpos(v_def, 'op_sem_titular_em_curso') > 0 then
    return;
  end if;
  foreach v_ancora in array array[
    $a$o.estagio_p2 in ('bebe_nasceu', 'enfermeira_designada', 'aguardando_alta')$a$,
    $a$o.estagio_p2 in ('bebe_nasceu', 'aguardando_alta')$a$
  ] loop
    if pg_catalog.strpos(v_def, 'and ' || v_ancora) > 0 then
      execute pg_catalog.replace(v_def, 'and ' || v_ancora, 'and (' || v_ancora || c_braco);
      return;
    end if;
  end loop;
  raise exception '0073: api.radar_nascimentos não tem mais a lista de quem já nasceu; inclua à mão quem está em atendimento_liberado sem titular';
end
$remendo$;


-- =============================================================================
-- 4. Check-in na data da DPP (ação 31)
-- =============================================================================

create or replace function privado.recalculo_alertas_dpp() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hoje    date := privado.op_hoje();
  v_d_check integer;
  v_d_conf  integer;
  v_d_cont  integer;
  v_rec     record;
  v_exec    uuid;
  v_id      uuid;
  v_titular public.designacao;
  v_checkins integer := 0;
  v_conf     integer := 0;
  v_contato  integer := 0;
begin
  select (a.gatilho ->> 'dias')::integer into v_d_check from public.automacao a
   where a.id = 'checkin_dpp' and pg_catalog.jsonb_typeof(a.gatilho -> 'dias') = 'number';
  select (a.gatilho ->> 'dias')::integer into v_d_conf from public.automacao a
   where a.id = 'dpp_sem_confirmacao' and pg_catalog.jsonb_typeof(a.gatilho -> 'dias') = 'number';
  select (a.gatilho ->> 'dias')::integer into v_d_cont from public.automacao a
   where a.id = 'dpp_sem_contato' and pg_catalog.jsonb_typeof(a.gatilho -> 'dias') = 'number';

  for v_rec in
    select f.id as familia_id, f.nome_exibicao, f.dpp, f.estado_sensivel
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2::text in ('pagamento_confirmado', 'nota_fiscal_emitida', 'aguardando_consulta_prenatal',
                                 'consulta_prenatal_agendada', 'consulta_realizada', 'enfermeira_designada',
                                 'aguardando_nascimento')
    order by f.dpp, f.id
  loop
    -- [0073] D-28: check-in na data da DPP (automacao.gatilho com 0 dias), tarefa
    -- interna da diretoria para conferir se o bebê nasceu e a equipe não foi
    -- avisada. Sinaliza no radar até ser concluída. O texto à família é de uma
    -- pessoa (23.2) e só vem sugerido depois de aprovado (C-43).
    if v_d_check is not null and v_hoje >= v_rec.dpp - v_d_check then
      v_exec := privado.op_iniciar_automacao('checkin_dpp', v_rec.familia_id, true);
      if v_exec is not null then
        v_id := null;
        if exists (select 1 from public.mensagem_modelo m where m.chave = 'checkin_dpp' and m.status = 'aprovado') then
          v_id := privado.venda_criar_tarefa(v_rec.familia_id, 'checkin_dpp',
                    'Check-in da data provável do parto: conferir se o bebê nasceu',
                    null, 'normal', pg_catalog.clock_timestamp(), 'checkin_dpp', '{}'::jsonb, 'operacional',
                    '{}'::jsonb);
        end if;
        if v_id is null then
          -- sem texto aprovado, ou com o freio ou "não contatar" barrando o
          -- texto: a tarefa interna nasce sem ele e com o estado sensível à vista
          insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload, origem_automacao_id)
          values ('checkin_dpp', v_rec.familia_id, 'diretoria', 'normal',
                  'Check-in da data provável do parto: conferir se o bebê nasceu',
                  pg_catalog.jsonb_build_object('estado_sensivel', v_rec.estado_sensivel, 'sem_texto', true),
                  'checkin_dpp');
        else
          update public.tarefa t set papel_responsavel = 'diretoria', origem_automacao_id = 'checkin_dpp' where t.id = v_id;
        end if;
        v_checkins := v_checkins + 1;
      end if;
    end if;

    if v_d_conf is not null and v_hoje >= v_rec.dpp + v_d_conf then
      v_exec := privado.op_iniciar_automacao('dpp_sem_confirmacao', v_rec.familia_id, true);
      if v_exec is not null then
        perform privado.op_notificar('coordenacao', null, 'alta',
          'A data provável do parto passou e o nascimento não foi confirmado',
          v_rec.nome_exibicao || ': confirme com a família e registre o nascimento.', '/radar/' || v_rec.familia_id::text);
        v_conf := v_conf + 1;
      end if;
    end if;

    if v_d_cont is not null and v_hoje >= v_rec.dpp + v_d_cont
       and coalesce((privado.op_ultimo_contato(v_rec.familia_id) at time zone 'America/Sao_Paulo')::date, date '0001-01-01') < v_rec.dpp then
      v_exec := privado.op_iniciar_automacao('dpp_sem_contato', v_rec.familia_id, true);
      if v_exec is not null then
        v_titular := privado.op_designada(v_rec.familia_id, 'titular');
        insert into public.ocorrencia (familia_id, profissional_id, tipo, prioridade, titulo, descricao, responsavel_id, status)
        values (v_rec.familia_id, v_titular.profissional_id, 'contato_perdido', 'alta',
                'Sem contato depois da data provável do parto',
                'A data provável do parto passou há mais de ' || v_d_cont::text
                  || ' dias, o nascimento não foi registrado e a família não deu notícias desde então.',
                privado.op_usuario_profissional(v_titular.profissional_id),
                case when privado.op_usuario_profissional(v_titular.profissional_id) is null
                     then 'aberta'::public.status_ocorrencia else 'responsavel_definido'::public.status_ocorrencia end);
        v_contato := v_contato + 1;
      end if;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object('checkins', v_checkins, 'sem_confirmacao', v_conf, 'sem_contato', v_contato);
end;
$$;
comment on function privado.recalculo_alertas_dpp() is 'Etapa alertas_dpp do recálculo diário (0011, PRD 10.1, P36 item 3): checkin_dpp ([0073, D-28] tarefa interna da diretoria, uma por família, na data da DPP, para conferir se o bebê nasceu e a equipe não foi avisada; leva o texto sugerido de 23.2 só com ele aprovado e se o freio deixa), dpp_sem_confirmacao (aviso alto à coordenação) e dpp_sem_contato (ocorrência contato_perdido, com a titular como responsável quando há). Os prazos vêm de automacao.gatilho. Automações internas: só preparam a equipe; a DPP nunca move estágio, agenda nem visita. Sem grant.';

-- =============================================================================
-- 5. Aviso das 34 semanas (ação 32)
-- =============================================================================

create or replace function privado.recalculo_alerta_34s() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hoje        date := privado.op_hoje();
  v_limite      numeric := privado.venda_numero('prenatal_semanas_alerta');
  v_rec         record;
  v_exec        uuid;
  v_avaliadas   integer := 0;
  v_notificadas integer := 0;
  v_whatsapp    integer := 0;
  v_modelo      text;
  v_telefone    text;
  v_ig          text;
  v_corpo       text;
  c_titulo constant text := 'Uma família chegou às 34 semanas';
begin
  if not coalesce((select a.ativa from public.automacao a where a.id = 'alerta_34s'), false) then
    return pg_catalog.jsonb_build_object('ativa', false);
  end if;
  if v_limite is null then
    return pg_catalog.jsonb_build_object('ativa', true, 'parametro_ausente', 'prenatal_semanas_alerta');
  end if;

  -- [0073] D-10 ajustada: o texto que pede o agendamento mora em mensagem_modelo
  -- e só sai depois de aprovado (C-43); o telefone é o da coordenadora
  -- (parametro.coordenacao_clinica_telefone). Sem um dos dois, o aviso continua
  -- no app e no aparelho, com o texto de antes, e nada vai ao WhatsApp.
  select m.texto into v_modelo from public.mensagem_modelo m
   where m.chave = 'alerta_34s' and m.status = 'aprovado';
  v_telefone := nullif(pg_catalog.btrim(coalesce(privado.venda_parametro('coordenacao_clinica_telefone') #>> '{}', '')), '');

  for v_rec in
    select f.id as familia_id, f.dpp,
           (select cp.status::text from public.consulta_prenatal cp
             where cp.familia_id = f.id and cp.status in ('pendente', 'agendada', 'realizada')) as prenatal
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2::text in ('pagamento_confirmado', 'nota_fiscal_emitida', 'aguardando_consulta_prenatal',
                                 'consulta_prenatal_agendada', 'consulta_realizada', 'enfermeira_designada',
                                 'aguardando_nascimento')
      and (v_hoje - (f.dpp - 280)) >= v_limite::integer * 7
      and not exists (select 1 from public.automacao_execucao e
                        where e.automacao_id = 'alerta_34s' and e.familia_id = f.id)
  loop
    v_avaliadas := v_avaliadas + 1;
    v_exec := privado.op_iniciar_automacao('alerta_34s', v_rec.familia_id, true);
    if v_exec is null then
      continue;
    end if;

    v_ig := (public.ig(v_rec.dpp, v_hoje)).texto;
    -- Só pede o agendamento a quem ainda não agendou. O texto não leva nome
    -- de família nem dado clínico; quem abre o link vê a ficha. [0073] Sem
    -- "falta a titular": antes do nascimento não há titular (D-25).
    if v_modelo is not null and coalesce(v_rec.prenatal, 'pendente') = 'pendente' then
      v_corpo := pg_catalog.replace(pg_catalog.replace(v_modelo, '{ig}', v_ig), '{link_ficha}',
                   pg_catalog.replace(coalesce(privado.venda_parametro('link_ficha_modelo') #>> '{}', ''),
                                      '{familia_id}', v_rec.familia_id::text));
      if v_telefone is not null
         and privado.whatsapp_interno_enviar(v_telefone, c_titulo, v_corpo) is not null then
        v_whatsapp := v_whatsapp + 1;
      end if;
    else
      v_corpo := 'Gestação com ' || v_ig || '. ' || case v_rec.prenatal
                   when 'realizada' then 'A consulta pré-natal já foi feita.'
                   when 'agendada' then 'A consulta pré-natal já está agendada.'
                   else 'A consulta pré-natal ainda não foi feita.' end;
    end if;

    insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
    values ('coordenacao', 'normal', c_titulo, v_corpo,
            '/familias/' || v_rec.familia_id::text,
            array['app', 'push', 'whatsapp_interno']);
    v_notificadas := v_notificadas + 1;
  end loop;

  return pg_catalog.jsonb_build_object('ativa', true, 'familias_avaliadas', v_avaliadas, 'notificadas', v_notificadas,
                                       'whatsapp_coordenadora', v_whatsapp);
end;
$$;
comment on function privado.recalculo_alerta_34s() is 'Etapa alerta_34s do recálculo diário (0011, PRD 10.1, D-10, P35 item 4): notifica só a coordenação, uma vez por família com contrato, ao chegar a parametro.prenatal_semanas_alerta (34) semanas, com o link da ficha. [0073, D-10 ajustada] Com a consulta ainda sem agendar e o texto mensagem_modelo.alerta_34s aprovado, o aviso pede o agendamento da consulta pré-natal e sai também no WhatsApp interno da coordenadora (parametro.coordenacao_clinica_telefone, por privado.whatsapp_interno_enviar); telefone vazio ou texto em rascunho, fica no app e no aparelho. Não fala mais em titular (D-25). O texto não leva o nome da família. Nada à família. Sem o parâmetro das semanas, não dispara. Sem grant.';

create or replace function privado.resumo_coordenacao() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hoje      date := privado.op_hoje();
  v_semanas   numeric := privado.venda_numero('prenatal_semanas_alerta');
  v_alertas   integer;
  v_34s       integer := 0;
  v_handoffs  integer;
  v_ocorr     integer;
  v_evol      integer;
  v_linhas    text[] := '{}';
  c_titulo constant text := 'Prioridades do dia';
begin
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'cron', true);
  end if;
  if exists (select 1 from public.notificacao n
             where n.titulo = c_titulo and n.papel = 'coordenacao'
               and (n.criado_em at time zone 'America/Sao_Paulo')::date = v_hoje) then
    return pg_catalog.jsonb_build_object('ja_enviado', true);
  end if;

  select pg_catalog.count(*)::integer into v_alertas
  from public.alerta_clinico a
  where a.fechado_em is null and a.severidade in ('imediato', 'prioritario');

  if v_semanas is not null then
    select pg_catalog.count(*)::integer into v_34s
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2::text in ('pagamento_confirmado', 'nota_fiscal_emitida', 'aguardando_consulta_prenatal',
                                 'consulta_prenatal_agendada', 'consulta_realizada', 'enfermeira_designada',
                                 'aguardando_nascimento')
      and (public.ig(f.dpp, v_hoje)).semanas >= v_semanas::integer
      -- [0073] D-25: só o pré-natal; antes do nascimento não há titular.
      and not exists (select 1 from public.consulta_prenatal cp
                      where cp.familia_id = f.id and cp.status = 'realizada');
  end if;

  select pg_catalog.count(*)::integer into v_handoffs
  from public.handoff h
  where h.status in ('aberto', 'assumido') and h.sla_vence_em < pg_catalog.now();

  select pg_catalog.count(*)::integer into v_ocorr
  from public.ocorrencia oc
  where oc.status not in ('resolvida', 'encerrada') and oc.sla_vence_em < pg_catalog.now();

  select pg_catalog.count(*)::integer into v_evol
  from public.relatorio_medico r
  where r.status = 'erro_envio';

  if v_alertas > 0 then
    v_linhas := v_linhas || (v_alertas::text || case when v_alertas = 1 then ' alerta clínico aberto.' else ' alertas clínicos abertos.' end);
  end if;
  if v_34s > 0 then
    v_linhas := v_linhas || (v_34s::text || case when v_34s = 1 then ' família' else ' famílias' end
                 || ' com 34 semanas ou mais sem a consulta pré-natal feita.');
  end if;
  if v_handoffs > 0 then
    v_linhas := v_linhas || (v_handoffs::text || case when v_handoffs = 1 then ' transferência' else ' transferências' end
                 || ' da Isadora com prazo vencido.');
  end if;
  if v_ocorr > 0 then
    v_linhas := v_linhas || (v_ocorr::text || case when v_ocorr = 1 then ' ocorrência' else ' ocorrências' end
                 || ' com prazo vencido.');
  end if;
  if v_evol > 0 then
    v_linhas := v_linhas || (v_evol::text || case when v_evol = 1 then ' evolução' else ' evoluções' end
                 || ' com erro de envio.');
  end if;

  if pg_catalog.cardinality(v_linhas) = 0 then
    return pg_catalog.jsonb_build_object('enviado', false);
  end if;

  insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
  values ('coordenacao',
          case when v_alertas > 0 or v_34s > 0 then 'alta'::public.prioridade else 'normal'::public.prioridade end,
          c_titulo, pg_catalog.array_to_string(v_linhas, ' '), '/inicio',
          array['app', 'push', 'whatsapp_interno']);

  return pg_catalog.jsonb_build_object('enviado', true, 'alertas', v_alertas, 'familias_34s', v_34s,
    'transferencias_vencidas', v_handoffs, 'ocorrencias_vencidas', v_ocorr, 'evolucoes_com_erro', v_evol);
end;
$$;
comment on function privado.resumo_coordenacao() is '[0053] pg_cron às 10:15 UTC (7h15 em Brasília), depois do recálculo: um aviso por dia para a coordenação com as prioridades (alertas clínicos abertos, famílias com parametro.prenatal_semanas_alerta semanas ou mais sem pré-natal realizado ([0073] sem contar "sem titular", D-25), transferências e ocorrências com prazo vencido, evoluções com erro de envio) e o link do Início. Só contagens, nenhum nome de família; nada à família (D-10). Dia sem pendência: nada. Sem grant: só o cron (postgres) chama.';

-- =============================================================================
-- 6. Capacidade mensal (ações 27 e 28)
-- =============================================================================

create or replace function api.capacidade(semanas integer default null) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_hoje    date := privado.hoje_sp();
  v_n       integer;
  v_regioes jsonb;
  v_alertas jsonb;
  v_alerta  numeric := privado.parametro_numero('capacidade_alerta_pct');
  v_lim_mes numeric;
  v_meses   jsonb := '[]'::jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  v_n := coalesce(capacidade.semanas, privado.parametro_numero('capacidade_semanas_painel')::integer);
  if v_n < 1 or v_n > 26 then
    perform privado.gestao_recusar('semanas_invalidas');
  end if;

  -- [0073] PRD 3.4 e 10.2 v4.8: a medida do mês. Famílias esperadas em
  -- atendimento em cada mês do recorte, somando as praças: cada família soma
  -- a chance de ter pelo menos um dia de atendimento no mês (fato quando o
  -- início é conhecido; os mesmos cenários da conta da semana). Quem já
  -- terminou o atendimento dentro do mês também conta. Sem o parâmetro do
  -- limite, a lista vem vazia e a tela mostra só a semana.
  select case when pg_catalog.jsonb_typeof(p.valor) = 'number' then (p.valor #>> '{}')::numeric end
    into v_lim_mes
  from public.parametro p where p.chave = 'capacidade_limite_familias_mes';
  if v_lim_mes is not null and v_lim_mes > 0 then
    with periodos as (
      select cn.inicio, (cn.inicio + greatest(coalesce(cn.dias, 1), 1) - 1) as fim, cn.peso
      from privado.capacidade_cenarios() cn
      union all
      select a.inicio_efetivo, coalesce(a.encerramento, a.inicio_efetivo), 1::numeric
      from public.acompanhamento a
      where a.inicio_efetivo is not null
        and coalesce(a.encerramento, a.inicio_efetivo) >= privado.inicio_do_mes(v_hoje)
        and a.estado in ('encerrado', 'interrompido_familia', 'interrompido_clinico')
    ),
    meses as (
      select gs::date as mes
      from pg_catalog.generate_series(
             privado.inicio_do_mes(v_hoje)::timestamp,
             privado.inicio_do_mes(pg_catalog.date_trunc('week', v_hoje)::date + (v_n * 7 - 1))::timestamp,
             interval '1 month') gs
    ),
    por_mes as (
      select ms.mes, coalesce(sum(i.peso), 0) as fam
      from meses ms
      left join periodos i on i.inicio < (ms.mes + interval '1 month')::date and i.fim >= ms.mes
      group by ms.mes
    )
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'mes', pm.mes,
             'familias_esperadas', pg_catalog.round(pm.fam, 2),
             'limite_familias', v_lim_mes::integer,
             'ocupacao_pct', pg_catalog.round(100 * pm.fam / v_lim_mes, 1),
             'nivel', case when pm.fam > v_lim_mes then 'acima'
                           when 100 * pm.fam / v_lim_mes >= v_alerta then 'atencao'
                           else 'folga' end) order by pm.mes), '[]'::jsonb)
      into v_meses
    from por_mes pm;
  end if;

  with c as (
    select * from privado.capacidade_semanal(pg_catalog.date_trunc('week', v_hoje)::date, pg_catalog.date_trunc('week', v_hoje)::date + (v_n * 7 - 1))
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'regiao_id', r.regiao_id, 'regiao', r.regiao, 'limite_familias', r.limite_familias,
           'semanas', r.semanas) order by r.regiao), '[]'::jsonb)
    into v_regioes
  from (
    select c.regiao_id, c.regiao, c.limite_familias,
           pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'semana', c.semana, 'ocupacao_pct', c.ocupacao_pct, 'familias_esperadas', c.familias_esperadas,
             'familias_p90', c.familias_p90, 'prob_excesso_pct', c.prob_excesso_pct,
             'profissionais_ativas', c.profissionais_ativas, 'capacidade_equipe', c.capacidade_equipe,
             'cobertura', c.cobertura, 'nivel', c.nivel) order by c.semana) as semanas
    from c
    group by c.regiao_id, c.regiao, c.limite_familias
  ) r;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'regiao_id', c.regiao_id, 'regiao', c.regiao, 'semana', c.semana, 'nivel', c.nivel,
           'prob_excesso_pct', c.prob_excesso_pct, 'ocupacao_pct', c.ocupacao_pct, 'cobertura', c.cobertura)
           order by (c.nivel = 'sobrevenda') desc, c.semana, c.regiao), '[]'::jsonb)
    into v_alertas
  from privado.capacidade_semanal(pg_catalog.date_trunc('week', v_hoje)::date, pg_catalog.date_trunc('week', v_hoje)::date + (v_n * 7 - 1)) c
  where c.nivel <> 'folga';

  return pg_catalog.jsonb_build_object(
    'gerado_em', pg_catalog.clock_timestamp(),
    'semanas', v_n,
    'distribuicao', privado.distribuicao_nascimento_info(),
    'limites', pg_catalog.jsonb_build_object(
      'alerta_pct', v_alerta,
      'sobrevenda_prob_pct', privado.parametro_numero('sobrevenda_prob_pct'),
      'familias_mes', v_lim_mes),
    'regioes', v_regioes,
    'meses', v_meses,
    'alertas', v_alertas);
end;
$$;
comment on function api.capacidade(integer) is '[P45] Capacidade das próximas semanas (padrão parametro.capacidade_semanas_painel = 8) por região: ocupação, famílias esperadas e no pior caso razoável (P90), probabilidade de passar do limite, equipe livre e cobertura, nível (folga, atencao, sobrevenda), a lista de alertas e a origem da distribuição do nascimento. [0073, PRD 3.4 v4.8] Mais "meses": famílias esperadas em atendimento em cada mês do recorte, somando as praças, contra parametro.capacidade_limite_familias_mes, com nível folga, atencao (a partir de capacidade_alerta_pct) ou acima; e limites.familias_mes. Coordenação e diretoria, AAL2. Sem dado de família.';
