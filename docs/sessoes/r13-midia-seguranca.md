# R13: segurança da mídia do chat (limite de taxa, MFA para abrir, auditoria)

Branch `r13-midia-seguranca`. Fecha as três pendências da revisão de segurança do chat com mídia (D-41, C-59), listadas em `docs/sessoes/r11-pedidos-camila.md`.

## Antes do deploy

1. **Aplicar a `0121` antes de publicar o código.** A abertura de mídia é fail closed: com o código novo e sem a 0121 no banco, ninguém abre foto, áudio nem documento (a tela mostra "Não foi possível conferir seu acesso agora"). O envio continua funcionando sem ela.
2. **Avisar o comercial.** Com `abrir_exige_mfa` ligado, quem não tem a verificação em duas etapas deixa de abrir mídia até ativar em `/mfa/cadastro` (a tela mostra o link). Enviar foto, documento e nota de voz não muda.

## O que foi feito

- **PRD** (commit separado): D-41 e C-59. O log e o MFA da abertura deixam de ser pendência. O `[confirmar]` do link temporário da UAZAPI continua no C-59.
- **Migration `0121_midia_seguranca.sql`** (**escrita, não aplicada**; SQL inteiro no fim deste arquivo):
  - `parametro.conversa_midia` ganha `abrir_exige_mfa` (true), `aberturas_por_minuto` (30) e `envios_por_minuto` (15). O que já estiver configurado é preservado, inclusive `max_bytes`.
  - `privado.limite_publico` aceita os escopos `midia_abrir` e `midia_enviar`. O limite reaproveita `privado.relacao_limite` (0027), com `auth.uid()` como chave, guardada só em HMAC.
  - `api.abrir_midia_mensagem(mensagem_id)`: numa chamada só confere o papel (comercial, coordenação ou diretoria), o AAL2 quando o parâmetro manda, o teto por minuto, se a mensagem tem arquivo, e grava a abertura em `log_auditoria` antes de devolver o tipo e o id da mensagem no provedor.
  - `api.conferir_envio_midia()`: papel e teto de envios por minuto.
- **`GET /api/conversas/mensagens/[id]/midia`**: deixou de ler `mensagem` direto. O id do provedor só chega pela função, então a rota não tem como baixar sem papel, MFA, limite e log. Respostas novas: 403 com a frase do MFA e o caminho para ativar, 429 pedindo para esperar, 503 quando não dá para conferir.
- **`POST /api/conversas/[id]/midia`**: confere o limite antes de ler o corpo. 429 acima do teto.
- **Tela** (`midia-mensagem.tsx`): "Ver foto", "Ouvir áudio" e "Abrir documento" mostram a frase do MFA e o link "Ativar a verificação em duas etapas" (`/mfa/cadastro?proximo=` a conversa aberta).
- **ADR 0002 seção 6** e a lista do teste `007_permissoes.sql` com as duas funções novas.

## Decisões

- **Recusas previstas voltam como dado, não como erro.** `privado.autorizar` levanta 42501 tanto para papel quanto para MFA, e o app achata os dois em "sem permissão". Por isso a função devolve `{ok: false, motivo}` com `exige_mfa`, `limite` ou `indisponivel`, e só o papel errado levanta. A rota distingue 403, 429 e 404 sem ler texto de erro.
- **Abertura fail closed.** Função ausente, teto ausente ou inválido (`55000`), banco fora, falha ao gravar o log ou resposta fora do formato: 503 e nada é baixado. `abrir_exige_mfa` ausente exige MFA; só o valor `false` desliga.
- **Envio:** sem a 0121 (função ausente) o envio segue sem limite, igual ao padrão do R11 ("sem a 0115 o envio funciona") e ao texto, que não tem limite. Teto `envios_por_minuto` ausente também deixa passar. Qualquer outra falha ao conferir (banco fora, erro inesperado) responde 500 "Não foi possível enviar agora", como a ação de texto faz quando o banco falha: sem banco o envio não teria como conferir a conversa nem o freio. Motivo da diferença para a abertura: barrar a resposta da equipe a uma família por causa de um contador é pior do que ficar um tempo sem teto num caminho que já exige papel, conversa assumida e freio; abrir mídia expõe dado de saúde e não tem urgência.
- **O log sai antes do download.** A linha significa abertura autorizada. Se a UAZAPI falhar depois (502) ou o arquivo for grande demais (413), a linha fica. Preferi sobrar a faltar.
- **Formato do log:** `privado.registrar_leitura`, a mesma das `assistencial.ler_*`: `acao = 'leitura'`, `entidade = 'mensagem_midia'`, `entidade_id` = id da mensagem, `valor_antes` e `valor_depois` nulos. Entram também as colunas de toda linha do log (`origem` e `ip` de quem abriu). Não entra conteúdo, legenda, nome, telefone, id do provedor nem nome de arquivo. Recusa (MFA, limite, mensagem sem arquivo) não grava abertura.
- **Toda tentativa conta no limite**, inclusive id que não existe, para o teto valer também contra varredura de ids. Recusa por MFA não conta.
- **Quem tem o fator cadastrado e está em AAL1** nem chega à função: a regra de `/conversas` barra antes e a rota responde 403 com a frase "Entre de novo com o código do aplicativo autenticador e abra o arquivo outra vez.". O link da tela é só o do cadastro, e abre em outra aba para o texto já digitado na conversa não se perder.
- **O teto vale também em rajada.** `privado.relacao_limite` (0027) contava e só depois inseria, sem trava: chamadas paralelas da mesma chave não viam a linha ainda não confirmada umas das outras e todas passavam. A 0121 recria a função com uma trava por chave (`pg_advisory_xact_lock` sobre o HMAC) até o fim da transação. Como a função é compartilhada, a trava vale também para os limites das páginas públicas (captação, link do portal, candidatura, lead do site). Prova: `supabase/tests/121_midia_seguranca.sql`, seção 4 (a trava em `pg_locks` e duas conexões por dblink; o trecho de dblink é pulado onde a conexão sem senha não é aceita).
- **Página de cadastro do MFA:** quem chega com `?proximo` de `/conversas` lê "Para abrir arquivos da família é preciso o código do aplicativo autenticador. Depois de ativar, cada entrada também vai pedir esse código.".
- **Os tipos com arquivo** (`imagem`, `audio`, `documento`, `video`, `figurinha`) passaram a ser conferidos no banco, porque o log não pode ser gravado para mensagem de texto. É a mesma lista de `TIPOS_COM_ARQUIVO`, que a tela continua usando.
- **Janela fixa de um minuto**, porque a chave do parâmetro já diz "por minuto".

## O que ficou de fora

- Limite de taxa no envio de **texto** (a pendência cita, mas a tarefa pediu só as duas rotas de mídia).
- Mostrar as aberturas de mídia com rótulo próprio na tela do log de auditoria. A linha aparece com a ação `leitura` e a entidade `mensagem_midia`.
- Log da leitura do texto da conversa (continua sem log, como registrado no C-59).
- A contagem por extenso da seção 6 do ADR 0002 ("cento e trinta e três funções") já estava defasada antes desta sessão (a linha lista 152 depois desta) e não foi corrigida.
- O capítulo 13 do PRD e a seção 2 do ADR 0002 continuam dizendo que o comercial não é obrigado a ter MFA. Continua verdade para entrar e para enviar; a exceção nova (abrir mídia) está só na D-41 e no C-59. Vale uma frase lá, em commit de PRD à parte.
- Na linha da D-41 o PRD citava "C-58" como pendência; o C-58 é da coluna Equipe e parceiros (D-40). Foi corrigido para C-59 no commit do PRD.
- `pnpm e2e` e `pnpm e2e:offline` não rodaram nesta sessão (nada de sincronização offline foi tocado).
- Prova real contra a UAZAPI (T-23) e captura de tela a 390 px: o app não foi aberto nesta sessão.
- Revisão separada não rodou (sessão de subagente). Conferidor de peça e de copy não se aplicam; o de código rodou sem erro.

## Pendências

1. Gabriel: revisar e aplicar a `0121` (depois da `0115`, se ainda não foi) **antes** do deploy.
2. Gabriel: depois de aplicar, `pnpm db:types:local` e trocar os dois `rpcPendente` por chamada tipada.
3. Kraamzorg (C-59): aceitar o link temporário da UAZAPI. E confirmar os tetos (30 aberturas e 15 envios por minuto por pessoa), que são escolha desta sessão.
4. A linha do PRD registra a decisão como "do dono do projeto em 15/12", como veio no pedido da sessão. Se a decisão precisa do aceite da Edilaine e do Leonardo (responsáveis pelo C-59), falta esse registro.

## Como testar

```bash
pnpm vitest run src/app/api/conversas src/modules/agente/conversa-detalhe --maxWorkers=2
pnpm typecheck && pnpm lint
# pgTAP local (Postgres 17, sem Docker), depois de iniciar.sh e resetar.sh:
pg_prove ... supabase/tests/000_harness.sql supabase/tests/121_midia_seguranca.sql supabase/tests/007_permissoes.sql
```

Resultado nesta sessão: vitest 51 testes em 6 arquivos nos caminhos acima e 4904 na suíte inteira (345 arquivos); pgTAP 7188 testes em 93 arquivos, em banco recém-resetado; a 0121 rodada duas vezes seguidas sem erro, preservando valor já configurado.

Roteiro manual em homologação, com a 0121 aplicada:

1. Comercial sem verificação em duas etapas: tocar em "Ver foto". Aparece a frase do MFA e o link. Ativar e abrir de novo: a foto abre.
2. Na tela do log de auditoria, filtrar pela entidade `mensagem_midia`: uma linha por abertura, com quem abriu e o id da mensagem, sem valores.
3. Baixar `aberturas_por_minuto` para 2 em `parametro.conversa_midia` e abrir três mídias seguidas: a terceira pede para esperar. Um minuto depois abre. Voltar o valor.
4. Enviar uma foto em AAL1: continua saindo.

## SQL da 0121 (não aplicada)

```sql
-- 0121: segurança da mídia do chat da equipe (PRD D-41 e C-59, R13).
--
-- Três pendências da revisão de segurança do R11:
--
--   1. Limite de taxa por usuário, conferido no servidor, para abrir e para
--      enviar mídia. Reaproveita privado.relacao_limite (0027) com a chave
--      auth.uid() (em HMAC, como as demais) e os tetos em
--      parametro.conversa_midia: aberturas_por_minuto e envios_por_minuto.
--   2. Abrir mídia da família exige a verificação em duas etapas (AAL2),
--      ligada por parametro.conversa_midia.abrir_exige_mfa. Só o valor false
--      desliga; chave ausente exige.
--   3. Cada abertura autorizada grava uma linha em log_auditoria: quem, a ação
--      (leitura) e o id da mensagem. Nunca conteúdo, nome, telefone ou nome de
--      arquivo. Se o log falhar, a função falha e nada é devolvido.
--
-- api.abrir_midia_mensagem confere papel, AAL, limite e grava o log numa
-- chamada só, e é a única que entrega à rota o id da mensagem no provedor:
-- a rota não tem como baixar o arquivo sem passar por ela.
--
-- Abertura: teto ausente ou inválido recusa (fail closed). Envio: teto ausente
-- deixa passar, como o envio de texto, que não tem limite.
--
-- privado.relacao_limite (0027) ganha uma trava por chave (advisory lock até o
-- fim da transação). Sem ela, contar e inserir não era atômico: chamadas
-- paralelas da mesma chave não viam a linha ainda não confirmada umas das
-- outras e todas passavam do teto. A função é a mesma das páginas públicas
-- (captacao, portal_link, candidatura, site_lead), que ganham a trava junto.
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.

alter table privado.limite_publico drop constraint if exists limite_publico_escopo_check;
alter table privado.limite_publico add constraint limite_publico_escopo_check
  check (escopo in ('captacao', 'portal_link', 'candidatura', 'site_lead', 'midia_abrir', 'midia_enviar'));

-- Corpo igual ao da 0027, mais a trava logo depois do HMAC.
create or replace function privado.relacao_limite(escopo text, chave text, maximo integer, janela_minutos integer, registrar boolean default true)
  returns boolean
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_hmac  text;
  v_desde timestamptz;
begin
  if relacao_limite.maximo is null or relacao_limite.janela_minutos is null then
    return false;
  end if;
  v_hmac := privado.hmac_auditoria('publico:' || relacao_limite.escopo || ':'
              || coalesce(nullif(pg_catalog.btrim(relacao_limite.chave), ''), 'sem-origem'));
  -- Uma chamada por chave de cada vez: a seguinte espera esta transação
  -- terminar e só então conta, já enxergando a linha confirmada.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_hmac, 0));
  v_desde := pg_catalog.now() - pg_catalog.make_interval(mins => relacao_limite.janela_minutos);
  delete from privado.limite_publico l
   where l.escopo = relacao_limite.escopo
     and l.criado_em < pg_catalog.now() - pg_catalog.make_interval(mins => relacao_limite.janela_minutos * 2);
  if (select pg_catalog.count(*) from privado.limite_publico l
      where l.escopo = relacao_limite.escopo and l.chave_hmac = v_hmac and l.criado_em >= v_desde) >= relacao_limite.maximo then
    return true;
  end if;
  if relacao_limite.registrar then
    insert into privado.limite_publico (escopo, chave_hmac) values (relacao_limite.escopo, v_hmac);
  end if;
  return false;
end;
$$;
comment on function privado.relacao_limite(text, text, integer, integer, boolean) is '[P47/P49/P51, 0121] Verdadeiro quando a chave (origem, e-mail ou usuário, em HMAC) já fez o máximo de chamadas na janela; senão conta esta chamada. Trava por chave até o fim da transação, para o teto valer também com chamadas paralelas. Sem grant.';

-- As chaves novas entram sem trocar o que já estiver configurado (o valor que
-- existe ganha). Sem a linha da 0115, nasce completa.
insert into public.parametro (chave, valor, descricao) values
  ('conversa_midia',
   '{"max_bytes": 4000000, "abrir_exige_mfa": true, "aberturas_por_minuto": 30, "envios_por_minuto": 15}',
   '[R11 e R13, D-41] Mídia da conversa do app (foto, documento, nota de voz). max_bytes: tamanho máximo do arquivo que a equipe envia, em bytes (o app nunca passa de 4000000). abrir_exige_mfa: abrir mídia exige a verificação em duas etapas (só false desliga). aberturas_por_minuto e envios_por_minuto: teto por usuário; sem aberturas_por_minuto ninguém abre mídia, sem envios_por_minuto o envio fica sem teto. O arquivo não é guardado.')
on conflict (chave) do update
  set valor = excluded.valor || public.parametro.valor,
      descricao = excluded.descricao;

create or replace function api.abrir_midia_mensagem(mensagem_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg   jsonb := coalesce(privado.agente_parametro('conversa_midia'), '{}'::jsonb);
  v_max   integer;
  v_tipo  text;
  v_wamid text;
begin
  -- Mesmo recorte da RLS de mensagem (0007), que security definer não aplica.
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if coalesce(v_cfg -> 'abrir_exige_mfa', 'true'::jsonb) <> 'false'::jsonb and not privado.aal2() then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'exige_mfa');
  end if;

  if pg_catalog.jsonb_typeof(v_cfg -> 'aberturas_por_minuto') = 'number' then
    v_max := (v_cfg ->> 'aberturas_por_minuto')::numeric::integer;
  end if;
  if v_max is null or v_max < 1 then
    raise exception 'api.abrir_midia_mensagem: parametro.conversa_midia.aberturas_por_minuto ausente ou inválido'
      using errcode = '55000';
  end if;
  -- Chamadas paralelas do mesmo usuário passam uma de cada vez (trava por
  -- chave em privado.relacao_limite), então o teto vale também em rajada.
  if privado.relacao_limite('midia_abrir', auth.uid()::text, v_max, 1, true) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'limite');
  end if;

  select m.tipo, nullif(pg_catalog.btrim(m.wa_message_id), '')
    into v_tipo, v_wamid
    from public.mensagem m
   where m.id = abrir_midia_mensagem.mensagem_id;
  if v_wamid is null or v_tipo not in ('imagem', 'audio', 'documento', 'video', 'figurinha') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'indisponivel');
  end if;

  -- Antes de devolver: se o log falhar, a função falha e a rota não baixa nada.
  perform privado.registrar_leitura('mensagem_midia', abrir_midia_mensagem.mensagem_id::text, null);

  return pg_catalog.jsonb_build_object('ok', true, 'tipo', v_tipo, 'wa_message_id', v_wamid);
end;
$$;
comment on function api.abrir_midia_mensagem(uuid) is '[0121, D-41, C-59] Porta única para abrir a mídia de uma mensagem da conversa: confere papel (comercial, coordenação ou diretoria), AAL2 quando parametro.conversa_midia.abrir_exige_mfa não é false, o teto aberturas_por_minuto por usuário (privado.relacao_limite; teto ausente recusa com 55000) e grava a leitura em log_auditoria (entidade mensagem_midia, só o id da mensagem) antes de devolver o tipo e o id da mensagem no provedor. Recusas previstas voltam como ok false com motivo exige_mfa, limite ou indisponivel, sem log. Volatile porque grava.';

create or replace function api.conferir_envio_midia() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg jsonb := coalesce(privado.agente_parametro('conversa_midia'), '{}'::jsonb);
  v_max integer;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if pg_catalog.jsonb_typeof(v_cfg -> 'envios_por_minuto') = 'number' then
    v_max := (v_cfg ->> 'envios_por_minuto')::numeric::integer;
  end if;
  -- Sem teto, sem limite (privado.relacao_limite devolve falso), como o texto.
  if privado.relacao_limite('midia_enviar', auth.uid()::text, v_max, 1, true) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'limite');
  end if;
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
comment on function api.conferir_envio_midia() is '[0121, D-41] Limite de taxa do envio de mídia pela conversa: conta a chamada do usuário e devolve ok false, motivo limite, acima de parametro.conversa_midia.envios_por_minuto. Sem o teto, deixa passar. Comercial, coordenação ou diretoria, AAL pela regra do perfil. Volatile porque conta.';

revoke execute on function api.abrir_midia_mensagem(uuid) from public, anon, service_role;
revoke execute on function api.conferir_envio_midia() from public, anon, service_role;
grant execute on function api.abrir_midia_mensagem(uuid) to authenticated;
grant execute on function api.conferir_envio_midia() to authenticated;
```
