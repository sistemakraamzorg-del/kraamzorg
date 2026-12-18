-- Volta da 0133: devolve o aviso único de 34 semanas da 0073.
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
revoke all on function privado.recalculo_alerta_34s() from public, anon, authenticated, service_role;
commit;
