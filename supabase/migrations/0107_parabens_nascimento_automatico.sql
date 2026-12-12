-- =============================================================================
-- 0107_parabens_nascimento_automatico.sql · [v5 6.3, D-38] Parabéns pelo nascimento
--
-- Os parabéns pelo nascimento saem sozinhos, junto com o card da enfermeira
-- designada. A mensagem não pede mais a previsão de alta: só avisa que a
-- enfermeira vai entrar em contato para combinar o início do atendimento (o
-- texto mora em mensagem_modelo parabens_nascimento, com aprovação do
-- Leonardo; esta migration não mexe em texto).
--
-- A enfermeira é designada depois do nascimento (D-25), então o momento é o
-- registro da designação com o nascimento já registrado (ou o registro do
-- nascimento com a titular já designada). As duas ações são da coordenação,
-- na tela do Radar, e é nela que o card é montado (o card é desenhado no
-- navegador, 0090: a imagem nunca vai ao banco nem ao storage).
--
--   1. A tarefa dos parabéns nasce com nascimento e titular (não mais só com o
--      nascimento), sem pedir a previsão de alta. É ela o caminho humano:
--      se nada sair sozinho, continua aberta, com o texto e o card na tela.
--   2. api.preparar_parabens_nascimento, api.parabens_nascimento_liberado e
--      api.registrar_parabens_nascimento: o mesmo desenho do envio automático
--      (0095): uma tentativa por tarefa, só texto aprovado, freio e porta de
--      saída conferidos na reserva e de novo no instante de sair.
--
-- Nunca sai por fora da porta: privado.pode_executar (automação nascimento),
-- privado.pode_enviar_mensagem (freio, não contatar, conversa iniciada pela
-- família, janela de horário) e, por ser comemoração, só com a família em
-- estado normal (em atenção fica com a coordenação, como o card no Radar).
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('parabens_nascimento_automatico', 'true',
   '[0107, D-38] Verdadeiro: os parabéns pelo nascimento saem sozinhos pelo WhatsApp, com o card da enfermeira, quando a coordenação registra a designação (nascimento já registrado). Falso devolve o envio à tarefa humana. Só sai com os textos aprovados (parabens_nascimento e os do card) e pela porta de saída.')
on conflict (chave) do nothing;


-- =============================================================================
-- 1. A tarefa dos parabéns: com nascimento e titular
-- =============================================================================

create function privado.parabens_nascimento_texto(p_familia_id uuid) returns text
  language sql
  stable
  set search_path = ''
  as $$
  select privado.aplicar_texto(
           m.texto,
           privado.venda_primeiro_nome((privado.venda_contato(p_familia_id)).nome),
           pg_catalog.jsonb_build_object(
             'bebe', coalesce((select pg_catalog.string_agg(coalesce(nullif(pg_catalog.btrim(b.nome), ''), 'seu bebê'), ' e '
                                                            order by b.ordem)
                                 from public.bebe b where b.familia_id = p_familia_id), 'seu bebê'),
             'enfermeira', coalesce(privado.venda_primeiro_nome(privado.op_nome_profissional(
                             (privado.op_designada(p_familia_id, 'titular')).profissional_id)), 'equipe')))
    from public.mensagem_modelo m
   where m.chave = 'parabens_nascimento'
$$;
comment on function privado.parabens_nascimento_texto(uuid) is '[0107] Texto de mensagem_modelo parabens_nascimento com as variáveis de agora: primeiro nome do contato, nome do bebê (ou dos bebês) e primeiro nome da enfermeira titular. Sem grant.';

create function privado.parabens_nascimento_tarefa(p_familia_id uuid) returns uuid
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_f  public.familia;
  v_id uuid;
begin
  select f.* into v_f from public.familia f where f.id = p_familia_id;
  if v_f.id is null or v_f.data_nascimento is null
     or (privado.op_designada(v_f.id, 'titular')).id is null
     or not coalesce((select a.ativa from public.automacao a where a.id = 'nascimento'), false) then
    return null;
  end if;

  -- tarefa aberta (a que nasceu pela regra antiga, ou depois de uma troca de
  -- enfermeira) ganha o título e o texto de agora
  update public.tarefa t
     set titulo = 'Dar os parabéns pelo nascimento e enviar o card da enfermeira',
         payload = (t.payload - 'pedir_previsao_alta')
                   || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                        'textoSugerido', privado.parabens_nascimento_texto(v_f.id)))
   where t.familia_id = v_f.id and t.status in ('aberta', 'em_andamento')
     and t.payload ->> 'mensagemChave' = 'parabens_nascimento';
  -- uma vez por família: trocar a enfermeira não dá os parabéns de novo
  if exists (select 1 from public.tarefa t
              where t.familia_id = v_f.id and t.payload ->> 'mensagemChave' = 'parabens_nascimento') then
    return null;
  end if;

  -- o freio decide dentro de venda_criar_tarefa (operacional, não contatar)
  v_id := privado.venda_criar_tarefa(v_f.id, 'outro', 'Dar os parabéns pelo nascimento e enviar o card da enfermeira',
            null, 'alta', pg_catalog.clock_timestamp() + interval '2 hours',
            null, null, 'operacional', '{}'::jsonb);
  if v_id is not null then
    update public.tarefa t
       set papel_responsavel = 'coordenacao', origem_automacao_id = 'nascimento',
           payload = t.payload || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                       'mensagemChave', 'parabens_nascimento',
                       'textoSugerido', privado.parabens_nascimento_texto(v_f.id)))
     where t.id = v_id;
  end if;
  return v_id;
end;
$$;
comment on function privado.parabens_nascimento_tarefa(uuid) is '[0107, v5 6.3] Tarefa dos parabéns pelo nascimento (texto parabens_nascimento, coordenação): nasce uma vez por família, com o nascimento registrado e a enfermeira titular designada, sob o freio. Tarefa já aberta ganha o título e o texto de agora (sem pedir a previsão de alta, com o nome da titular). É o caminho humano quando o envio automático não sai. Sem grant.';

-- Designação da titular aceita (registro da coordenação ou aceite pelo app):
-- com o nascimento já registrado, é a hora dos parabéns.
create function privado.ao_aceitar_titular() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  perform privado.parabens_nascimento_tarefa(
    (select a.familia_id from public.acompanhamento a where a.id = new.acompanhamento_id));
  return null;
end;
$$;
comment on function privado.ao_aceitar_titular() is '[0107] Gatilho AFTER INSERT OR UPDATE de designacao: titular aceita chama privado.parabens_nascimento_tarefa (que só age com o nascimento registrado). Não fala com a família: só abre ou atualiza a tarefa interna.';

create trigger parabens_ao_aceitar_titular
  after insert or update of status on public.designacao
  for each row when (new.papel = 'titular' and new.status = 'aceita')
  execute function privado.ao_aceitar_titular();


-- Corpo copiado da 0073; muda só o bloco dos parabéns.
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

    -- [0107, v5 6.3] os parabéns vão com o card da enfermeira e não pedem mais
    -- a previsão de alta: a tarefa nasce aqui se a titular já está designada;
    -- sem titular, nasce na designação (privado.ao_aceitar_titular)
    perform privado.parabens_nascimento_tarefa(v_f.id);
  end if;

  perform privado.op_evento(v_f.id, 'nascimento', 'Nascimento registrado em ' || privado.formatar_data(v_f.data_nascimento),
    pg_catalog.jsonb_build_object('data_nascimento', v_f.data_nascimento), false);
  return pg_catalog.jsonb_build_object('aplicado', true, 'estagio_p2',
    (select o.estagio_p2 from public.oportunidade o where o.id = v_o.id));
end;
$$;
comment on function privado.aplicar_nascimento(uuid) is '[P36 item 4] Efeitos do nascimento de uma família com contrato: P2 para bebe_nasceu (e aguardando_alta se a previsão veio), tarefa para o pré-natal que ficou para trás, [0073, D-25] tarefa de registrar a enfermeira (prioridade alta: é o passo normal depois do nascimento), aviso à operação e à enfermeira já designada, se houver, e [0107, v5 6.3] a tarefa dos parabéns (privado.parabens_nascimento_tarefa) quando a titular já está designada; sem titular, ela nasce na designação. A mensagem não pede mais a previsão de alta. A agenda se recalcula sozinha: public.ocupacao_projetada passa a usar a data do nascimento. Lead sem contrato: nada. Sem grant.';

-- Corpo copiado da 0021; muda só o filtro da tarefa que a previsão conclui.
create or replace function api.registrar_previsao_alta(familia_id uuid, previsao_alta date) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f public.familia;
  v_o public.oportunidade;
  v_a public.acompanhamento;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if registrar_previsao_alta.familia_id is null or registrar_previsao_alta.previsao_alta is null then
    perform privado.operacao_recusar('dados_obrigatorios', 'familia_id e previsao_alta');
  end if;

  select f.* into v_f from public.familia f where f.id = registrar_previsao_alta.familia_id and f.mesclada_em_id is null for update;
  if not found then
    perform privado.operacao_recusar('familia_inexistente');
  end if;
  if v_f.data_nascimento is null then
    perform privado.operacao_recusar('sem_nascimento');
  end if;
  if v_f.data_alta is not null then
    perform privado.operacao_recusar('alta_ja_registrada');
  end if;
  if registrar_previsao_alta.previsao_alta < v_f.data_nascimento then
    perform privado.operacao_recusar('previsao_antes_do_nascimento');
  end if;
  v_o := privado.venda_oportunidade(v_f.id);
  v_a := privado.op_acompanhamento(v_f.id);
  if v_o.id is null or v_a.id is null then
    perform privado.operacao_recusar('sem_contrato');
  end if;

  update public.acompanhamento a set previsao_alta = registrar_previsao_alta.previsao_alta where a.id = v_a.id;
  perform privado.op_avancar_p2(v_o.id, 'aguardando_alta', 'Previsão de alta informada');
  update public.tarefa t
     set status = 'concluida', concluida_em = pg_catalog.now(), concluida_por = auth.uid()
   where t.familia_id = v_f.id and t.status in ('aberta', 'em_andamento')
     and t.payload ->> 'mensagemChave' = 'parabens_nascimento'
     -- [0107] só a tarefa antiga pedia a previsão; a de agora são os parabéns
     -- com o card e continua aberta até alguém mandar
     and t.payload ->> 'pedir_previsao_alta' = 'true';
  perform privado.op_evento(v_f.id, 'nascimento', 'Previsão de alta: ' || privado.formatar_data(registrar_previsao_alta.previsao_alta),
    pg_catalog.jsonb_build_object('previsao_alta', registrar_previsao_alta.previsao_alta), false);
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
comment on function api.registrar_previsao_alta(uuid, date) is '[P36 item 4] Previsão de alta (estimativa, guardada em acompanhamento.previsao_alta): depois do nascimento e antes da alta, leva o P2 a aguardando_alta e conclui a tarefa antiga que pedia a previsão (a tarefa dos parabéns da 0107 não pede e segue aberta). Coordenação e diretoria, AAL2. Não é a data_alta.';


-- =============================================================================
-- 2. O envio automático, pela porta de saída
-- =============================================================================

-- Confere tudo e reserva a tentativa (uma por tarefa). A imagem do card é
-- montada no aparelho de quem registrou a designação e nunca passa por aqui.
create function api.preparar_parabens_nascimento(p_familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f    public.familia;
  v_t    public.tarefa;
  v_p    public.pessoa;
  v_tel  text;
  v_exec uuid;
  v_pode jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if p_familia_id is null or not privado.tem_acesso_familia(p_familia_id) then
    raise exception 'api.preparar_parabens_nascimento: só quem vê a família envia os parabéns (PRD 13)'
      using errcode = '42501';
  end if;

  if privado.venda_parametro('parabens_nascimento_automatico') is distinct from 'true'::jsonb then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'nao_automatico');
  end if;
  select f.* into v_f from public.familia f where f.id = p_familia_id and f.mesclada_em_id is null;
  if v_f.id is null or v_f.data_nascimento is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_nascimento');
  end if;
  if (privado.op_designada(v_f.id, 'titular')).id is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_titular');
  end if;

  -- a tarefa aberta é a prova de que os parabéns ainda não foram dados; com a
  -- linha travada, uma segunda chamada (outra aba, outra pessoa) espera e cai
  -- na reserva
  select t.* into v_t from public.tarefa t
   where t.familia_id = v_f.id and t.status in ('aberta', 'em_andamento')
     and t.payload ->> 'mensagemChave' = 'parabens_nascimento'
   order by t.criado_em, t.id limit 1
   for update;
  if not found then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_tarefa');
  end if;
  if exists (select 1 from public.automacao_execucao e
              where e.automacao_id = 'nascimento'
                and e.payload ->> 'tarefa_id' = v_t.id::text
                and e.payload ->> 'etapa' = 'parabens_nascimento') then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'ja_tentado');
  end if;

  -- só texto aprovado sai sozinho: a mensagem e os quatro textos do card
  if (select pg_catalog.count(*) from public.mensagem_modelo m
       where m.status = 'aprovado'
         and m.chave in ('parabens_nascimento', 'card_enfermeira_titulo', 'card_enfermeira_apresentacao_padrao',
                         'arte_boas_vindas_marca', 'arte_boas_vindas_slogan')) < 5 then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'texto_nao_aprovado');
  end if;

  v_p := privado.venda_contato(v_f.id);
  v_tel := coalesce(v_t.payload ->> 'telefoneE164', v_p.telefone_e164);
  if v_tel is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_telefone');
  end if;
  -- em homologação (agente_modo = teste) só sai para a lista de teste (0096)
  if privado.envio_bloqueado_teste(v_tel) then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'fora_da_lista_de_teste');
  end if;
  -- comemoração só com a família em estado normal: em atenção, a coordenação
  -- decide e manda pela tarefa (a porta de saída barra os estados de bloqueio)
  if v_f.estado_sensivel <> 'normal' then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'freio_' || v_f.estado_sensivel::text);
  end if;

  -- a reserva: privado.pode_executar (freio e automação ligada)
  v_exec := privado.venda_automacao_iniciar(v_f.id, 'nascimento',
    pg_catalog.jsonb_build_object('tarefa_id', v_t.id, 'etapa', 'parabens_nascimento'));
  if v_exec is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'freio_ou_automacao_desligada');
  end if;
  -- fora do alcance do motor de automações até o registro (mesma razão da 0095)
  update public.automacao_execucao e set agendada_para = 'infinity' where e.id = v_exec;

  v_pode := privado.pode_enviar_mensagem(v_f.id, 'operacional', 'uazapi');
  if not coalesce((v_pode ->> 'pode')::boolean, false) then
    update public.automacao_execucao e
       set status = 'falhou', agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object('motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'))
     where e.id = v_exec;
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'));
  end if;

  return pg_catalog.jsonb_build_object(
    'enviar', true,
    'execucao_id', v_exec,
    'telefone', v_tel,
    'legenda', privado.parabens_nascimento_texto(v_f.id));
end;
$$;
comment on function api.preparar_parabens_nascimento(uuid) is '[0107, v5 6.3, D-38] Prepara o envio automático dos parabéns pelo nascimento com o card da enfermeira: parametro.parabens_nascimento_automatico ligado, nascimento registrado, titular designada, tarefa dos parabéns ainda aberta, uma tentativa só (reserva em automacao_execucao, etapa parabens_nascimento), textos aprovados (a mensagem e os do card), telefone, lista de teste em homologação, família em estado normal, privado.pode_executar e privado.pode_enviar_mensagem (operacional, uazapi). Devolve telefone e legenda, ou o motivo de não enviar. Coordenação e diretoria com AAL2 e acesso à família.';

-- O freio de novo, no instante de sair (invariante 3).
create function api.parabens_nascimento_liberado(p_execucao_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e    public.automacao_execucao;
  v_pode jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.status <> 'agendada' or v_e.automacao_id <> 'nascimento'
     or v_e.payload ->> 'etapa' is distinct from 'parabens_nascimento'
     or not privado.tem_acesso_familia(v_e.familia_id) then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'execucao_invalida');
  end if;
  if not privado.pode_executar(v_e.familia_id, v_e.automacao_id, v_e.id) then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'familia_em_estado_sensivel');
  end if;
  if exists (select 1 from public.familia f where f.id = v_e.familia_id and f.estado_sensivel <> 'normal') then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'familia_em_estado_sensivel');
  end if;
  if (privado.op_designada(v_e.familia_id, 'titular')).id is null then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'sem_titular');
  end if;
  v_pode := privado.pode_enviar_mensagem(v_e.familia_id, 'operacional', 'uazapi');
  return pg_catalog.jsonb_build_object(
    'pode', coalesce((v_pode ->> 'pode')::boolean, false),
    'motivo', coalesce(v_pode ->> 'motivo', ''));
end;
$$;
comment on function api.parabens_nascimento_liberado(uuid) is '[0107] Reconsulta privado.pode_executar, o estado da família, a titular e privado.pode_enviar_mensagem para a tentativa reservada, no instante em que o adaptador vai enviar. Coordenação e diretoria com AAL2 e acesso à família.';

create function api.registrar_parabens_nascimento(p_execucao_id uuid, p_enviado boolean, p_motivo text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e        public.automacao_execucao;
  v_t        public.tarefa;
  v_p        public.pessoa;
  v_conversa uuid;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.automacao_id <> 'nascimento'
     or v_e.payload ->> 'etapa' is distinct from 'parabens_nascimento'
     or v_e.status not in ('agendada', 'abortada_freio')
     or not privado.tem_acesso_familia(v_e.familia_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'execucao_invalida');
  end if;
  select t.* into v_t from public.tarefa t where t.id = (v_e.payload ->> 'tarefa_id')::uuid for update;

  if not coalesce(p_enviado, false) or v_e.status <> 'agendada' then
    -- não saiu: a tarefa da coordenação segue aberta, com o texto e o card na tela
    update public.automacao_execucao e
       set status = case when e.status = 'agendada' then 'falhou'::public.status_execucao else e.status end,
           agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object(
                       'motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80))
     where e.id = v_e.id;
    perform privado.venda_log('parabens_nascimento_falhou', 'tarefa', v_t.id::text, null,
      pg_catalog.jsonb_build_object('motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80)));
    return pg_catalog.jsonb_build_object('ok', true, 'enviado', false);
  end if;

  update public.tarefa t
     set status = 'concluida', concluida_em = pg_catalog.now()
   where t.id = v_t.id and t.status in ('aberta', 'em_andamento');

  -- a imagem nunca fica no banco: a conversa guarda só a legenda
  v_p := privado.venda_contato(v_e.familia_id);
  select c.id into v_conversa from public.conversa c
   where c.familia_id = v_e.familia_id and c.iniciada_por = 'cliente'
   order by (v_p.telefone_e164 is not null
             and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_p.telefone_e164)) desc,
            coalesce(c.ultima_entrada_em, c.primeira_msg_em, c.criado_em) desc
   limit 1;
  if v_conversa is not null then
    insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo)
    values (v_conversa, 'saida', 'sistema', 'imagem',
            privado.mascarar_documentos(coalesce(privado.parabens_nascimento_texto(v_e.familia_id), '')));
    -- o eco do app é ignorado pelo webhook, então a pausa vem daqui (0095)
    update public.conversa c
       set ultima_saida_em = pg_catalog.now(),
           agente_pausado_ate = greatest(c.agente_pausado_ate, pg_catalog.now() + pg_catalog.make_interval(
             secs => (privado.agente_parametro_numero('agente_pausa_humano_horas') * 3600)::double precision)),
           agente_pausa_motivo = coalesce(c.agente_pausa_motivo, 'envio_do_sistema')
     where c.id = v_conversa;
  end if;

  update public.automacao_execucao e set agendada_para = pg_catalog.clock_timestamp() where e.id = v_e.id;
  perform privado.venda_automacao_concluir(v_e.id);
  perform privado.op_evento(v_e.familia_id, 'nascimento', 'Parabéns pelo nascimento enviados com o card da enfermeira',
    pg_catalog.jsonb_build_object('tarefa_id', v_t.id, 'automatico', true), false);
  perform privado.venda_log('parabens_nascimento_enviado', 'tarefa', v_t.id::text, null,
    pg_catalog.jsonb_build_object('canal', 'uazapi'));
  return pg_catalog.jsonb_build_object('ok', true, 'enviado', true);
end;
$$;
comment on function api.registrar_parabens_nascimento(uuid, boolean, text) is '[0107] Fecha a tentativa de envio automático dos parabéns. Enviado: conclui a tarefa, grava a mensagem do sistema na conversa iniciada pela família (tipo imagem, só a legenda; a imagem nunca fica no banco), pausa a Isadora como em toda mensagem do sistema, registra o evento na linha do tempo e marca a execução como executada. Não enviado: execução falhou com o motivo e a tarefa da coordenação segue aberta. Coordenação e diretoria com AAL2 e acesso à família.';


-- =============================================================================
-- Grants (execute padrão para public é revogado em todo schema)
-- =============================================================================

revoke execute on function privado.parabens_nascimento_texto(uuid)  from public, anon, authenticated, service_role;
revoke execute on function privado.parabens_nascimento_tarefa(uuid) from public, anon, authenticated, service_role;
revoke execute on function privado.ao_aceitar_titular()             from public, anon, authenticated, service_role;

revoke execute on function api.preparar_parabens_nascimento(uuid)                  from public, anon, service_role;
revoke execute on function api.parabens_nascimento_liberado(uuid)                  from public, anon, service_role;
revoke execute on function api.registrar_parabens_nascimento(uuid, boolean, text)  from public, anon, service_role;
grant  execute on function api.preparar_parabens_nascimento(uuid)                  to authenticated;
grant  execute on function api.parabens_nascimento_liberado(uuid)                  to authenticated;
grant  execute on function api.registrar_parabens_nascimento(uuid, boolean, text)  to authenticated;
