-- Volta da 0133: desliga o 32/34 e devolve o aviso de 34 da 0073.
-- Antes, conferir execuções alerta_34s com payload->>'whatsapp' = 'conferencia'
-- (aceite incerto): a volta da 0130 manda conciliar primeiro.
begin;
delete from privado.kz_config130;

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

create or replace function privado.kz_alerta130() returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hoje        date := privado.op_hoje();
  v_limite      numeric := privado.venda_numero('prenatal_semanas_alerta');
  v_rec         record;
  v_exec uuid;
  v_retomada boolean;
  v_pedido bigint;
  v_avaliadas   integer := 0;
  v_notificadas integer := 0;
  v_whatsapp    integer := 0;
  v_modelo      text;
  v_telefone    text;
  v_ig          text;
  v_corpo       text;
  c_titulo text;
begin
  if not exists(select from privado.kz_config130 where alerta) then return '{"ativa":false}'::jsonb;end if;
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
    select distinct f.id as familia_id, f.dpp, plano.gemelar,
           (select cp.status::text from public.consulta_prenatal cp
             where cp.familia_id = f.id and cp.status in ('pendente', 'agendada', 'realizada')) as prenatal
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    -- Um registro de família por gestação (0002). DPP corrigida não cria nova chave.
    join lateral (
      select bool_and(p.gemelar) as gemelar
      from public.contrato c
      join public.pacote_versao pv on pv.id = c.pacote_versao_id
      join public.pacote p on p.id = pv.pacote_id
      where c.familia_id = f.id and c.status = 'assinado'
      having count(distinct p.gemelar) = 1
    ) plano on true
    where f.mesclada_em_id is null
      and f.dpp is not null
      and f.data_nascimento is null
      and o.estagio_p2::text in ('pagamento_confirmado', 'nota_fiscal_emitida', 'aguardando_consulta_prenatal',
                                 'consulta_prenatal_agendada', 'consulta_realizada', 'enfermeira_designada',
                                 'aguardando_nascimento')
      and (v_hoje - (f.dpp - 280)) >= (case when plano.gemelar then 32 else v_limite::integer end) * 7
      and not exists (select 1 from public.automacao_execucao e
                        where e.automacao_id = 'alerta_34s' and e.familia_id = f.id and (e.status <> 'falhou' or e.payload->>'whatsapp' is distinct from 'pendente'))
    order by f.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('alerta_34s:' || v_rec.familia_id::text, 0));
    -- Releitura após o lock. Histórico anterior sem marca explícita nunca é reenviado.
    if exists (select from public.automacao_execucao e where e.automacao_id='alerta_34s'
      and e.familia_id=v_rec.familia_id and (e.status <> 'falhou' or e.payload->>'whatsapp' is distinct from 'pendente')) then
      continue;
    end if;
    select id into v_exec from public.automacao_execucao
      where automacao_id='alerta_34s' and familia_id=v_rec.familia_id
        and status='falhou' and payload->>'whatsapp'='pendente' for update;
    v_retomada := found;
    v_pedido := null;
    c_titulo := 'Uma família chegou às ' || (case when v_rec.gemelar then 32 else v_limite::integer end)::text || ' semanas';
    v_avaliadas := v_avaliadas + 1;
    if v_retomada then
      -- 0009 exige agendada. Passagem transitória dentro desta transação e com lock.
      update public.automacao_execucao set status='agendada', erro=null where id=v_exec;
      if not privado.pode_executar(v_rec.familia_id,'alerta_34s',v_exec) then continue; end if;
    else
      v_exec := privado.op_iniciar_automacao('alerta_34s', v_rec.familia_id, true);
    end if;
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
      if v_telefone is not null then
        v_pedido := privado.whatsapp_interno_enviar(v_telefone, c_titulo, v_corpo);
      end if;
      if v_pedido is not null then
        v_whatsapp := v_whatsapp + 1;
      end if;
    else
      v_corpo := 'Gestação com ' || v_ig || '. ' || case v_rec.prenatal
                   when 'realizada' then 'A consulta pré-natal já foi feita.'
                   when 'agendada' then 'A consulta pré-natal já está agendada.'
                   else 'A consulta pré-natal ainda não foi feita.' end;
    end if;

    -- Sem confirmação de aceite, não concluir nem expor ao executor genérico de agendadas.
    if coalesce(v_rec.prenatal,'pendente')='pendente' then
      update public.automacao_execucao
         set status='falhou', executada_em=null,
             erro=case when v_pedido is null then 'pendente_antes_da_fila' else 'conferir_aceite' end,
             payload=coalesce(payload,'{}'::jsonb) || pg_catalog.jsonb_build_object(
               'whatsapp',case when v_pedido is null then 'pendente' else 'conferencia' end,
               'pedido',v_pedido)
       where id=v_exec;
    elsif v_retomada then
      update public.automacao_execucao set status='cancelada',erro=null,
        payload=payload || '{"whatsapp":"dispensado"}'::jsonb where id=v_exec;
    end if;
    if v_retomada then continue; end if;
    insert into public.notificacao (papel, prioridade, titulo, corpo, link, canais)
    values ('coordenacao', 'normal', c_titulo, v_corpo,
            '/familias/' || v_rec.familia_id::text,
            array['app', 'push']);
    v_notificadas := v_notificadas + 1;
  end loop;

  return pg_catalog.jsonb_build_object('ativa', true, 'familias_avaliadas', v_avaliadas, 'notificadas', v_notificadas,
                                       'whatsapp_coordenadora', v_whatsapp);
end;
$$;

revoke all on function privado.kz_alerta130(), privado.recalculo_alerta_34s() from public, anon, authenticated, service_role;
commit;
