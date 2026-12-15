-- =============================================================================
-- 0120_envio_automatico_trava_variaveis.sql · [R12] correções da revisão das 0118 e 0119
--
-- As 0118 e 0119 ainda não foram aplicadas em nenhum banco; mesmo assim este
-- arquivo as corrige em vez de reescrevê-las (migration nunca se edita).
--
--   1. envio_tarefa_preparar confere os {marcadores} que estão de fato em
--      mensagem_modelo.texto, e não a coluna variaveis (que a edição do texto
--      pela diretoria não acompanha). Texto com {semanas} e variaveis = {nome}
--      deixava sair "Como você já está com  semanas".
--   2. {semanas} só existe com a DPP de hoje em diante e sem nascimento lançado.
--      A DPP é estimativa: vencida, a variável some e o preparo devolve
--      variavel_sem_valor (a tarefa humana segue aberta). Nenhum limite de
--      semanas no código.
--   3. O aviso pagamento_confirmado (acao da tarefa) não sai sozinho para
--      família cujo bebê já nasceu: o texto promete o pré-natal online. Motivo
--      bebe_ja_nasceu, antes da reserva; a tarefa humana segue aberta.
--   4. envio_tarefas_pagamento_confirmado só devolve tarefa criada há menos de
--      parametro.envio_automatico_tarefa_idade_horas. Sem isso, o texto
--      aprovado semanas depois e um "documento finalizado" repetido da
--      Autentique mandariam um aviso velho. [confirmar: Leonardo] 72 é palpite.
--   5. envio_tarefa_registrar: só comentário. O registro recalcula as variáveis
--      na hora de gravar, então a conversa pode divergir do que saiu se a
--      semana virar ou a visita for remarcada entre o envio e o registro.
--      Gravar o texto no payload traria a idade gestacional para dentro do
--      banco, o que o CLAUDE.md proíbe; a divergência fica documentada.
--
-- Correção de texto da 0118: a regra "só conversa iniciada pela família" vale
-- no canal uazapi. Em cloud_api, privado.pode_enviar_mensagem (0009, travada)
-- não a exige; fora da janela o adaptador ainda pede modelo da Meta aprovado.
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('envio_automatico_tarefa_idade_horas', '72'::jsonb,
   'Idade máxima, em horas, da tarefa de aviso de pagamento confirmado para o envio automático (0120). Passou disso, o aviso fica com a pessoa. [confirmar: Leonardo]')
on conflict (chave) do nothing;

create or replace function privado.envio_tarefa_variaveis(p_tarefa_id uuid, p_link_padrao text) returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
           -- o link de pagamento vem da cobrança; o do formulário só existe na
           -- memória do servidor (p_link_padrao é a marca que o app troca)
           'link', coalesce((select c.link_pagamento from public.cobranca c
                              where c.id = nullif(t.payload ->> 'cobranca_id', '')::uuid), p_link_padrao),
           'semanas', (select (public.ig(f.dpp, (pg_catalog.now() at time zone 'America/Sao_Paulo')::date)).semanas::text
                         from public.familia f
                        where f.id = t.familia_id and f.data_nascimento is null
                          -- [0120] DPP vencida sem nascimento lançado: a DPP é
                          -- estimativa, e "você está com 42 semanas" não sai sozinho
                          and f.dpp >= (pg_catalog.now() at time zone 'America/Sao_Paulo')::date),
           -- [0119] a próxima visita do acompanhamento da tarefa (o da tarefa,
           -- ou o vivo da família): quem vai, em que dia e a que horas
           'enfermeira', privado.venda_primeiro_nome(privado.op_nome_profissional(v.profissional_id)),
           'dia', privado.op_dia_da_semana(v.data) || ', ' || pg_catalog.to_char(v.data, 'DD/MM'),
           'hora', pg_catalog.to_char(v.hora_prevista, 'HH24:MI')))
    from public.tarefa t
    left join lateral (
      select x.profissional_id, x.data, x.hora_prevista
        from public.visita x
        join public.acompanhamento a on a.id = x.acompanhamento_id
       where x.acompanhamento_id = coalesce(nullif(t.payload ->> 'acompanhamento_id', '')::uuid,
                                            (privado.op_acompanhamento(t.familia_id)).id)
         and a.estado not in ('encerrado', 'interrompido_familia', 'interrompido_clinico')
         and x.estado in ('agendada', 'confirmada')
         and x.data >= (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
       order by x.data, x.dia_numero
       limit 1) v on true
   where t.id = p_tarefa_id
$$;
comment on function privado.envio_tarefa_variaveis(uuid, text) is '[0118; 0119; 0120] Variáveis do texto de uma tarefa de envio automático: link (o da cobrança, ou o padrão passado), semanas (public.ig(dpp, hoje em America/Sao_Paulo), só com a DPP de hoje em diante e sem nascimento lançado) e, da próxima visita agendada ou confirmada do acompanhamento que não terminou, enfermeira (primeiro nome da profissional da visita), dia (quinta-feira, 24/09) e hora (09:00). Tudo calculado na hora, nunca gravado; o que não tem valor sai do resultado. Sem grant.';

create or replace function public.envio_tarefas_pagamento_confirmado(p_contrato_id uuid, p_cobranca_id uuid default null)
  returns setof uuid
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select t.id from public.tarefa t
    join public.cobranca c on c.id = nullif(t.payload ->> 'cobranca_id', '')::uuid
   where t.payload ->> 'acao' = 'pagamento_confirmado'
     and t.status in ('aberta', 'em_andamento')
     and t.criado_em >= pg_catalog.now()
                        - pg_catalog.make_interval(hours => privado.venda_numero('envio_automatico_tarefa_idade_horas')::integer)
     and (p_contrato_id is null or c.contrato_id = p_contrato_id)
     and (p_cobranca_id is null or c.id = p_cobranca_id)
     and (p_contrato_id is not null or p_cobranca_id is not null)
   order by t.criado_em
$$;
comment on function public.envio_tarefas_pagamento_confirmado(uuid, uuid) is '[0118; 0120] Tarefas abertas do aviso de pagamento confirmado (privado.venda_realizada) de um contrato ou de uma cobrança, criadas há menos de parametro.envio_automatico_tarefa_idade_horas (sem o parâmetro, nenhuma). Só service_role.';

create or replace function public.envio_tarefa_preparar(p_tarefa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_t         public.tarefa;
  v_chave     text;
  v_auto      text;
  v_m         public.mensagem_modelo;
  v_p         public.pessoa;
  v_tel       text;
  v_categoria public.categoria_automacao;
  v_canal     public.modo_mensageria;
  v_exec      uuid;
  v_pode      jsonb;
  v_vars      jsonb;
  v_nome      text;
  v_ultima    timestamptz;
begin
  perform pg_catalog.set_config('app.origem', 'cron', true);
  select t.* into v_t from public.tarefa t where t.id = p_tarefa_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'inexistente');
  end if;
  if v_t.status not in ('aberta', 'em_andamento') or v_t.familia_id is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'tarefa_fechada');
  end if;

  v_chave := v_t.payload ->> 'mensagemChave';
  v_auto := privado.venda_parametro('envio_automatico_tarefas') ->> v_chave;
  if v_chave is null or v_auto is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'nao_automatico');
  end if;

  -- a reserva: com a linha da tarefa travada, uma segunda chamada cai aqui
  if exists (select 1 from public.automacao_execucao e
              where e.automacao_id = v_auto
                and e.payload ->> 'tarefa_id' = v_t.id::text
                and e.payload ->> 'etapa' = 'envio_automatico') then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'ja_tentado');
  end if;

  -- só texto aprovado sai sozinho; rascunho fica com a tarefa humana
  select m.* into v_m from public.mensagem_modelo m where m.chave = v_chave;
  if v_m.status is distinct from 'aprovado' then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'texto_nao_aprovado');
  end if;

  -- [0118; 0120] variável que o texto pede e a família não tem (por exemplo
  -- {semanas} sem DPP, com a DPP já vencida ou com o bebê já nascido): nada sai
  -- com buraco no texto, e a tentativa não é gasta. A lista vem dos {marcadores}
  -- do próprio texto, não da coluna variaveis (que a edição do texto não
  -- acompanha). O link do formulário é o único que o app completa.
  v_vars := privado.envio_tarefa_variaveis(v_t.id, '@@LINK@@');
  if exists (select 1 from pg_catalog.regexp_matches(v_m.texto, '\{([a-z_]+)\}', 'g') as x(m)
              where x.m[1] <> 'nome' and coalesce(v_vars ->> x.m[1], '') = '') then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'variavel_sem_valor');
  end if;

  v_p := privado.venda_contato(v_t.familia_id);
  v_tel := coalesce(v_t.payload ->> 'telefoneE164', v_p.telefone_e164);
  if v_tel is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_telefone');
  end if;

  -- [0096] em homologação (agente_modo = teste) só sai para a lista de teste
  if privado.envio_bloqueado_teste(v_tel) then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'fora_da_lista_de_teste');
  end if;

  -- o texto do link de pagamento agradece a assinatura: antes dela, nada sai sozinho
  if v_t.payload ->> 'acao' = 'link_pagamento' and not exists (
       select 1 from public.contrato k
        where k.id = nullif(v_t.payload ->> 'contrato_id', '')::uuid
          and k.status = 'assinado') then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'contrato_nao_assinado');
  end if;

  -- [0120] o aviso de pagamento promete o pré-natal online: com o bebê já
  -- nascido (contratação depois do parto), quem escreve é a pessoa
  if v_t.payload ->> 'acao' = 'pagamento_confirmado' and exists (
       select 1 from public.familia f where f.id = v_t.familia_id and f.data_nascimento is not null) then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'bebe_ja_nasceu');
  end if;

  v_categoria := case when (v_t.payload ->> 'categoria') in ('interna', 'operacional', 'conteudo', 'marketing')
                      then (v_t.payload ->> 'categoria')::public.categoria_automacao
                      else 'operacional' end;
  -- o canal é o da conversa da família com a Kraamzorg (0048), como na pesquisa
  v_canal := case when privado.venda_parametro('whatsapp_canal_agente') #>> '{}' = 'uazapi'
                  then 'uazapi' else 'cloud_api' end::public.modo_mensageria;

  v_exec := privado.venda_automacao_iniciar(v_t.familia_id, v_auto,
    pg_catalog.jsonb_build_object('tarefa_id', v_t.id, 'etapa', 'envio_automatico',
                                  'canal', v_canal, 'categoria', v_categoria));
  if v_exec is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'freio_ou_automacao_desligada');
  end if;
  -- fora do alcance do motor de automações até o registro (mesma razão da 0078)
  update public.automacao_execucao e set agendada_para = 'infinity' where e.id = v_exec;

  v_pode := privado.pode_enviar_mensagem(v_t.familia_id, v_categoria, v_canal);
  if not coalesce((v_pode ->> 'pode')::boolean, false) then
    update public.automacao_execucao e
       set status = 'falhou', agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object('motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'))
     where e.id = v_exec;
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'));
  end if;

  v_nome := privado.venda_primeiro_nome(v_p.nome);
  select max(c.ultima_entrada_em) into v_ultima from public.conversa c where c.familia_id = v_t.familia_id;

  return pg_catalog.jsonb_build_object(
    'enviar', true,
    'execucao_id', v_exec,
    'familia_id', v_t.familia_id,
    'telefone', v_tel,
    'canal', v_canal,
    'categoria', v_categoria,
    'mensagem_chave', v_chave,
    'nome', v_nome,
    -- só as que o texto declara; o link o app já conhece
    'variaveis', (select coalesce(pg_catalog.jsonb_object_agg(v.key, v.value), '{}'::jsonb)
                    from pg_catalog.jsonb_each_text(v_vars - 'link') v
                   where exists (select 1 from pg_catalog.regexp_matches(v_m.texto, '\{([a-z_]+)\}', 'g') as x(m)
                                  where x.m[1] = v.key)),
    'texto', privado.aplicar_texto(v_m.texto, v_nome, v_vars),
    'ultima_entrada_em', v_ultima,
    'janela_horas', privado.venda_numero('whatsapp_janela_horas'),
    'modelo', (select pg_catalog.jsonb_build_object(
                        'mensagem_chave', w.mensagem_chave, 'nome_meta', w.nome_meta, 'idioma', w.idioma,
                        'variaveis', w.variaveis, 'valores_padrao', w.valores_padrao, 'texto', w.texto)
                 from privado.modelo_whatsapp w
                where w.mensagem_chave = v_chave and w.idioma = 'pt_BR' and w.status = 'aprovado'
                order by w.aprovado_em desc, w.id limit 1));
end;
$$;
comment on function public.envio_tarefa_preparar(uuid) is '[0095, D-35; 0118; 0120] Prepara o envio automático da mensagem de uma tarefa (chave em parametro.envio_automatico_tarefas): texto aprovado, toda variável do texto (os {marcadores} do próprio texto) com valor (privado.envio_tarefa_variaveis; semanas calculado na hora), uma tentativa só (reserva em automacao_execucao, agendada_para no infinito até o registro), privado.pode_executar pela automação do parâmetro e privado.pode_enviar_mensagem no canal vigente. Recusa também o aviso pagamento_confirmado com o bebê já nascido (bebe_ja_nasceu). Devolve telefone, texto (link de pagamento já trocado; o do formulário como @@LINK@@) e as variáveis para o modelo da Meta, ou o motivo de não enviar. Só service_role.';


comment on function public.envio_tarefa_registrar(uuid, boolean, text) is '[0095; 0118; 0120] Fecha a tentativa de envio automático de uma tarefa. Enviado: conclui a tarefa, grava a mensagem do sistema na conversa iniciada pela família (o link do formulário vira [link]; demais variáveis recalculadas por privado.envio_tarefa_variaveis na hora do registro, então semanas, enfermeira, dia e hora podem diferir do que saiu se mudarem entre o envio e o registro; o texto não é guardado para não gravar a idade gestacional) e marca a execução como executada. Não enviado: execução falhou com o motivo e a tarefa humana segue aberta. Só service_role.';
