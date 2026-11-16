-- 0071b · Revisão 2 da interface (R6, ações 8, 9, 10 e 24; PRD 7.2 [v4.8], D-24)
--
-- Rode depois do 0071a (que cria o valor 'aguardando_consulta_prenatal').
-- Tudo aqui pode ser colado mais de uma vez: on conflict do nothing, create
-- or replace e remendos que pulam o que já está feito.
--
--   1. Transições novas do pipeline 2 (nenhuma linha existente é apagada):
--      a espera do pré-natal e a ordem consulta realizada, bebê nasceu,
--      enfermeira designada.
--   2. privado.op_posicao_p2 e privado.op_avancar_p2: o estágio novo conta
--      como "pago, antes do pré-natal"; o sistema deixa de passar por
--      enfermeira_designada antes do parto e, depois do parto, segue dela
--      direto para a alta, sem voltar para trás.
--   3. privado.avancar_designacao: titular designada depois do nascimento
--      leva o P2 de bebe_nasceu a enfermeira_designada. api.prenatal_concluir
--      leva o P2 até aguardando_nascimento sem depender de titular (antes do
--      nascimento não há titular, D-25).
--   4. Funções que listam os estágios pagos à mão ganham o estágio novo:
--      alerta das 34 semanas, alertas de DPP, resumo da coordenação, radar e
--      o estado da conversa para a Isadora (cliente que já contratou). O
--      radar passa a listar também quem nasceu e já tem enfermeira.
--      Remendo no corpo vivo da função, para não regravar uma versão antiga
--      por cima do que outra migration tiver mudado.
--   5. parametro.pipeline_colunas e api.pipeline_colunas(): as colunas de
--      exibição do quadro de vendas (agrupamento só de tela; o enum, a
--      máquina e privado.transicionar não mudam por causa disso).
--   6. api.pipeline_pendencias(uuid[]): contrato assinado e pagamento
--      confirmado de cada família, lidos de contrato.status e
--      cobranca.status, para as etiquetas do cartão. Só dois booleanos, sem
--      valor nem link. Comercial, financeiro e diretoria, AAL2 (PRD 13:
--      coordenação não lê contrato nem cobrança).


-- =============================================================================
-- 1. Transições
-- =============================================================================
-- automatica e papel_minimo copiados das linhas vizinhas da 0006: a entrada
-- na espera é movimentação da equipe (PRD 7.2 [confirmar: Leonardo]); o
-- nascimento chega de qualquer estágio pago; a volta de intercorrencia é só
-- da coordenação.

insert into privado.transicao_permitida (maquina, de, para, automatica, papel_minimo) values
  -- espera do pré-natal
  ('p2', 'pagamento_confirmado',         'aguardando_consulta_prenatal', false, 'coordenacao'),
  ('p2', 'nota_fiscal_emitida',          'aguardando_consulta_prenatal', false, 'coordenacao'),
  ('p2', 'aguardando_consulta_prenatal', 'consulta_prenatal_agendada',   false, 'coordenacao'),
  ('p2', 'aguardando_consulta_prenatal', 'bebe_nasceu',                  true,  'coordenacao'),
  ('p2', 'aguardando_consulta_prenatal', 'distrato',                     false, 'diretoria'),
  ('p2', 'aguardando_consulta_prenatal', 'intercorrencia',               true,  null),
  ('p2', 'intercorrencia',               'aguardando_consulta_prenatal', false, 'coordenacao'),
  -- ordem nova: consulta realizada, bebê nasceu, enfermeira designada
  ('p2', 'consulta_realizada',           'aguardando_nascimento',        true,  'coordenacao'),
  ('p2', 'bebe_nasceu',                  'enfermeira_designada',         true,  'coordenacao'),
  ('p2', 'enfermeira_designada',         'aguardando_alta',              true,  'coordenacao')
on conflict do nothing;


-- =============================================================================
-- 2. Posição e avanço do P2 pela linha principal
-- =============================================================================

-- Mesmos números da 0021 (quem compara com 1, com 3 ou com a posição de
-- bebe_nasceu continua valendo); só entra o estágio novo, na posição 1.
create or replace function privado.op_posicao_p2(estagio text) returns integer
  language sql
  immutable
  set search_path = ''
  as $$
  select case op_posicao_p2.estagio
    when 'pagamento_confirmado'         then 1
    when 'nota_fiscal_emitida'          then 1
    when 'aguardando_consulta_prenatal' then 1
    when 'consulta_prenatal_agendada'   then 2
    when 'consulta_realizada'           then 3
    when 'enfermeira_designada'         then 4
    when 'aguardando_nascimento'        then 5
    when 'bebe_nasceu'                  then 6
    when 'aguardando_alta'              then 7
    when 'atendimento_liberado'         then 8
  end
$$;
comment on function privado.op_posicao_p2(text) is '[P35/P36, 0071b] Ordem do estágio do P2 depois do pagamento (1 a 8); nota fiscal e espera do pré-natal contam como pagamento_confirmado; nulo fora da linha principal. Para andar o estágio use privado.op_avancar_p2, que sabe que enfermeira_designada vem depois do nascimento. Sem grant.';

-- enfermeira_designada mudou de lugar (PRD 7.2 [v4.8]): no caminho antigo
-- vinha antes do parto, no novo vem depois. Quem desempata é o fato
-- familia.data_nascimento, nunca a DPP.
create or replace function privado.op_avancar_p2(oportunidade_id uuid, alvo text, motivo text default null) returns text
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  -- a linha que o sistema anda sozinho; enfermeira_designada só entra pelo
  -- alvo próprio, depois do nascimento
  c_linha constant text[] := array['pagamento_confirmado', 'consulta_prenatal_agendada', 'consulta_realizada',
                                   'aguardando_nascimento', 'bebe_nasceu', 'aguardando_alta', 'atendimento_liberado'];
  v_atual  text;
  v_nasceu boolean;
  v_pos    integer;
  v_alvo   integer;
begin
  if privado.op_posicao_p2(op_avancar_p2.alvo) is null then
    raise exception 'op_avancar_p2: alvo % não está na linha principal', op_avancar_p2.alvo
      using errcode = '22023';
  end if;

  if op_avancar_p2.alvo = 'enfermeira_designada' then
    select o.estagio_p2::text, f.data_nascimento is not null into v_atual, v_nasceu
    from public.oportunidade o
    join public.familia f on f.id = o.familia_id
    where o.id = op_avancar_p2.oportunidade_id;
    if v_atual = 'bebe_nasceu' and v_nasceu then
      perform privado.transicionar('p2', op_avancar_p2.oportunidade_id, 'enfermeira_designada', op_avancar_p2.motivo);
      v_atual := 'enfermeira_designada';
    end if;
    return v_atual;
  end if;

  v_alvo := case
    when op_avancar_p2.alvo in ('nota_fiscal_emitida', 'aguardando_consulta_prenatal') then 1
    else pg_catalog.array_position(c_linha, op_avancar_p2.alvo)
  end;

  loop
    select o.estagio_p2::text, f.data_nascimento is not null into v_atual, v_nasceu
    from public.oportunidade o
    join public.familia f on f.id = o.familia_id
    where o.id = op_avancar_p2.oportunidade_id;

    v_pos := case
      when v_atual in ('pagamento_confirmado', 'nota_fiscal_emitida', 'aguardando_consulta_prenatal') then 1
      -- antes do parto ainda falta esperar o nascimento; depois dele, falta só a alta
      when v_atual = 'enfermeira_designada' then case when v_nasceu then 5 else 3 end
      else pg_catalog.array_position(c_linha, v_atual)
    end;
    exit when v_pos is null or v_alvo is null or v_pos >= v_alvo;

    perform privado.transicionar('p2', op_avancar_p2.oportunidade_id,
      case when op_avancar_p2.alvo = 'bebe_nasceu' then 'bebe_nasceu' else c_linha[v_pos + 1] end,
      op_avancar_p2.motivo);
  end loop;

  return v_atual;
end;
$$;
comment on function privado.op_avancar_p2(uuid, text, text) is '[P35/P36, 0071b] Anda o P2 até o alvo pela linha principal (PRD 7.2), sempre por privado.transicionar; bebe_nasceu vai direto. De consulta_realizada segue para aguardando_nascimento sem passar por enfermeira_designada. Alvo enfermeira_designada só anda a partir de bebe_nasceu, com nascimento registrado. enfermeira_designada com nascimento registrado conta como depois do parto: segue para a alta e não volta. Já no alvo ou adiante: nada. Sem grant.';


-- =============================================================================
-- 3. Designação depois do nascimento leva o P2 a enfermeira_designada
-- =============================================================================
-- Corpo da 0021 mais o ramo do nascimento. Quem chama continua igual
-- (api.atribuir_designacao, api.responder_designacao, api.registrar_alta e o
-- cron).

create or replace function privado.avancar_designacao(familia_id uuid) returns void
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_f  public.familia;
  v_o  public.oportunidade;
  v_cp public.consulta_prenatal;
begin
  select f.* into v_f from public.familia f where f.id = avancar_designacao.familia_id;
  if not found or (privado.op_designada(v_f.id, 'titular')).id is null then
    return;
  end if;

  v_o := privado.venda_oportunidade(v_f.id);
  if v_o.id is not null and privado.op_posicao_p2(v_o.estagio_p2::text) = 3 and v_f.data_nascimento is null then
    select cp.* into v_cp from public.consulta_prenatal cp
    where cp.familia_id = v_f.id and cp.status = 'realizada';
    if found then
      perform privado.op_avancar_p2(v_o.id, 'aguardando_nascimento', 'Titular aceitou');
    end if;
  elsif v_o.id is not null and v_o.estagio_p2 = 'bebe_nasceu' and v_f.data_nascimento is not null then
    perform privado.op_avancar_p2(v_o.id, 'enfermeira_designada', 'Enfermeira designada depois do nascimento');
  end if;

  if v_f.data_alta is not null then
    perform privado.gerar_visitas(v_f.id);
  end if;
end;
$$;
comment on function privado.avancar_designacao(uuid) is '[P36, 0071b] Depois que a titular é designada: antes do parto, consulta realizada mais titular levam o P2 a aguardando_nascimento; depois do nascimento registrado, o P2 vai de bebe_nasceu a enfermeira_designada (PRD 7.2 [v4.8]); alta já registrada gera as visitas. Sempre por privado.transicionar. Sem grant.';


-- Consulta concluída leva o P2 até aguardando_nascimento, com ou sem titular.
-- Antes da Revisão 2 esse passo esperava a titular aceitar; com a designação
-- só depois do nascimento (D-25) ninguém mais o pedia, e a família ficava em
-- consulta_realizada até o parto. op_avancar_p2 passa por consulta_realizada
-- no caminho, então a linha do tempo continua com os dois passos.
-- Remendo no corpo vivo, como na seção 4: se outra migration recriar
-- api.prenatal_concluir depois desta, rode esta de novo.
do $remendo$
declare
  c_ancora constant text := $a$'consulta_realizada', 'Consulta pré-natal realizada')$a$;
  c_novo   constant text := $a$'aguardando_nascimento', 'Consulta pré-natal realizada')$a$;
  v_def text := pg_catalog.pg_get_functiondef('api.prenatal_concluir(uuid)'::regprocedure);
begin
  if pg_catalog.strpos(v_def, c_novo) > 0 then
    return;
  end if;
  if pg_catalog.strpos(v_def, c_ancora) = 0 then
    raise exception '0071b: api.prenatal_concluir não avança mais o P2 para consulta_realizada; leve o P2 a aguardando_nascimento à mão';
  end if;
  execute pg_catalog.replace(v_def, c_ancora, c_novo);
end
$remendo$;
comment on function api.prenatal_concluir(uuid) is '[P35 itens 2 e 5, 0071b] Conclui a entrevista do DOC 1: coordenação ou diretoria, AAL2. Confere os obrigatórios sem condição da definição, marca realizada, conclui a tarefa agendar_prenatal e leva o P2 a aguardando_nascimento, passando por consulta_prenatal_agendada (se nunca foi marcada) e por consulta_realizada, com ou sem titular (PRD 7.2 [v4.8]). Família que já teve o parto não anda no P2.';


-- =============================================================================
-- 4. Estágio novo nas listas de "já pagou"
-- =============================================================================
-- Estas funções escrevem a lista de estágios à mão. Sem o estágio novo, a
-- família que espera as 34 semanas ficaria sem o alerta das 34 semanas, fora
-- do radar e do resumo da coordenação, e a Isadora deixaria de tratá-la como
-- cliente. O remendo troca só o trecho da lista no corpo que está no banco
-- agora e recusa se a âncora tiver sumido (aí alguém precisa olhar à mão).

do $remendo$
declare
  c_ancora constant text := $a$'nota_fiscal_emitida',$a$;
  c_novo   constant text := $a$'nota_fiscal_emitida', 'aguardando_consulta_prenatal',$a$;
  v_alvo text;
  v_def  text;
begin
  foreach v_alvo in array array[
    'privado.recalculo_alerta_34s()',
    'privado.recalculo_alertas_dpp()',
    'privado.resumo_coordenacao()',
    'api.radar_nascimentos(uuid)',
    'privado.agente_estado_conversa(uuid)'
  ] loop
    v_def := pg_catalog.pg_get_functiondef(v_alvo::regprocedure);
    continue when pg_catalog.strpos(v_def, 'aguardando_consulta_prenatal') > 0;
    if pg_catalog.strpos(v_def, c_ancora) = 0 then
      raise exception '0071b: % não tem mais a lista de estágios pagos; inclua aguardando_consulta_prenatal à mão', v_alvo;
    end if;
    execute pg_catalog.replace(v_def, c_ancora, c_novo);
  end loop;
end
$remendo$;

-- Radar, lista de quem já nasceu: com a ordem nova, a família fica em
-- enfermeira_designada entre o nascimento e a alta. A consulta já exige
-- data_nascimento, então o caminho antigo (designada antes do parto) não entra.
do $remendo$
declare
  c_ancora constant text := $a$('bebe_nasceu', 'aguardando_alta')$a$;
  c_novo   constant text := $a$('bebe_nasceu', 'enfermeira_designada', 'aguardando_alta')$a$;
  v_def text := pg_catalog.pg_get_functiondef('api.radar_nascimentos(uuid)'::regprocedure);
begin
  if pg_catalog.strpos(v_def, c_novo) > 0 then
    return;
  end if;
  if pg_catalog.strpos(v_def, c_ancora) = 0 then
    raise exception '0071b: api.radar_nascimentos não tem mais a lista de quem já nasceu; inclua enfermeira_designada à mão';
  end if;
  execute pg_catalog.replace(v_def, c_ancora, c_novo);
end
$remendo$;


-- =============================================================================
-- 5. Colunas de exibição do quadro de vendas
-- =============================================================================
-- Cada item: estágios que a coluna agrupa (o primeiro identifica a coluna),
-- rótulo (sem rótulo, a tela usa o nome do primeiro estágio) e se aparece.
-- O padrão é a tabela do PRD 7.2. A tela conserta o que vier torto: estágio
-- desconhecido sai, repetido fica na primeira coluna e o que faltar volta
-- para o lugar padrão. Coluna escondida só some enquanto estiver vazia.

insert into public.parametro (chave, valor, descricao) values
  ('pipeline_colunas',
   '[
      {"estagios": ["proposta_enviada"], "rotulo": "Proposta enviada", "visivel": true},
      {"estagios": ["em_negociacao"], "rotulo": "Negociação", "visivel": true},
      {"estagios": ["ganho"], "rotulo": "Pedido de venda", "visivel": true},
      {"estagios": ["contrato_gerado", "aguardando_assinatura", "assinado", "cobranca_gerada"], "rotulo": "Aguardando assinatura e pagamento", "visivel": true},
      {"estagios": ["pagamento_confirmado"], "rotulo": "Venda realizada", "visivel": true},
      {"estagios": ["nota_fiscal_emitida"], "rotulo": "Nota fiscal emitida", "visivel": true},
      {"estagios": ["aguardando_consulta_prenatal"], "rotulo": "Aguardando consulta pré-natal", "visivel": true},
      {"estagios": ["consulta_prenatal_agendada"], "rotulo": "Consulta pré-natal agendada", "visivel": true},
      {"estagios": ["consulta_realizada", "aguardando_nascimento"], "rotulo": "Consulta realizada", "visivel": true},
      {"estagios": ["bebe_nasceu"], "rotulo": "Bebê nasceu", "visivel": true},
      {"estagios": ["enfermeira_designada", "aguardando_alta"], "rotulo": "Enfermeira designada", "visivel": true},
      {"estagios": ["atendimento_liberado"], "rotulo": "Atendimento liberado", "visivel": true},
      {"estagios": ["intercorrencia"], "rotulo": "Intercorrência", "visivel": true},
      {"estagios": ["perdido"], "visivel": true},
      {"estagios": ["cancelado"], "rotulo": "Cancelado", "visivel": true},
      {"estagios": ["distrato"], "rotulo": "Distrato", "visivel": true}
    ]'::jsonb,
   'Colunas do quadro Venda e pré-atendimento, na ordem em que aparecem: estágios que cada uma agrupa, rótulo e se aparece (PRD 7.2). A diretoria muda a ordem e esconde coluna em Configurações, Colunas de vendas. Só muda a exibição: criar etapa continua pedindo migration.')
on conflict (chave) do nothing;

-- parametro só é lido pela diretoria (RLS); o quadro é de quem lê oportunidade.
create or replace function api.pipeline_colunas() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'financeiro', 'diretoria']::public.papel_usuario[], false);
  return (select p.valor from public.parametro p where p.chave = 'pipeline_colunas');
end;
$$;
comment on function api.pipeline_colunas() is '[0071b] Valor de parametro.pipeline_colunas (colunas de exibição do quadro de vendas, PRD 7.2) para quem lê oportunidade: comercial, coordenação, financeiro e diretoria. Nulo se o parâmetro não existe; a tela então usa a ordem padrão.';
revoke execute on function api.pipeline_colunas() from public, anon, service_role;
grant execute on function api.pipeline_colunas() to authenticated;


-- =============================================================================
-- 6. Etiquetas do cartão: contrato assinado e pagamento confirmado
-- =============================================================================
-- Lidas dos fatos (contrato.status e cobranca.status), nunca do estágio: a
-- cobrança pode ser paga antes da assinatura (0051). Vale o contrato mais
-- recente da família que não foi cancelado. Família sem contrato não volta.

create or replace function api.pipeline_pendencias(familias uuid[])
  returns table (
    familia_id           uuid,
    contrato_assinado    boolean,
    pagamento_confirmado boolean
  )
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'diretoria']::public.papel_usuario[], true);

  return query
    select k.familia_id,
           k.status = 'assinado',
           exists (select 1 from public.cobranca c where c.contrato_id = k.id and c.status = 'paga')
    from (
      select distinct on (k0.familia_id) k0.id, k0.familia_id, k0.status
      from public.contrato k0
      where k0.familia_id = any (pipeline_pendencias.familias)
        and k0.status <> 'cancelado'
      order by k0.familia_id, k0.criado_em desc, k0.id desc
    ) k;
end;
$$;
comment on function api.pipeline_pendencias(uuid[]) is '[0071b] Para as etiquetas do cartão na coluna "Aguardando assinatura e pagamento" (PRD 7.2): por família, se o contrato vigente está assinado e se há cobrança paga. Só os dois booleanos, sem valor, link nem documento. Comercial, financeiro e diretoria, AAL2 (PRD 13: contrato e cobrança; coordenação não lê).';
revoke execute on function api.pipeline_pendencias(uuid[]) from public, anon, service_role;
grant execute on function api.pipeline_pendencias(uuid[]) to authenticated;
