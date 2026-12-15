# R11: coluna "Equipe e parceiros" no quadro de vendas (D-40)

Branch `r11-coluna-equipe`, a partir de `r9-webhook-site` (6ac7211, o que está em homologação).

Pedido da Kraamzorg: "Tb sugiro haver uma coluna EQUIPE para que todas as enfermeiras e/ou prestadores de serviços e fornecedores fiquem nessa coluna ao lado de entrada do lead".

## O que foi feito

- PRD: decisão D-40, o enum do 6.4, a nota no 7.1 e a linha `nao_lead` do 11.7, num commit separado.
- Como o quadro funcionava: o quadro 1 lista oportunidades (uma por família). Conversa sem família nunca apareceu nele. Enfermeira, prestador ou fornecedor só "virava lead" quando a Isadora (ou alguém da equipe) criava a família e a oportunidade para aquela conversa. O banco já tinha a peça certa para separar isso: `conversa.classificacao`, com `candidata`, `fornecedor`, `consultorio`, `parceiro_medico` e `outro`, que a leitura de etapa, os follow-ups, a agenda, as métricas da Isadora e o modo `nao_lead` já respeitam.
- Modelo: nenhum campo novo. `classificacao_contato` ganha `enfermeira` e `prestador` (0113). A coluna mostra as conversas classificadas como enfermeira, prestador de serviço, fornecedor, médico ou parceiro, candidata e consultório.
- Reconhecimento automático (0114): conversa não classificada, sem família, com o telefone de uma profissional ativa vira `enfermeira` sozinha. Vale para conversa nova, para telefone descoberto depois, para profissional cadastrada ou ativada depois, e para as conversas que já existem (passada única na migration).
- Marcação manual, por comercial, coordenação ou diretoria: "É da equipe ou parceiro" no painel do cartão do quadro 1 e no menu da conversa; "Voltar para leads" no cartão da coluna e no bloco de condução da conversa. Funções `api.marcar_equipe`, `api.voltar_para_leads` e `api.pipeline_equipe`, que conferem o papel e chamam `privado.classificar_contato`. Marcar não envia mensagem e não muda etapa.
- Quadro: coluna "Equipe e parceiros" logo depois da primeira coluna do quadro 1, no celular e no computador, com a categoria no cartão. Não é estágio: não recebe cartão arrastado e não entra em `pipeline_colunas_p1`. A família ligada a uma conversa marcada some do Kanban, da Lista, da Tabela e dos gráficos do quadro 1. Na Lista e na Tabela, onde a coluna não existe, uma nota de uma linha diz quantos contatos estão em Equipe e parceiros. O quadro 2 não consulta a coluna.
- Isadora (D-40): contato marcado fica no modo `nao_lead`. O filtro de saúde roda antes, depois ela para, sem responder, sem ficha e sem criar família. `src/modules/isadora/pipeline.ts` e o n8n não mudaram: a única linha que mudou foi a lista de não lead em `privado.agente_estado_conversa`. Sem ela, `enfermeira` e `prestador` cairiam no modo `vendas`.
- Marketing e tela inicial (0117, revisão): a view `familia_elegivel_marketing` deixa de fora a família ligada a uma conversa das seis categorias, o que muda sozinho `api.marketing_leads_por_origem`, `api.marketing_funil` e `api.marketing_exportar`. `api.marketing_relatorio`, que lê `familia` direto, leva o mesmo filtro só na contagem de leads (a receita paga não muda). A contagem de leads abertos e quentes da tela inicial também tira a família marcada.
- Leitura de etapa (D-39), follow-ups, nutrição, agenda e métricas da Isadora: já filtravam por `classificacao`, então o contato marcado sai de todos sem outra mudança.

## Decisões

- Reusar `conversa.classificacao` em vez de um campo paralelo: tudo o que já decide "é lead ou não" lê essa coluna. Um segundo campo deixaria algum leitor para trás.
- Marcar não move a oportunidade. `nao_qualificado` e `perdido` alimentam a retenção (`privado.retencao_diaria`), que apaga a conversa meses depois, e a volta perderia a etapa. A oportunidade fica onde estava, fora da vista, e volta inteira em "Voltar para leads".
- Número de profissional ativa não volta para leads pela tela: a Isadora fica em silêncio para ele de qualquer jeito (11.7). Sai da coluna corrigindo o cadastro em Equipe.
- Telefone de médico (`medico.telefone_e164`) não é reconhecido sozinho. É a família que digita esse cadastro, e hoje o médico que escreve gera uma transferência para a equipe; classificar pelo telefone calaria esse aviso.
- Conversa de quem já contratou não pode ser marcada.
- Número de profissional ativa ou de alguém da equipe continua no silêncio de sempre, que para antes do filtro de saúde. Isso já era assim e não foi mexido.

## Pendências

- Aplicar as migrations 0113, 0114 e 0117 na homologação, nessa ordem, depois da revisão. **Nenhuma das três foi aplicada em banco remoto.** Só rodaram no Postgres local de teste.
- Confirmar com a Kraamzorg a posição da coluna. Ficou depois da primeira coluna do quadro 1. O código não tem coluna chamada "Entrada do lead"; se esse nome é o da primeira coluna na homologação, está certo.
- A ficha e a lista de famílias seguem lendo `familias.listarPipeline` sem filtro, de propósito: elas usam o cartão para mostrar a etapa da própria família, que continua cadastrada na etapa em que estava (D-40, item 4).
- O financeiro não lê conversa: para ele a coluna não aparece e a família marcada continua no quadro dele.
- Cartão de lead cadastrado à mão, sem conversa no WhatsApp, não tem o que marcar: a tela explica.
- Aviso de parada ao grupo (`agente_aviso_paradas`, fase de testes): cada mensagem de contato marcado gera "conversa marcada como não lead", no máximo uma vez por hora por conversa. Se incomodar, é desligar o aviso ou tirar esse motivo.
- A lista "Não lead" da tela de Conversas continua com o rótulo antigo, à espera do Leonardo (`rotulos-a-confirmar`).
- `src/lib/db/types.ts` foi editado à mão (os dois valores do enum e as três funções). Regenerar com `supabase gen types` depois de aplicar as migrations.
- No bloco de condução da conversa, o contato marcado como fornecedor ainda mostra a frase antiga ("manda uma resposta de encaminhamento"), porque `fornecedor` também é uma classificação que a Isadora dá sozinha e a tela não sabe quem marcou. Marcado pela equipe, nenhuma mensagem sai.
- Busca sem resultado no quadro 1 mostra as colunas vazias e a coluna da equipe quando há alguém nela, em vez do aviso de "nenhuma família".
- O filtro vale só no quadro 1. No quadro 2 a família marcada continua aparecendo (quem tem oportunidade na venda e é marcado como equipe é caso raro; se aparecer, é decisão da Kraamzorg, C-58).
- Capítulo 22 do PRD: C-58 registra as decisões que ficam com a Kraamzorg (médico só por marcação manual, volta de quem já contratou, tamanho da coluna e follow-ups).
- `api.pipeline_equipe` devolve todas as conversas das seis categorias, sem limite. De propósito: `semFamiliasDaEquipe` usa essa mesma lista para tirar a família do quadro, e uma lista cortada devolveria famílias marcadas às colunas de lead. Se a coluna crescer (candidatas e fornecedores acumulam), o limite precisa vir junto de um filtro de famílias feito no SQL.
- Só o `followup_d1` agendado é cancelado ao marcar. Os outros follow-ups (`followup_d3_d14`, `followup_d1_pos_pdf`) param na checagem de classificação na hora de executar (`nao_e_lead`, 0014, 0028 e 0094). Ao voltar para leads, nenhum follow-up cancelado é restaurado.
- `src/lib/db/types.ts` continua com os trechos de D-40 editados à mão; a quebra de linha de `tipo_consulta_equipe` que o prettier tinha mudado voltou ao que era.

## Como testar

```bash
pnpm vitest run src/modules/crm/pipeline src/modules/isadora/pipeline.test.ts src/modules/agente src/modules/inicio --maxWorkers=2
pnpm typecheck && pnpm lint

# banco local (sem Docker), com PGDATA e porta próprios
export LC_ALL=en_US.UTF-8 PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-r11a PGPORT=54361
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
# pg_prove vem do TAP::Parser::SourceHandler::pgTAP (CPAN); o 000_harness.sql vai sempre primeiro
pg_prove --host 127.0.0.1 --port 54361 --dbname kraamzorg --username postgres supabase/tests/000_harness.sql supabase/tests/114_equipe_parceiros.sql supabase/tests/115_equipe_fora_do_marketing.sql
supabase/sem-docker/scripts/parar.sh
```

Resultado da sessão e da revisão: vitest 34 arquivos, 434 testes, todos passaram. pgTAP na pasta inteira, banco recriado do zero e cada arquivo rodado com `psql -f` (sem `pg_prove` nesta máquina): 88 arquivos, 7050 testes ok, 0 falhas (o `114_equipe_parceiros.sql` tem 39 e o `115_equipe_fora_do_marketing.sql`, 13). `pnpm typecheck` sem erro; `pnpm lint` com 0 erros e os 4 avisos que já existiam.

Conferido no navegador, em modo demonstração (dados fictícios), a 390 px e a 1280 px: a coluna depois de "Novo"; marcar pela conversa (menu, categoria, confirmar) leva o cartão para a coluna com "Prestador de serviço" e tira a família das colunas de lead; "Voltar para leads" devolve à mesma etapa; cartão sem conversa mostra a explicação. Contra o banco de verdade a tela não foi exercitada: só o pgTAP.

Roteiro manual, depois de aplicar as migrations na homologação:

1. Vendas, quadro 1: a coluna "Equipe e parceiros" aparece depois da primeira coluna, no computador e no celular.
2. Abrir um cartão de lead que é fornecedor, tocar em "É da equipe ou parceiro", escolher a categoria e confirmar. O cartão sai das colunas de lead e aparece na coluna nova com a categoria.
3. Na coluna, "Voltar para leads": o cartão volta para a etapa em que estava.
4. Mandar mensagem do WhatsApp de uma enfermeira cadastrada em Equipe: a conversa aparece na coluna como "Enfermeira", com "Reconhecida pelo telefone do cadastro".
5. Com um número de teste marcado como prestador, mandar "oi": a Isadora não responde. Mandar uma frase com termo de alerta de saúde: o alerta chega à equipe.

## SQL da 0113 (não aplicada)

```sql
-- =============================================================================
-- 0113_equipe_parceiros_enum.sql · PRD D-40 (coluna "Equipe e parceiros")
--
-- Só os dois valores novos de classificacao_contato. Ficam sozinhos nesta
-- migration porque o Postgres não deixa usar um valor de enum na mesma
-- transação em que ele foi criado; tudo o que usa os valores está na 0114.
-- =============================================================================

alter type public.classificacao_contato add value if not exists 'enfermeira';
alter type public.classificacao_contato add value if not exists 'prestador';
```

## SQL da 0114 (não aplicada)

A seção 1 recria `privado.agente_estado_conversa` a partir da definição viva do banco local (a da 0053), com uma linha diferente:

```sql
  -- [0114, D-40] enfermeira e prestador também não são lead
  v_nao_lead := v_c.classificacao in ('candidata', 'fornecedor', 'consultorio', 'parceiro_medico', 'outro',
                                      'enfermeira', 'prestador');
```

O resto do arquivo, inteiro:

```sql
-- --- 2. reconhecimento automático pelo telefone da profissional -------------------
create function privado.telefone_de_profissional(telefone text) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select exists (
    select 1 from public.profissional pr
    where pr.ativa
      and privado.telefone_normalizado(pr.telefone_e164) = privado.telefone_normalizado(telefone_de_profissional.telefone));
$$;
comment on function privado.telefone_de_profissional(text) is '[0114, D-40] Verdadeiro quando o telefone, normalizado, é o de uma profissional ativa. Sem grant.';
revoke execute on function privado.telefone_de_profissional(text) from public, anon, authenticated, service_role;

create function privado.conversa_reconhecer_equipe() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  -- só a conversa que ninguém classificou e que não é de família nenhuma
  if new.classificacao = 'nao_classificado' and new.familia_id is null
     and privado.telefone_de_profissional(new.telefone_e164) then
    new.classificacao := 'enfermeira';
  end if;
  return new;
end;
$$;
comment on function privado.conversa_reconhecer_equipe() is '[0114, D-40] Gatilho da conversa: não classificada, sem família e com telefone de profissional ativa nasce (ou passa a ser) enfermeira. Sem grant.';
revoke execute on function privado.conversa_reconhecer_equipe() from public, anon, authenticated, service_role;

create trigger reconhecer_equipe before insert or update of telefone_e164 on public.conversa
  for each row execute function privado.conversa_reconhecer_equipe();

create function privado.profissional_reconhecer_conversas() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.ativa and new.telefone_e164 is not null then
    update public.conversa c
       set classificacao = 'enfermeira'
     where c.classificacao = 'nao_classificado'
       and c.familia_id is null
       and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(new.telefone_e164);
  end if;
  return null;
end;
$$;
comment on function privado.profissional_reconhecer_conversas() is '[0114, D-40] Gatilho da profissional: ao cadastrar, ativar ou trocar o telefone, as conversas não classificadas e sem família desse número viram enfermeira. Sem grant.';
revoke execute on function privado.profissional_reconhecer_conversas() from public, anon, authenticated, service_role;

create trigger reconhecer_conversas after insert or update of telefone_e164, ativa on public.profissional
  for each row execute function privado.profissional_reconhecer_conversas();

-- passada única nas conversas que já existem
update public.conversa c
   set classificacao = 'enfermeira'
 where c.classificacao = 'nao_classificado'
   and c.familia_id is null
   and privado.telefone_de_profissional(c.telefone_e164);

-- --- 3. troca de classificação pelas funções novas --------------------------------
create function privado.classificar_contato(conversa_id uuid, classificacao public.classificacao_contato)
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c public.conversa;
begin
  select c.* into v_c from public.conversa c where c.id = classificar_contato.conversa_id for update;
  if not found then
    raise exception 'equipe:conversa_nao_encontrada' using errcode = 'P0002';
  end if;
  if v_c.classificacao = classificar_contato.classificacao then
    return false;
  end if;
  -- quem já contratou nunca sai do atendimento por um toque no quadro
  if (privado.agente_estado_conversa(v_c.id) ->> 'contratou')::boolean then
    raise exception 'equipe:conversa_de_cliente' using errcode = 'P0001';
  end if;

  update public.conversa c set classificacao = classificar_contato.classificacao where c.id = v_c.id;

  -- como em agente.marcar_nao_lead: quem não é lead não recebe o follow-up já agendado
  if classificar_contato.classificacao not in ('nao_classificado', 'lead') then
    update public.automacao_execucao e
       set status = 'cancelada', motivo_aborto = 'nao_lead'
     where e.automacao_id = 'followup_d1' and e.status = 'agendada'
       and e.payload ->> 'conversa_id' = v_c.id::text;
  end if;

  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (auth.uid(), 'contato_classificado', 'conversa', v_c.id::text,
          pg_catalog.jsonb_build_object('classificacao', v_c.classificacao),
          pg_catalog.jsonb_build_object('classificacao', classificar_contato.classificacao),
          privado.origem_atual(), privado.ip_requisicao());
  return true;
end;
$$;
comment on function privado.classificar_contato(uuid, public.classificacao_contato) is '[0114, D-40] Troca a classificação de uma conversa, com log contato_classificado. Recusa conversa de quem já contratou (equipe:conversa_de_cliente). Saindo de lead, cancela o followup_d1 agendado. Não envia mensagem e não muda etapa de oportunidade. Devolve se mudou. Sem grant.';
revoke execute on function privado.classificar_contato(uuid, public.classificacao_contato) from public, anon, authenticated, service_role;

-- --- 4. funções da tela -------------------------------------------------------------
create function api.marcar_equipe(categoria text, conversa_id uuid default null, familia_id uuid default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_n  integer := 0;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if marcar_equipe.categoria is null
     or marcar_equipe.categoria not in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico') then
    raise exception 'equipe:categoria_invalida' using errcode = '22023';
  end if;
  if (marcar_equipe.conversa_id is null) = (marcar_equipe.familia_id is null) then
    raise exception 'equipe:informe_conversa_ou_familia' using errcode = '22023';
  end if;

  for v_id in
    select c.id from public.conversa c
    where c.id = marcar_equipe.conversa_id
       or (marcar_equipe.familia_id is not null and c.familia_id = marcar_equipe.familia_id)
    order by c.id
  loop
    perform privado.classificar_contato(v_id, marcar_equipe.categoria::public.classificacao_contato);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    raise exception 'equipe:sem_conversa' using errcode = 'P0002';
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'conversas', v_n);
end;
$$;
comment on function api.marcar_equipe(text, uuid, uuid) is '[0114, D-40] "É da equipe ou parceiro": classifica a conversa (ou as conversas da família do cartão) como enfermeira, prestador, fornecedor ou parceiro_medico. Comercial, coordenação ou diretoria, AAL pela regra do perfil. Recusa conversa de quem já contratou e família sem conversa. Não envia mensagem e não muda etapa.';
revoke execute on function api.marcar_equipe(text, uuid, uuid) from public, anon, service_role;
grant execute on function api.marcar_equipe(text, uuid, uuid) to authenticated;

create function api.voltar_para_leads(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_c       public.conversa;
  v_destino public.classificacao_contato;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select c.* into v_c from public.conversa c where c.id = voltar_para_leads.conversa_id;
  if not found then
    raise exception 'equipe:conversa_nao_encontrada' using errcode = 'P0002';
  end if;
  if v_c.classificacao not in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio') then
    return pg_catalog.jsonb_build_object('ok', true, 'alterado', false, 'classificacao', v_c.classificacao);
  end if;
  -- número de profissional ativa: a Isadora fica em silêncio de qualquer jeito (11.7)
  if privado.telefone_de_profissional(v_c.telefone_e164) then
    raise exception 'equipe:numero_de_profissional' using errcode = 'P0001';
  end if;

  -- lead quando há oportunidade aberta (como em privado.agente_garantir_familia); senão, sem classificação
  v_destino := case when v_c.familia_id is not null
                         and (privado.agente_oportunidade_aberta(v_c.familia_id)).id is not null
                    then 'lead' else 'nao_classificado' end;
  perform privado.classificar_contato(v_c.id, v_destino);
  return pg_catalog.jsonb_build_object('ok', true, 'alterado', true, 'classificacao', v_destino);
end;
$$;
comment on function api.voltar_para_leads(uuid) is '[0114, D-40] "Voltar para leads": a conversa marcada como equipe ou parceiro volta a lead (família com oportunidade aberta) ou a não classificada. Comercial, coordenação ou diretoria. Recusa número de profissional ativa (equipe:numero_de_profissional): esse sai da coluna corrigindo o cadastro da profissional.';
revoke execute on function api.voltar_para_leads(uuid) from public, anon, service_role;
grant execute on function api.voltar_para_leads(uuid) to authenticated;

create function api.pipeline_equipe()
  returns table (conversa_id uuid, nome text, categoria text, familia_id uuid, ultima_atividade_em timestamptz, automatico boolean)
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return query
    select c.id,
           coalesce(pr.nome, nullif(pg_catalog.btrim(c.nome_contato_salvo), ''),
                    nullif(pg_catalog.btrim(c.nome_whatsapp), ''), c.telefone_e164),
           c.classificacao::text,
           c.familia_id,
           coalesce(greatest(c.ultima_entrada_em, c.ultima_saida_em), c.criado_em),
           pr.nome is not null
    from public.conversa c
    left join lateral (
      select p.nome from public.profissional p
      where p.ativa
        and privado.telefone_normalizado(p.telefone_e164) = privado.telefone_normalizado(c.telefone_e164)
      order by p.criado_em
      limit 1) pr on true
    where c.classificacao in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio')
    order by 5 desc;
end;
$$;
comment on function api.pipeline_equipe() is '[0114, D-40] Cartões da coluna "Equipe e parceiros" do quadro 1: conversas classificadas como enfermeira, prestador, fornecedor, parceiro_medico, candidata ou consultorio, com o nome (o do cadastro da profissional quando o telefone é dela), a categoria, a família ligada e a última atividade. automatico diz se o número é de profissional ativa. Comercial, coordenação ou diretoria.';
revoke execute on function api.pipeline_equipe() from public, anon, service_role;
grant execute on function api.pipeline_equipe() to authenticated;
```

## SQL da 0117 (não aplicada)

Escrita na revisão, para que o contato marcado também saia das contas de marketing (D-40, item 4). A função `api.marketing_relatorio` é a definição viva do banco com um único trecho a mais.

```sql
-- =============================================================================
-- 0117_equipe_fora_do_marketing.sql · PRD D-40 (item 4)
--
-- Depende da 0114. O contato marcado como equipe ou parceiro deixa de contar
-- como lead nos relatórios de marketing:
--
--   1. View familia_elegivel_marketing: a família ligada a uma conversa
--      classificada como enfermeira, prestador, fornecedor, parceiro_medico,
--      candidata ou consultorio sai da view. É o único ponto de leitura de
--      api.marketing_leads_por_origem, api.marketing_funil e
--      api.marketing_exportar (PRD 6.9), então os três mudam juntos. As
--      mesmas colunas, na mesma ordem, e continua security_invoker.
--   2. api.marketing_relatorio lê a tabela familia (financeiro, comercial e
--      diretoria veem mais que o marketing) e por isso leva o mesmo filtro,
--      só na contagem de leads. A receita paga não muda. É a definição viva
--      do banco, com um único trecho a mais.
--
-- A família continua cadastrada, na etapa em que estava; sai da conta, não do
-- sistema. Voltar para leads (api.voltar_para_leads) a devolve às contas.
-- =============================================================================

-- --- 1. a view ---------------------------------------------------------------------
create or replace view public.familia_elegivel_marketing with (security_invoker = true) as
  select f.id, f.nome_exibicao, f.cidade_id, f.regiao_id, f.dpp, f.gemelar, f.primeira_gestacao, f.origem, f.codigo_origem, f.utm,
         f.indicacao_medico_id, f.indicacao_familia_id, f.criado_em
  from public.familia f
  where f.estado_sensivel = 'normal' and f.nao_contatar = false and f.mesclada_em_id is null
    and not exists (
      select 1 from public.conversa c
      where c.familia_id = f.id
        and c.classificacao in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio'));
comment on view public.familia_elegivel_marketing is '[v4.2] Toda exportação de marketing lê desta view, nunca da tabela familia (PRD 6.9, 13). Colunas explícitas: historico_sensivel, estado_sensivel_motivo, nao_contatar_motivo, endereco_atendimento e bairro ficam de fora de propósito. [0117, D-40] Família de contato marcado como equipe ou parceiro fica de fora.';

-- --- 2. relatório de marketing -------------------------------------------------------
CREATE OR REPLACE FUNCTION api.marketing_relatorio(desde date DEFAULT NULL::date, ate date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_ve     boolean := privado.tem_papel('diretoria') or privado.tem_papel('financeiro');
  v_todas  boolean := privado.tem_papel('diretoria') or privado.tem_papel('financeiro') or privado.tem_papel('comercial');
  v_mes_a  date := pg_catalog.date_trunc('month', marketing_relatorio.desde)::date;
  v_mes_b  date := pg_catalog.date_trunc('month', marketing_relatorio.ate)::date;
  v_res    jsonb;
begin
  perform privado.autorizar(array['marketing', 'diretoria', 'financeiro']::public.papel_usuario[], false);
  if not v_ve and privado.tem_papel('marketing') then
    v_ve := coalesce((privado.venda_parametro('marketing') ->> 've_receita')::boolean, false);
  end if;

  with lead as (
    select f.id, f.origem, f.codigo_origem as codigo,
           coalesce(o.qualificado, false) as qualificado, coalesce(o.ganho, false) as ganho
    from public.familia f
    left join lateral (
      select pg_catalog.bool_or(op.estagio_p2 is not null
                                or op.estagio_p1 in ('qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada')) as qualificado,
             pg_catalog.bool_or(op.estagio_p2 is not null
                                and op.estagio_p2 not in ('proposta_enviada', 'em_negociacao', 'perdido', 'cancelado', 'distrato')) as ganho
      from public.oportunidade op where op.familia_id = f.id
    ) o on true
    where f.mesclada_em_id is null
      -- [0117, D-40] contato marcado como equipe ou parceiro não é lead
      and not exists (select 1 from public.conversa c
                      where c.familia_id = f.id
                        and c.classificacao in ('enfermeira', 'prestador', 'fornecedor', 'parceiro_medico', 'candidata', 'consultorio'))
      and (v_todas or (f.estado_sensivel = 'normal' and not f.nao_contatar))
      and (marketing_relatorio.desde is null or (f.criado_em at time zone 'America/Sao_Paulo')::date >= marketing_relatorio.desde)
      and (marketing_relatorio.ate is null or (f.criado_em at time zone 'America/Sao_Paulo')::date <= marketing_relatorio.ate)
  ),
  pago as (
    select f.origem, f.codigo_origem as codigo, k.id as contrato_id, c.valor_pago_centavos as valor
    from public.cobranca c
    join public.contrato k on k.id = c.contrato_id
    join public.familia f on f.id = k.familia_id
    where c.status = 'paga' and c.valor_pago_centavos is not null and c.pago_em is not null
      and f.mesclada_em_id is null
      and (v_todas or (f.estado_sensivel = 'normal' and not f.nao_contatar))
      and (marketing_relatorio.desde is null or (c.pago_em at time zone 'America/Sao_Paulo')::date >= marketing_relatorio.desde)
      and (marketing_relatorio.ate is null or (c.pago_em at time zone 'America/Sao_Paulo')::date <= marketing_relatorio.ate)
  ),
  custo as (
    select k.id as canal_id, k.origem, k.codigo, pg_catalog.sum(cc.valor_centavos)::bigint as valor
    from privado.custo_canal cc
    join privado.canal_captacao k on k.id = cc.canal_id
    where (v_mes_a is null or cc.mes >= v_mes_a) and (v_mes_b is null or cc.mes <= v_mes_b)
    group by k.id, k.origem, k.codigo
  ),
  origens as (
    select l.origem from lead l union select p.origem from pago p union select c.origem from custo c
  ),
  por_origem as (
    select coalesce(pg_catalog.jsonb_agg(x.j order by x.ordem), '[]'::jsonb) as j
    from (
      select o.origem::text as ordem,
             pg_catalog.jsonb_build_object(
               'origem', o.origem::text,
               'leads', (select pg_catalog.count(*) from lead l where l.origem = o.origem),
               'qualificados', (select pg_catalog.count(*) from lead l where l.origem = o.origem and l.qualificado),
               'ganhos', (select pg_catalog.count(*) from lead l where l.origem = o.origem and l.ganho),
               'contratos_pagos', case when v_ve then (select pg_catalog.count(distinct p.contrato_id) from pago p where p.origem = o.origem) end,
               'receita_centavos', case when v_ve then (select coalesce(pg_catalog.sum(p.valor), 0) from pago p where p.origem = o.origem) end,
               'custo_centavos', case when v_ve then (select coalesce(pg_catalog.sum(c.valor), 0) from custo c where c.origem = o.origem) end
             ) as j
      from origens o
    ) x
  ),
  por_canal as (
    select coalesce(pg_catalog.jsonb_agg(x.j order by x.ordem), '[]'::jsonb) as j
    from (
      select k.nome || k.codigo as ordem,
             pg_catalog.jsonb_build_object(
               'canal_id', k.id, 'codigo', k.codigo, 'nome', k.nome, 'origem', k.origem::text, 'ativo', k.ativo,
               'leads', (select pg_catalog.count(*) from lead l where l.codigo = k.codigo),
               'qualificados', (select pg_catalog.count(*) from lead l where l.codigo = k.codigo and l.qualificado),
               'ganhos', (select pg_catalog.count(*) from lead l where l.codigo = k.codigo and l.ganho),
               'contratos_pagos', case when v_ve then (select pg_catalog.count(distinct p.contrato_id) from pago p where p.codigo = k.codigo) end,
               'receita_centavos', case when v_ve then (select coalesce(pg_catalog.sum(p.valor), 0) from pago p where p.codigo = k.codigo) end,
               'custo_centavos', case when v_ve then (select coalesce(pg_catalog.sum(c.valor), 0) from custo c where c.canal_id = k.id) end
             ) as j
      from privado.canal_captacao k
    ) x
  ),
  total as (
    select pg_catalog.jsonb_build_object(
      'leads', (select pg_catalog.count(*) from lead),
      'qualificados', (select pg_catalog.count(*) from lead l where l.qualificado),
      'ganhos', (select pg_catalog.count(*) from lead l where l.ganho),
      'contratos_pagos', case when v_ve then (select pg_catalog.count(distinct p.contrato_id) from pago p) end,
      'receita_centavos', case when v_ve then (select coalesce(pg_catalog.sum(p.valor), 0) from pago p) end,
      'custo_centavos', case when v_ve then (select coalesce(pg_catalog.sum(c.valor), 0) from custo c) end) as j
  )
  select pg_catalog.jsonb_build_object(
           'desde', marketing_relatorio.desde, 'ate', marketing_relatorio.ate,
           've_valores', v_ve, 'so_elegiveis', not v_todas,
           'por_origem', po.j, 'por_canal', pc.j, 'total', t.j)
    into v_res
  from por_origem po, por_canal pc, total t;
  return v_res;
end;
$function$;
```
