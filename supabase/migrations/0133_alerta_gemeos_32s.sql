-- 0133: ata 17/12, item 5. Gêmeos: aviso interno à coordenação (Edilaine) às 32
-- semanas para a consulta pré-natal online; gestação única continua em 34.
-- Corpo da 0073 com três mudanças (plano gemelar assinado, limiar 32 e título).
-- Mesmos canais e mesmo WhatsApp interno da coordenadora de hoje. Nada à família.
-- Volta: supabase/voltas/0133_alerta_gemeos_32s.volta.sql
begin;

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
  c_titulo      text;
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
    select f.id as familia_id, f.dpp, plano.gemelar,
           (select cp.status::text from public.consulta_prenatal cp
             where cp.familia_id = f.id and cp.status in ('pendente', 'agendada', 'realizada')) as prenatal
    from public.familia f
    join public.oportunidade o on o.familia_id = f.id
    -- [0133] Plano gemelar assinado: 32 semanas. Sem contrato ou planos mistos: regra de antes.
    left join lateral (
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
                        where e.automacao_id = 'alerta_34s' and e.familia_id = f.id)
  loop
    v_avaliadas := v_avaliadas + 1;
    c_titulo := 'Uma família chegou às ' || (case when v_rec.gemelar then 32 else v_limite::integer end)::text || ' semanas';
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
comment on function privado.recalculo_alerta_34s() is '[0133] Ata 17/12 item 5: 32 semanas quando a família tem plano gemelar assinado; nos demais casos, parametro.prenatal_semanas_alerta (34), inclusive sem contrato. Resto igual à 0073: só coordenação (app, push e WhatsApp interno da coordenadora), uma vez por família, nada à família.';
revoke all on function privado.recalculo_alerta_34s() from public, anon, authenticated, service_role;
commit;
