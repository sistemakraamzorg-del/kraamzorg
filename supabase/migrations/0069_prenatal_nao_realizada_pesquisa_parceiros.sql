-- Auditoria 2, fechamento de 04/11/2026:
--   O-07  consulta pré-natal agendada que não aconteceu vira "não realizada" e
--         a família volta para a fila de agendamento;
--   41    perguntas da pesquisa iguais às do Google Forms atual;
--   N-08  aviso da tela de parceiros validado (sai a nota "a validar").

-- 1. O-07 ---------------------------------------------------------------------
create function api.prenatal_marcar_nao_realizada(consulta_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cp    public.consulta_prenatal;
  v_nova  uuid;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select cp.* into v_cp from public.consulta_prenatal cp
   where cp.id = prenatal_marcar_nao_realizada.consulta_id for update;
  if not found or v_cp.status not in ('pendente', 'agendada', 'realizada') then
    perform privado.operacao_recusar('sem_consulta');
  end if;
  if v_cp.status = 'realizada' then
    perform privado.operacao_recusar('consulta_ja_realizada');
  end if;
  if v_cp.status <> 'agendada' or v_cp.agendada_para is null
     or v_cp.agendada_para > pg_catalog.clock_timestamp() then
    perform privado.operacao_recusar('consulta_ainda_nao_passou');
  end if;

  -- a antiga sai do índice "uma consulta viva por família" e a nova nasce
  -- pendente, com o que já foi respondido, para a coordenação remarcar
  update public.consulta_prenatal cp set status = 'nao_realizada' where cp.id = v_cp.id;

  insert into public.consulta_prenatal
    (familia_id, instrumento_versao, urgente, status, ficha, plano_cuidado, periodo_preferido, criado_por)
  values
    (v_cp.familia_id, v_cp.instrumento_versao, v_cp.urgente, 'pendente', v_cp.ficha,
     v_cp.plano_cuidado, v_cp.periodo_preferido, auth.uid())
  returning id into v_nova;

  if privado.op_tarefa_aberta(v_cp.familia_id, 'agendar_prenatal') is null then
    insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload, vence_em)
    values ('agendar_prenatal', v_cp.familia_id, 'coordenacao',
            case when v_cp.urgente then 'maxima'::public.prioridade else 'alta'::public.prioridade end,
            'Remarcar a consulta pré-natal (a anterior não aconteceu)',
            pg_catalog.jsonb_build_object('consulta_prenatal_id', v_nova, 'urgente', v_cp.urgente,
                                          'motivo', 'nao_realizada'),
            pg_catalog.clock_timestamp() + interval '1 day');
  end if;

  perform privado.op_evento(v_cp.familia_id, 'prenatal', 'Consulta pré-natal não aconteceu',
    pg_catalog.jsonb_build_object('consulta_prenatal_id', v_cp.id, 'nova_consulta_id', v_nova), true);
  perform privado.venda_log('consulta_prenatal_nao_realizada', 'consulta_prenatal', v_cp.id::text, null,
    pg_catalog.jsonb_build_object('familia_id', v_cp.familia_id, 'nova_consulta_id', v_nova));

  return pg_catalog.jsonb_build_object('ok', true, 'consulta_id', v_nova);
end;
$$;
comment on function api.prenatal_marcar_nao_realizada(uuid) is '[0069] O-07: consulta agendada com a data no passado vira "não realizada"; nasce uma consulta pendente com as respostas já dadas e a tarefa de remarcar. Coordenação e diretoria, AAL2, log só com ids.';

revoke execute on function api.prenatal_marcar_nao_realizada(uuid) from public, anon, service_role;
grant execute on function api.prenatal_marcar_nao_realizada(uuid) to authenticated;

-- 2. Item 41: perguntas do Google Forms ---------------------------------------
update public.parametro
   set valor = '[{"id": "destaque", "tipo": "texto", "obrigatoria": false, "texto": "O que você considerou positivo na sua experiência com a Kraamzorg Brasil?"}, {"id": "sugestao", "tipo": "texto", "obrigatoria": false, "texto": "O que você aponta de negativo, que poderia ser melhorado na sua experiência com a Kraamzorg Brasil?"}, {"id": "nota_enfermeira", "tipo": "escala_0_10", "obrigatoria": false, "texto": "Com base na sua experiência geral, como você avalia a enfermeira que realizou o seu atendimento? (nota de 0 a 10)", "rotulo_min": "Péssimo", "rotulo_max": "Excelente"}, {"id": "aspecto_pontualidade", "tipo": "opcao", "obrigatoria": false, "texto": "Atendimento da enfermeira: pontualidade e gerenciamento do tempo", "opcoes": [{"valor": "muito_insatisfeita", "rotulo": "Muito insatisfeita"}, {"valor": "insatisfeita", "rotulo": "Insatisfeita"}, {"valor": "neutro", "rotulo": "Neutro"}, {"valor": "satisfeita", "rotulo": "Satisfeita"}, {"valor": "muito_satisfeita", "rotulo": "Muito satisfeita"}]}, {"id": "aspecto_conhecimento", "tipo": "opcao", "obrigatoria": false, "texto": "Atendimento da enfermeira: conhecimento técnico e habilidade prática", "opcoes": [{"valor": "muito_insatisfeita", "rotulo": "Muito insatisfeita"}, {"valor": "insatisfeita", "rotulo": "Insatisfeita"}, {"valor": "neutro", "rotulo": "Neutro"}, {"valor": "satisfeita", "rotulo": "Satisfeita"}, {"valor": "muito_satisfeita", "rotulo": "Muito satisfeita"}]}, {"id": "aspecto_empatia", "tipo": "opcao", "obrigatoria": false, "texto": "Atendimento da enfermeira: empatia e cuidado no relacionamento", "opcoes": [{"valor": "muito_insatisfeita", "rotulo": "Muito insatisfeita"}, {"valor": "insatisfeita", "rotulo": "Insatisfeita"}, {"valor": "neutro", "rotulo": "Neutro"}, {"valor": "satisfeita", "rotulo": "Satisfeita"}, {"valor": "muito_satisfeita", "rotulo": "Muito satisfeita"}]}, {"id": "aspecto_orientacoes", "tipo": "opcao", "obrigatoria": false, "texto": "Atendimento da enfermeira: clareza nas orientações e explicações", "opcoes": [{"valor": "muito_insatisfeita", "rotulo": "Muito insatisfeita"}, {"valor": "insatisfeita", "rotulo": "Insatisfeita"}, {"valor": "neutro", "rotulo": "Neutro"}, {"valor": "satisfeita", "rotulo": "Satisfeita"}, {"valor": "muito_satisfeita", "rotulo": "Muito satisfeita"}]}, {"id": "aspecto_higiene", "tipo": "opcao", "obrigatoria": false, "texto": "Atendimento da enfermeira: higiene e profissionalismo", "opcoes": [{"valor": "muito_insatisfeita", "rotulo": "Muito insatisfeita"}, {"valor": "insatisfeita", "rotulo": "Insatisfeita"}, {"valor": "neutro", "rotulo": "Neutro"}, {"valor": "satisfeita", "rotulo": "Satisfeita"}, {"valor": "muito_satisfeita", "rotulo": "Muito satisfeita"}]}, {"id": "agendamento", "tipo": "opcao", "obrigatoria": false, "texto": "Como você avalia a facilidade de agendamento e o suporte administrativo da Kraamzorg Brasil? (de 1 a 5)", "opcoes": [{"valor": "1", "rotulo": "1"}, {"valor": "2", "rotulo": "2"}, {"valor": "3", "rotulo": "3"}, {"valor": "4", "rotulo": "4"}, {"valor": "5", "rotulo": "5"}]}, {"id": "recomendaria", "tipo": "opcao", "obrigatoria": false, "texto": "Você recomendaria os serviços da Kraamzorg Brasil a outras pessoas?", "opcoes": [{"valor": "com_certeza", "rotulo": "Sim, com certeza"}, {"valor": "provavelmente", "rotulo": "Provavelmente sim"}, {"valor": "talvez", "rotulo": "Não tenho certeza"}, {"valor": "provavelmente_nao", "rotulo": "Provavelmente não"}, {"valor": "nao", "rotulo": "Não"}]}, {"id": "nps", "tipo": "escala_0_10", "obrigatoria": true, "texto": "De 0 a 10, o quanto você recomendaria a Kraamzorg a uma pessoa querida?", "rotulo_min": "Nada provável", "rotulo_max": "Muito provável"}, {"id": "observacao", "tipo": "texto", "obrigatoria": false, "texto": "Por gentileza, deixe por escrito alguma observação, comentário, sugestão ou crítica que gostaria de destacar."}, {"id": "depoimento_autorizado", "tipo": "sim_nao", "obrigatoria": true, "texto": "Podemos usar o seu depoimento, com o seu primeiro nome, para contar a outras famílias como foi?"}, {"id": "autorizacao_imagem", "tipo": "sim_nao", "obrigatoria": true, "texto": "Podemos usar imagens do acompanhamento que vocês compartilharam em nossos materiais?"}]'::jsonb,
       descricao = 'Perguntas da pesquisa de satisfação, as mesmas do formulário do Google Forms, mais a pergunta de 0 a 10 que classifica a resposta e as duas autorizações de depoimento e imagem.'
 where chave = 'pesquisa_perguntas';

-- 3. N-08: aviso dos parceiros validado ---------------------------------------
update public.mensagem_modelo
   set texto = 'Parceria com médicos é relacionamento institucional. A Kraamzorg não paga comissão nem qualquer contrapartida financeira por indicação de paciente, porque a ética médica veda isso. Esta tela não tem campo de valor e não deve ganhar um.',
       status = 'aprovado', aprovado_em = now()
 where chave = 'parceiros_aviso_vedacao';

-- 4. Item 43: a média da enfermeira usa a nota dada a ela (pergunta do Forms)
--    e cai no NPS quando a resposta é antiga, sem essa pergunta.
create or replace function api.avaliacoes_enfermeira(profissional_id uuid default null) returns jsonb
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
      select count(*)::integer as respostas, round(avg(coalesce((pv.respostas ->> 'nota_enfermeira')::numeric, pv.nps)), 1) as media,
             count(*) filter (where pv.classificacao = 'promotor')::integer as promotores,
             count(*) filter (where pv.classificacao = 'detrator')::integer as detratores
        from privado.pos_venda_enfermeira ve join public.pos_venda pv on pv.id = ve.pos_venda_id
       where ve.profissional_id = pr.id and pv.nps is not null) x on true
   where pr.funcao <> 'coordenacao' and (v_alvo is null or pr.id = v_alvo)
     and (v_alvo is not null or x.respostas > 0 or pr.ativa);

  if v_alvo is not null then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'mes', pg_catalog.to_char(pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo', 'YYYY-MM'),
             'nota', coalesce((pv.respostas ->> 'nota_enfermeira')::numeric, pv.nps), 'papel', ve.papel,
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
comment on function api.avaliacoes_enfermeira(uuid) is '[0067, 0069] Média da nota da enfermeira (pergunta nota_enfermeira; sem ela, o NPS), promotores, detratores e (com a enfermeira escolhida) comentários mês a mês das avaliações ligadas a ela na pesquisa, sem nome nem id de família. Enfermeira: só a própria. Coordenação e diretoria: todas. AAL2. Grava a leitura no log (só ids).';

revoke execute on function api.avaliacoes_enfermeira(uuid) from public, anon, service_role;
grant execute on function api.avaliacoes_enfermeira(uuid) to authenticated;
