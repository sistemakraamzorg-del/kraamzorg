-- =============================================================================
-- 0095_envio_automatico.sql · [R8] Envio automático pelo número oficial (D-35)
--
-- Três mensagens que hoje esperam alguém tocar no link wa.me passam a sair
-- pelo adaptador de mensageria, na conversa que a família começou:
--   1. link de pagamento: sai sozinho com o contrato assinado (webhook da
--      Autentique, ou a tela da cobrança quando o link é refeito depois);
--   2. link do formulário do contrato: sai no toque de "Gerar e enviar";
--   3. cartão de nascimento (arte de boas-vindas): sai no toque de "Enviar
--      pelo WhatsApp", com a imagem montada no aparelho.
--
-- 1 e 2 seguem o desenho da pesquisa (0078): preparar (reserva uma tentativa
-- por tarefa em automacao_execucao e confere freio e texto aprovado),
-- liberado (o freio de novo, no instante de sair) e registrar (grava a
-- mensagem como sistema e conclui a tarefa; sem envio, a tarefa humana segue
-- aberta). Só service_role: quem chama é o servidor do app.
--
-- 3 é ação de uma pessoa logada: duas funções de api, com papel, AAL2 e
-- acesso à família. A imagem nunca passa pelo banco nem pelo storage.
--
-- Nenhum texto mora no código: cada envio usa só mensagem_modelo aprovado.
-- link_pagamento e formulario_contrato já existem; a legenda do cartão entra
-- em rascunho. [confirmar: Leonardo, C-51]
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('envio_automatico_tarefas',
   '{"link_pagamento": "pos_assinatura", "formulario_contrato": "contrato_fechado"}',
   '[0095, D-35] Tarefas cuja mensagem sai sozinha pelo WhatsApp: chave do texto (mensagem_modelo) e a automação que liga, desliga e passa pelo freio. Tirar uma chave daqui devolve aquele envio à tarefa humana. Só sai com o texto aprovado. [confirmar: Leonardo, C-51]')
on conflict (chave) do nothing;

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status, aprovado_em) values
  ('arte_boas_vindas_legenda', 'whatsapp', 'familia',
   E'{nome}, preparamos este cartão para celebrar essa chegada com vocês. Seguimos juntos nesta nova etapa 🤍',
   array['nome'], 'rascunho', null)
on conflict (chave) do nothing;


-- =============================================================================
-- 1 e 2. Mensagem de tarefa (link de pagamento e formulário)
-- =============================================================================

-- Tarefas abertas de envio do link de pagamento (as que privado.cobranca_gravar_link
-- criou), de uma cobrança ou de um contrato inteiro. No pedido (0051) o link nasce
-- antes da assinatura: é o webhook da assinatura que manda todas.
create or replace function public.envio_tarefas_link_pagamento(p_contrato_id uuid, p_cobranca_id uuid default null)
  returns setof uuid
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select t.id from public.tarefa t
   where t.payload ->> 'acao' = 'link_pagamento'
     and t.status in ('aberta', 'em_andamento')
     and (p_contrato_id is null or t.payload ->> 'contrato_id' = p_contrato_id::text)
     and (p_cobranca_id is null or t.payload ->> 'cobranca_id' = p_cobranca_id::text)
     and (p_contrato_id is not null or p_cobranca_id is not null)
   order by t.criado_em
$$;
comment on function public.envio_tarefas_link_pagamento(uuid, uuid) is '[0095] Tarefas abertas de envio do link de pagamento de um contrato ou de uma cobrança. Só service_role.';

-- Prepara e reserva: uma tentativa automática por tarefa.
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
  v_link      text;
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

  v_p := privado.venda_contato(v_t.familia_id);
  v_tel := coalesce(v_t.payload ->> 'telefoneE164', v_p.telefone_e164);
  if v_tel is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_telefone');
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

  -- o link de pagamento vem da cobrança; o do formulário só existe na memória
  -- do servidor, então fica a marca @@LINK@@ para o app trocar
  select c.link_pagamento into v_link from public.cobranca c
   where c.id = nullif(v_t.payload ->> 'cobranca_id', '')::uuid;
  v_vars := pg_catalog.jsonb_build_object('link', coalesce(v_link, '@@LINK@@'));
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
comment on function public.envio_tarefa_preparar(uuid) is '[0095, D-35] Prepara o envio automático da mensagem de uma tarefa (chave em parametro.envio_automatico_tarefas): uma tentativa só (reserva em automacao_execucao, agendada_para no infinito até o registro), texto aprovado, privado.pode_executar pela automação do parâmetro e privado.pode_enviar_mensagem no canal vigente. Devolve telefone e texto (link de pagamento já trocado; o do formulário como @@LINK@@), ou o motivo de não enviar. Só service_role.';

-- O freio de novo, no instante de sair (invariante 3).
create or replace function public.envio_tarefa_liberado(p_execucao_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e    public.automacao_execucao;
  v_pode jsonb;
begin
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.status <> 'agendada'
     or v_e.payload ->> 'etapa' is distinct from 'envio_automatico'
     or v_e.payload ->> 'tarefa_id' is null then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'execucao_invalida');
  end if;
  if not privado.pode_executar(v_e.familia_id, v_e.automacao_id, v_e.id) then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'familia_em_estado_sensivel');
  end if;
  v_pode := privado.pode_enviar_mensagem(v_e.familia_id,
              (v_e.payload ->> 'categoria')::public.categoria_automacao,
              (v_e.payload ->> 'canal')::public.modo_mensageria);
  return pg_catalog.jsonb_build_object(
    'pode', coalesce((v_pode ->> 'pode')::boolean, false),
    'motivo', coalesce(v_pode ->> 'motivo', ''));
end;
$$;
comment on function public.envio_tarefa_liberado(uuid) is '[0095] Reconsulta privado.pode_executar e privado.pode_enviar_mensagem para a execução reservada, no instante em que o adaptador vai enviar. Só service_role.';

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
  v_link     text;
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
    select c.link_pagamento into v_link from public.cobranca c
     where c.id = nullif(v_t.payload ->> 'cobranca_id', '')::uuid;
    select privado.aplicar_texto(m.texto, privado.venda_primeiro_nome((privado.venda_contato(v_e.familia_id)).nome),
                                 pg_catalog.jsonb_build_object('link', coalesce(v_link, '[link]')))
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
comment on function public.envio_tarefa_registrar(uuid, boolean, text) is '[0095] Fecha a tentativa de envio automático de uma tarefa. Enviado: conclui a tarefa, grava a mensagem do sistema na conversa iniciada pela família (o link do formulário vira [link]) e marca a execução como executada. Não enviado: execução falhou com o motivo e a tarefa humana segue aberta. Só service_role.';


-- =============================================================================
-- 3. Cartão de nascimento (arte de boas-vindas), no toque de quem montou
-- =============================================================================

create or replace function api.preparar_envio_arte(p_familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f    public.familia;
  v_p    public.pessoa;
  v_m    public.mensagem_modelo;
  v_pode jsonb;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if p_familia_id is null or not privado.tem_acesso_familia(p_familia_id) then
    raise exception 'api.preparar_envio_arte: só quem vê a família envia o cartão (PRD 13)'
      using errcode = '42501';
  end if;
  select f.* into v_f from public.familia f where f.id = p_familia_id;
  if v_f.data_nascimento is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_nascimento');
  end if;
  select m.* into v_m from public.mensagem_modelo m where m.chave = 'arte_boas_vindas_legenda';
  if v_m.status is distinct from 'aprovado' then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'texto_nao_aprovado');
  end if;
  v_p := privado.venda_contato(v_f.id);
  if v_p.telefone_e164 is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_telefone');
  end if;
  -- operacional: nunca em bloqueio_total nem encerrado_sensivel (a mesma regra da tela)
  v_pode := privado.pode_enviar_mensagem(v_f.id, 'operacional', 'uazapi');
  if not coalesce((v_pode ->> 'pode')::boolean, false) then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'));
  end if;
  return pg_catalog.jsonb_build_object(
    'enviar', true,
    'telefone', v_p.telefone_e164,
    'legenda', privado.aplicar_texto(v_m.texto, privado.venda_primeiro_nome(v_p.nome), '{}'::jsonb));
end;
$$;
comment on function api.preparar_envio_arte(uuid) is '[0095, D-35] Confere se o cartão de nascimento pode sair pelo WhatsApp agora: nascimento registrado, legenda arte_boas_vindas_legenda aprovada, telefone do contato principal e privado.pode_enviar_mensagem (operacional, uazapi). Chamada de novo no instante do envio. Comercial, coordenação e diretoria com AAL2 e acesso à família.';

create or replace function api.registrar_envio_arte(p_familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid      uuid := auth.uid();
  v_conversa uuid;
  v_p        public.pessoa;
  v_legenda  text;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if p_familia_id is null or not privado.tem_acesso_familia(p_familia_id) then
    raise exception 'api.registrar_envio_arte: só quem vê a família registra o envio (PRD 13)'
      using errcode = '42501';
  end if;
  v_p := privado.venda_contato(p_familia_id);
  select c.id into v_conversa from public.conversa c
   where c.familia_id = p_familia_id and c.iniciada_por = 'cliente'
   order by (v_p.telefone_e164 is not null
             and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_p.telefone_e164)) desc,
            coalesce(c.ultima_entrada_em, c.primeira_msg_em, c.criado_em) desc
   limit 1;
  if v_conversa is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'sem_conversa');
  end if;
  select privado.aplicar_texto(m.texto, privado.venda_primeiro_nome(v_p.nome), '{}'::jsonb)
    into v_legenda from public.mensagem_modelo m where m.chave = 'arte_boas_vindas_legenda';
  -- a imagem nunca fica no banco: a conversa guarda só a legenda
  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, criado_por)
  values (v_conversa, 'saida', 'humano', 'imagem', privado.mascarar_documentos(coalesce(v_legenda, '')), v_uid);
  -- mesma pausa da mensagem digitada pela equipe (o eco do app é ignorado)
  update public.conversa c
     set ultima_saida_em = pg_catalog.now(),
         agente_pausado_ate = greatest(c.agente_pausado_ate, pg_catalog.now() + pg_catalog.make_interval(
           secs => (privado.agente_parametro_numero('agente_pausa_humano_horas') * 3600)::double precision)),
         agente_pausa_motivo = coalesce(c.agente_pausa_motivo, 'envio_do_sistema')
   where c.id = v_conversa;
  perform privado.venda_log('arte_boas_vindas_enviada', 'familia', p_familia_id::text, null, '{}'::jsonb);
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
comment on function api.registrar_envio_arte(uuid) is '[0095, D-35] Grava na conversa iniciada pela família que o cartão de nascimento saiu (tipo imagem, só a legenda; a imagem nunca fica no banco). Comercial, coordenação e diretoria com AAL2 e acesso à família.';


-- =============================================================================
-- Grants (execute padrão para public é revogado em todo schema)
-- =============================================================================

revoke execute on function public.envio_tarefas_link_pagamento(uuid, uuid)     from public, anon, authenticated;
revoke execute on function public.envio_tarefa_preparar(uuid)                    from public, anon, authenticated;
revoke execute on function public.envio_tarefa_liberado(uuid)                    from public, anon, authenticated;
revoke execute on function public.envio_tarefa_registrar(uuid, boolean, text)    from public, anon, authenticated;
grant  execute on function public.envio_tarefas_link_pagamento(uuid, uuid)     to service_role;
grant  execute on function public.envio_tarefa_preparar(uuid)                    to service_role;
grant  execute on function public.envio_tarefa_liberado(uuid)                    to service_role;
grant  execute on function public.envio_tarefa_registrar(uuid, boolean, text)    to service_role;

revoke execute on function api.preparar_envio_arte(uuid)  from public, anon, service_role;
revoke execute on function api.registrar_envio_arte(uuid) from public, anon, service_role;
grant  execute on function api.preparar_envio_arte(uuid)  to authenticated;
grant  execute on function api.registrar_envio_arte(uuid) to authenticated;
