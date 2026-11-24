-- =============================================================================
-- 0096_envio_automatico_lista_teste.sql · [R8] Envio automático respeita o modo teste
--
-- Com parametro.agente_modo = 'teste' (homologação), a Isadora só fala com os
-- números de agente_whitelist. Os envios automáticos da 0095 (link de
-- pagamento, formulário e cartão de nascimento) passam a seguir a mesma regra:
-- o seed sintético tem telefones fictícios que podem pertencer a alguém de
-- verdade. Em 'producao' nada muda. Fora da lista, a tarefa humana segue
-- aberta e o cartão diz por que não saiu.
-- =============================================================================

create or replace function privado.envio_bloqueado_teste(p_telefone text) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select coalesce(privado.agente_parametro('agente_modo') #>> '{}', '') = 'teste'
     and not exists (select 1 from privado.agente_lista_telefones('agente_whitelist') t(n)
                      where t.n = privado.telefone_normalizado(p_telefone))
$$;
comment on function privado.envio_bloqueado_teste(text) is '[0096] Verdadeiro quando o agente está em modo teste e o telefone não está em agente_whitelist: nenhum envio automático sai. Sem grant.';
revoke execute on function privado.envio_bloqueado_teste(text) from public, anon, authenticated, service_role;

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
  -- [0096] em homologação (agente_modo = teste) só sai para a lista de teste
  if privado.envio_bloqueado_teste(v_p.telefone_e164) then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'fora_da_lista_de_teste');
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
