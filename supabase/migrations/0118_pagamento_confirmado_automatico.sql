-- =============================================================================
-- 0118_pagamento_confirmado_automatico.sql · [R12] "Pagamento confirmado" sai sozinho
--
-- A tarefa "avisar que o pagamento foi confirmado" (privado.venda_realizada,
-- 0051) passa a seguir o caminho do envio automático das tarefas (0095, 0096):
-- o webhook da InfinitePay (e o da Autentique, quando a família pagou antes de
-- assinar) chama preparar, liberado e registrar. Sem envio, a tarefa humana
-- segue aberta, como sempre.
--
--   1. parametro.envio_automatico_tarefas ganha pagamento_confirmado e
--      pagamento_confirmado_34s, as duas pela automação pagamento_confirmado
--      (seed): desligar a automação ou tirar a chave devolve o envio à tarefa.
--   2. privado.envio_tarefa_variaveis: as variáveis do texto de uma tarefa.
--      {semanas} é calculado com public.ig(dpp, hoje) no instante do envio e
--      nunca é gravado (a idade gestacional não mora em coluna nem em payload).
--   3. envio_tarefa_preparar: recusa (variavel_sem_valor) quando o texto pede
--      uma variável sem valor, antes de gastar a tentativa, e devolve as
--      variáveis para o modelo da Meta (Cloud API).
--   4. envio_tarefa_registrar: a conversa guarda o texto com as mesmas variáveis.
--   5. envio_tarefas_pagamento_confirmado: as tarefas abertas desse aviso.
--
-- O gatilho é o pagamento confirmado (fato), nunca a DPP: a DPP só preenche o
-- número de semanas do texto que a baixa já escolheu.
--
-- Os dois textos seguem em rascunho (a 0105 voltou os dois para rascunho ao
-- trocar "a Edilaine" por "a enfermeira"): nada sai sozinho até a aprovação.
-- [confirmar: Leonardo]
-- =============================================================================

update public.parametro
   set valor = valor || '{"pagamento_confirmado": "pagamento_confirmado", "pagamento_confirmado_34s": "pagamento_confirmado"}'::jsonb,
       atualizado_em = now()
 where chave = 'envio_automatico_tarefas' and pg_catalog.jsonb_typeof(valor) = 'object';

create function privado.envio_tarefa_variaveis(p_tarefa_id uuid, p_link_padrao text) returns jsonb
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
                        where f.id = t.familia_id and f.dpp is not null and f.data_nascimento is null)))
    from public.tarefa t
   where t.id = p_tarefa_id
$$;
comment on function privado.envio_tarefa_variaveis(uuid, text) is '[0118] Variáveis do texto de uma tarefa de envio automático: link (o da cobrança, ou o padrão passado) e semanas (public.ig(dpp, hoje em America/Sao_Paulo), só em gestação; calculado na hora, nunca gravado). Sem grant.';
revoke execute on function privado.envio_tarefa_variaveis(uuid, text) from public, anon, authenticated, service_role;

create function public.envio_tarefas_pagamento_confirmado(p_contrato_id uuid, p_cobranca_id uuid default null)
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
     and (p_contrato_id is null or c.contrato_id = p_contrato_id)
     and (p_cobranca_id is null or c.id = p_cobranca_id)
     and (p_contrato_id is not null or p_cobranca_id is not null)
   order by t.criado_em
$$;
comment on function public.envio_tarefas_pagamento_confirmado(uuid, uuid) is '[0118] Tarefas abertas do aviso de pagamento confirmado (privado.venda_realizada) de um contrato ou de uma cobrança. Só service_role.';
revoke execute on function public.envio_tarefas_pagamento_confirmado(uuid, uuid) from public, anon, authenticated;
grant  execute on function public.envio_tarefas_pagamento_confirmado(uuid, uuid) to service_role;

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

  -- [0118] variável que o texto pede e a família não tem (por exemplo {semanas}
  -- sem DPP, ou com o bebê já nascido): nada sai com buraco no texto, e a
  -- tentativa não é gasta. O link do formulário é o único que o app completa.
  v_vars := privado.envio_tarefa_variaveis(v_t.id, '@@LINK@@');
  if exists (select 1 from pg_catalog.unnest(v_m.variaveis) as x(nome)
              where x.nome <> 'nome' and coalesce(v_vars ->> x.nome, '') = '') then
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
                   where v.key = any (v_m.variaveis)),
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
comment on function public.envio_tarefa_preparar(uuid) is '[0095, D-35; 0118] Prepara o envio automático da mensagem de uma tarefa (chave em parametro.envio_automatico_tarefas): texto aprovado, toda variável do texto com valor (privado.envio_tarefa_variaveis; semanas calculado na hora), uma tentativa só (reserva em automacao_execucao, agendada_para no infinito até o registro), privado.pode_executar pela automação do parâmetro e privado.pode_enviar_mensagem no canal vigente. Devolve telefone, texto (link de pagamento já trocado; o do formulário como @@LINK@@) e as variáveis para o modelo da Meta, ou o motivo de não enviar. Só service_role.';

create or replace function public.envio_tarefa_registrar(p_execucao_id uuid, p_enviado boolean, p_motivo text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e        public.automacao_execucao;
  v_t        public.tarefa;
  v_conversa uuid;
  v_texto    text;
  v_tel      text;
begin
  perform pg_catalog.set_config('app.origem', 'cron', true);
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.payload ->> 'etapa' is distinct from 'envio_automatico'
     or v_e.payload ->> 'tarefa_id' is null
     or v_e.status not in ('agendada', 'abortada_freio') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'execucao_invalida');
  end if;
  select t.* into v_t from public.tarefa t where t.id = (v_e.payload ->> 'tarefa_id')::uuid for update;

  if not coalesce(p_enviado, false) or v_e.status <> 'agendada' then
    -- não saiu: a tarefa humana segue aberta, com o wa.me de sempre
    update public.automacao_execucao e
       set status = case when e.status = 'agendada' then 'falhou'::public.status_execucao else e.status end,
           agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object(
                       'motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80))
     where e.id = v_e.id;
    perform privado.venda_log('envio_automatico_falhou', 'tarefa', v_t.id::text, null,
      pg_catalog.jsonb_build_object('motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80)));
    return pg_catalog.jsonb_build_object('ok', true, 'enviado', false);
  end if;

  update public.tarefa t
     set status = 'concluida', concluida_em = pg_catalog.now()
   where t.id = v_t.id and t.status in ('aberta', 'em_andamento');

  -- a conversa guarda o que saiu; o link do formulário vale uma vez e nunca fica no banco
  v_tel := v_t.payload ->> 'telefoneE164';
  select c.id into v_conversa from public.conversa c
   where c.familia_id = v_e.familia_id and c.iniciada_por = 'cliente'
   order by (v_tel is not null
             and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)) desc,
            coalesce(c.ultima_entrada_em, c.primeira_msg_em, c.criado_em) desc
   limit 1;
  if v_conversa is not null then
    select privado.aplicar_texto(m.texto, privado.venda_primeiro_nome((privado.venda_contato(v_e.familia_id)).nome),
                                 privado.envio_tarefa_variaveis(v_t.id, '[link]'))
      into v_texto from public.mensagem_modelo m where m.chave = v_t.payload ->> 'mensagemChave';
    insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo)
    values (v_conversa, 'saida', 'sistema', 'texto', privado.mascarar_documentos(coalesce(v_texto, '')));
    -- o eco desta mensagem é ignorado pelo webhook (track_source do app), então a
    -- pausa que a mensagem digitada pela equipe daria vem daqui: a Isadora não
    -- responde por cima do link que o sistema acabou de mandar
    update public.conversa c
       set ultima_saida_em = pg_catalog.now(),
           agente_pausado_ate = greatest(c.agente_pausado_ate, pg_catalog.now() + pg_catalog.make_interval(
             secs => (privado.agente_parametro_numero('agente_pausa_humano_horas') * 3600)::double precision)),
           agente_pausa_motivo = coalesce(c.agente_pausa_motivo, 'envio_do_sistema')
     where c.id = v_conversa;
  end if;

  update public.automacao_execucao e set agendada_para = pg_catalog.clock_timestamp() where e.id = v_e.id;
  perform privado.venda_automacao_concluir(v_e.id);
  perform privado.venda_log('envio_automatico_feito', 'tarefa', v_t.id::text, null,
    pg_catalog.jsonb_build_object('canal', v_e.payload ->> 'canal', 'chave', v_t.payload ->> 'mensagemChave'));
  return pg_catalog.jsonb_build_object('ok', true, 'enviado', true);
end;
$$;
comment on function public.envio_tarefa_registrar(uuid, boolean, text) is '[0095; 0118] Fecha a tentativa de envio automático de uma tarefa. Enviado: conclui a tarefa, grava a mensagem do sistema na conversa iniciada pela família (o link do formulário vira [link]; demais variáveis por privado.envio_tarefa_variaveis) e marca a execução como executada. Não enviado: execução falhou com o motivo e a tarefa humana segue aberta. Só service_role.';
