# R7 (frente núcleo): motor nativo da Isadora

Pedido do dono do repositório em 21/11/2026. PRD v4.9: D-31 a D-34 e 11.15. Branch `r7-nucleo`, a partir de `r7-isadora-nativa`.

## O que foi feito

A Isadora passa a poder rodar dentro do app: o webhook da UAZAPI é uma rota do Next, a conversa é com o Claude (`claude-sonnet-5-5`, SDK oficial) e o envio é pela UAZAPI do servidor. O n8n continua no repositório como motor legado (os testes dele seguem verdes) e só um motor é dono do webhook, escolhido por `parametro.agente_motor` (`n8n`, padrão, ou `nativo`).

Arquivos novos, todos em `src/modules/isadora/` (salvo onde dito):

| Arquivo | O que faz |
| :-- | :-- |
| `banco.ts` | Pool `pg` com `AGENTE_DATABASE_URL` (papel `n8n_agente`), só servidor. Lista fechada de funções conferida em tempo de execução, argumentos sempre posicionais, objeto e lista viram texto JSON, `statement_timeout` respeitado, pool no `globalThis`, mensagem do driver nunca vaza (só o código). |
| `uazapi.ts` | `/send/text` com `delay` (digitando) e `track_source` `kraamzorg-isadora`, `/send/media` para o PDF, `/message/download` com `transcribe`. Envio simulado em homologação pela rota de captura `/api/teste/uazapi`, como o `envioSimulado` do n8n. |
| `config.ts` | Lê `agente.config_motor()` (o papel não lê `parametro`) e valida com zod. Faltou valor: falha, nunca valor padrão do código. |
| `regras.ts` | Único ponto de contato com `n8n/src/code/*.js`: reaproveita as funções puras testadas (extração de dados, agrupamento, modo, alerta, validação, reescrita, handoff). |
| `no.ts` | Adaptadores de formato (`{resultado}`, `{error}`, `{choices}`, `{messageid}`) entre o motor e aquelas funções. |
| `handoff.ts` | Porta do fluxo 2 (Pausar IA e Notificar Equipe): um caminho só para todo aviso à equipe (alerta, áudio, estado sensível, acréscimo, parceiro, mídia, IA fora do ar, reescrita, validação e as duas ferramentas). Inclui o classificador de pedido (nó 8a, que sobe transferência para saúde ou perda). |
| `pipeline.ts` | `processarConversa`: a ordem do fluxo 3 (ver abaixo). |
| `modelo.ts` | Claude pelo Tool Runner do SDK; saída estruturada nos classificadores. |
| `ferramentas.ts` | As 14 ferramentas do PRD 11.9 (menos `base_conhecimento`), com `conversa_id` fixo por execução. |
| `envio.ts` | `enviarComoIsadora` e o plano de envio em blocos curtos. |
| `webhook.ts`, `varredura.ts` | Entrada (rota e `after()`) e a varredura das entradas sem processamento. |
| `prompts.ts`, `esquemas.ts`, `tipos.ts`, `ambiente.ts` | Leitura dos prompts de `n8n/prompts/`, esquemas JSON, tipos, e a montagem das dependências reais. |
| `src/app/api/webhooks/uazapi/route.ts` e `[segredo]/route.ts` | Webhook (segredo no cabeçalho; a rota de caminho tem segredo próprio e vem desligada). |
| `src/app/api/agente/varredura/route.ts` | Varredura, com `CRON_SECRET`. |
| `supabase/migrations/0092_motor_nativo_isadora.sql` | Ver "Migration". |

### A ordem do pipeline (a do fluxo 3)

1. `reivindicar_execucao`: depois do agrupamento (espera `agente_debounce_segundos`), só a execução da última entrada pronta segue e segura a trava da conversa.
2. `pode_responder`: só `desligado` e número da equipe ou do plantão param aqui.
3. Filtro de saúde: `checar_termos_alerta`, depois o classificador de mensagem (Claude, saída estruturada, `n8n/prompts/classificar-mensagem.md`). Vem antes de modo, mídia e agenda, em todos os modos menos `desligado`.
4. Alerta: `mensagem_alerta`, envio, `registrar_handoff`, aviso ao grupo e ao plantão, `registrar_notificacao_handoff`, grupo de reserva. Depois dele a execução termina: nenhum ramo do alerta chega ao modelo.
5. Áudio não transcrito, decidir modo (`humano_nominal`, `humano_comercial`, parar), não lead no início (parceiro médico ou encaminhamento), mídia (sem legenda: texto do sistema e fim; com legenda: segue).
6. `ficha_para_agente`, base de conhecimento completa, modelo com ferramentas, `lerSaidaAgente`, validação (`validar-resposta.js`), reescrita (Claude, `reescrever-resposta.md`), fallback.
7. Envio em até quatro mensagens curtas, `pode_enviar` reconsultado antes de CADA mensagem, PDF antes da que cita valor, `registrar_mensagem` e `sincronizar_memoria` do que saiu.
8. `liberar_execucao`: marca o lote como processado e diz se chegou entrada pronta durante a execução (o pipeline roda de novo, depois do agrupamento).

O teste de ordem (`pipeline.test.ts`) lê a lista de chamadas dos dublês, como `n8n/fluxo-3.test.mjs` lê as conexões do JSON.

### O treinamento v4 (material fora do repositório)

Lido inteiro. O que cabe na frente núcleo (capítulos 4, 7, 8, 9, 12 e 14) e o que mudou ou não por causa dele:

- **Mensagens curtas, nunca áudio, nunca o mesmo texto em lote.** Já era D-33. A Isadora do núcleo nunca envia áudio; uma execução por conversa, redação do modelo a cada resposta. As simulações do capítulo 8 mostram de duas a cinco mensagens seguidas e balões de cerca de 100 a 330 caracteres. O teto de quatro (D-33) fica: o que passar de quatro é juntado ao último balão, que pode sair mais longo. `agente_envio` (4 mensagens, alvo de 220 caracteres) segue como está, e os tempos de "digitando" e de pausa (1,5 a 4,5 s e 0,8 a 2,2 s) não vêm do documento: continuam parâmetros marcados `[confirmar: Leonardo]`.
- **"Imediato, 24 horas por dia, sem espera artificial" (capítulo 14).** O agrupamento (`agente_debounce_segundos`, 20 s) e o "digitando" somam cerca de 20 a 35 s até a primeira mensagem sair. É parâmetro, não código; vale o Leonardo confirmar se isso é "espera artificial" no sentido do documento.
- **PDF antes do valor, valor só da apresentação, "4× sem juros", janela de 20, 26 e 34 semanas, mesmo dia vai à coordenadora, parceiro não sugerido, bloco de 30 minutos, régua D+1, D+3, D+7 e D+14:** do prompt, da agenda e dos proativos (outras frentes). No núcleo ficaram a regra "PDF antes da mensagem que cita valor" (já no `prepararEnvio`) e a cadência de quatro valores na migration.
- Nada do documento (nomes, telefone, depoimentos, links) foi copiado para o repositório; o link de acessos não foi aberto. Os fixtures dos testes usam dados fictícios.

### Decisões

- **Trava e marcas em tabelas novas, não em `mensagem`.** `mensagem` é append-only. `agente.execucao_conversa` (trava por conversa, com prazo em `parametro`) e `agente.entrada_processada` (marca por mensagem) têm RLS ligada e nenhum grant, nem para `n8n_agente`; só as funções `security definer` chegam nelas. Não são advisory locks: a conexão é de pool e uma execução atravessa muitas transações.
- **"Última entrada" espelha o buffer do Redis.** Entrada pronta é texto, mídia e áudio já transcrito (ou marcado como falho). O áudio só entra no lote depois de transcrito, para um texto logo depois dele não reivindicar o áudio antes da transcrição (o que gerava um `audio_nao_transcrito` falso). A falha da transcrição é gravada mesmo quando a chamada perde a reivindicação. Marca por mensagem, não marca d'água da conversa.
- **O agrupamento é o `agrupamento()` do n8n**, alimentado pelo lote que o banco devolve.
- **A varredura e o webhook rodam o mesmo pipeline**, a partir de `(conversa_id, mensagem_id)`. `reivindicar_execucao` devolve tudo o que o webhook entregaria (jid, telefone, lid, classificação, equipe e plantão, lote).
- **`thread: false` no Tool Runner.** O padrão do runner é uma conversa guardada pelo servidor da Anthropic entre as chamadas; o histórico vai inteiro a cada chamada para o texto das famílias não ficar lá (L-07).
- **Cache de prompt.** Prefixo: ferramentas, prompt de sistema, base de conhecimento (ponto de cache). Depois: contexto da conversa (ficha, data e hora, planos, valores, PDF, agenda), histórico e a mensagem nova. Os `{{variáveis}}` do `isadora-system.md` não entram no bloco em cache (quebrariam o cache a cada mensagem): cada uma vira uma remissão ao bloco "Contexto desta conversa", com os mesmos nomes, funcione ou não o texto novo da frente de prompt.
- **Saúde acionada por ferramenta**: as ferramentas seguintes viram no-op e a fala do modelo é descartada (como no fluxo 3). Em vez de interromper o laço, o modelo recebe a instrução de responder só `[SILENCIO]`.
- **Falha de envio da UAZAPI (revisão).** `executarPlano` agora diz por que parou (`motivo`: `negado`, intencional, a equipe assumiu; ou `falhou`). Nada saiu (nem texto nem PDF): a execução termina com `ok=false`, `liberar_execucao(..., false)` solta sem marcar e a varredura tenta de novo até `tentativas_max`; a transferência "IA fora do ar" só abre na última tentativa (ela pausa a Isadora e travaria a nova tentativa). Saiu parte: não reenvia (duplicaria o que a família leu), abre "IA fora do ar" na hora e fecha a entrada como processada. Vale também para o texto do sistema (mídia sem legenda, não lead, áudio). Limite conhecido: na nova tentativa o pipeline refaz o modelo, e a transferência que a própria execução abriu antes do envio (reescrita, mídia, áudio) é pedida de novo ao fluxo 2.
- **Janela nas entradas prontas (revisão).** `privado.agente_entradas_prontas` só olha as últimas `agente_varredura.janela_horas` (a mesma da varredura), e a própria migration marca como processado tudo o que já existe (`insert ... on conflict do nothing` logo depois de criar `entrada_processada`). O motor nativo não precisa mais do passo manual para não despejar o histórico de uma família antiga no modelo.
- **Limites e instruções ao modelo em `parametro` (revisão).** `agente_modelo.max_tokens_classificador` (2048) vale para o classificador de pedido e para o de mensagem. As quatro frases que o motor acrescenta ao modelo foram para `agente_textos_motor`: `contexto_titulo`, `contexto_remissao` (`{variavel}`), `historico_anterior_titulo`, `instrucao_apos_saude`. Mudança passa pela aprovação do Leonardo, como os prompts.
- **Falha do modelo** (`refusal`, `max_tokens`, ainda pedindo ferramenta no limite de iterações, erro da API, sem chave) vira o caminho "IA fora do ar": transferência de prioridade alta, nada vai à família. Recusa do classificador sem alerta de termos faz o mesmo (não cai em "nenhum"); timeout e JSON inválido mantêm o fallback do n8n. Recusa nunca rebaixa um alerta de termos.
- **Sem `ANTHROPIC_API_KEY`** o filtro de termos e o caminho de alerta seguem funcionando (só precisam do banco e da UAZAPI); o resto vai para a equipe.
- **Sem `AGENTE_DATABASE_URL`**: o webhook e a varredura respondem 503 ou 200 com o motivo (`banco_nao_configurado`), sem quebrar.
- **O pausar no Redis (nó 14 do fluxo 2) não existe no nativo.** A pausa já mora em `conversa.agente_pausado_ate`, gravada por `agente.registrar_handoff`, e `pode_responder` e `pode_enviar` a leem.
- **Texto de alerta à família e aviso ao grupo e ao plantão não passam por `pode_enviar`** (CLAUDE.md). O texto do sistema de áudio sem transcrição, não lead e mídia sem legenda passa (no n8n o de áudio não passava; aqui passa, pela regra "pode_enviar antes de cada resposta").
- **`prepararEnvio` ganhou `tamanhoAlvo` e `maxBlocos` opcionais** (mesmos valores de antes por padrão): o n8n não muda; o nativo lê os dois de `parametro.agente_envio`.
- **`DESCRICOES` das ferramentas** saiu de `fluxo-3-agente-isadora.mjs` para `n8n/src/lib/descricoes-ferramentas.mjs`, fonte única para o n8n e para o motor nativo.
- **`TRACK_SOURCES_PROPRIOS`** em `extrair-dados.js` ganhou `kraamzorg-isadora`.

## Migration 0092 (não aplicada em ambiente nenhum)

`supabase/migrations/0092_motor_nativo_isadora.sql`, escrita e testada no banco local (`supabase/sem-docker`), parada para revisão humana do SQL.

- Parâmetros (todos restritos pelo prefixo `agente_`): `agente_motor` (`"n8n"`), `agente_execucao_expira_segundos` (420), `agente_varredura`, `agente_envio`, `agente_modelo` (inclui `max_tokens_classificador`), `agente_textos_motor` (resumo "IA fora do ar", linha da mídia, nomes de mídia, prefixo da fala da equipe no histórico, grupo de reserva, e as quatro frases de instrução ao modelo). `agente_cadencia_dias` passa a `[1,3,7,14]` (D-34); só troca o valor se ainda for o padrão antigo `[1,3,14]`.
- `privado.agente_cadencia()` aceita até quatro valores (antes, três: `[1,3,7,14]` caía na reserva `agente_followup_horas` e a cadência virava um retorno só). `seed.sql` também mudou (o seed roda depois das migrations).
- Tabelas `agente.execucao_conversa` e `agente.entrada_processada` (RLS, sem grant). A migration marca como processadas as entradas que já existem (backfill idempotente); `agente_entradas_prontas` respeita `janela_horas`.
- Funções, só para `n8n_agente`: `config_motor`, `reivindicar_execucao`, `liberar_execucao`, `conversas_sem_resposta`, `base_conhecimento_completa`.
- [revisão de segurança] `agente_teto_execucoes`, `agente_textos_motor.resumo_teto_execucoes`, três colunas em `agente.execucao_conversa` (`alerta_pendente`, `execucoes`, `teto_avisado_em`) e a função `agente.marcar_alerta_pendente`. Detalhes na seção "Correções da revisão de segurança".

Antes de aplicar: revisar o SQL; definir `agente_textos_motor.grupo_reserva_jid` (vem vazio de propósito, e **precisa estar preenchido antes de virar o motor**: sem ele, um alerta de saúde cujo registro falha não tem para onde avisar, o motor registra log de nível erro `grupo_reserva_sem_jid` e só resta a nova tentativa pela varredura); só virar `agente_motor` para `nativo` com o webhook da UAZAPI apontado para a rota do app e o fluxo 3 do n8n desligado.

## Correções da revisão de segurança

Oito achados de uma revisão de segurança do R7, corrigidos em 21/11/2026. As migrations 0092 e 0094 nunca foram aplicadas, então foram editadas no próprio arquivo. Nada foi aplicado em banco remoto, nada foi publicado e nenhuma API externa foi chamada.

**1. Alerta de saúde que podia se perder (alta).** Se `agente.registrar_handoff` falhasse depois do texto de alerta e o aviso de reserva não saísse (`grupo_reserva_jid` vazio), a execução terminava com `ok=true` e a equipe nunca era avisada.

- `handoff.ts`: `avisarGrupoDeReserva` devolve se o aviso saiu e `RetornoHandoff` ganhou `reserva_avisada`. Sem jid ou com falha da UAZAPI, log de nível erro (`grupo_reserva_sem_jid`, `grupo_reserva_falhou`). O aviso de reserva passou a levar o telefone e a fala também quando sai de dentro do handoff (antes a fala ia vazia).
- `pipeline.ts`: o caminho de alerta (`avisarAlerta`) exige registro da transferência ou aviso de reserva. Sem nenhum, lança `AlertaSemAviso`: `liberar_execucao(ok=false)`, log de nível erro e a varredura repete (até `agente_varredura.tentativas_max`; em cada tentativa o motor ainda tenta a transferência "IA fora do ar").
- A varredura não retomava conversa com saída depois da entrada, e o texto de alerta é uma saída. Por isso o motor chama `agente.marcar_alerta_pendente` **antes** do texto e do registro (se o banco cair no registro não há como gravar depois). Com a marca, `conversas_sem_resposta` devolve a conversa mesmo com saída depois da entrada. Só `liberar_execucao` com ok desliga a marca.
- **Como a nova tentativa sabe que o texto já saiu:** `reivindicar_execucao` devolve `alerta_pendente` e `texto_alerta_saiu` (marca ligada e mensagem de `enviado_por = sistema` registrada depois da primeira entrada do lote). Com `texto_alerta_saiu`, o texto não é reenviado; só a equipe é avisada. Limite conhecido: se o texto saiu e o registro da mensagem também falhou, o texto sai de novo (texto de alerta repetido é preferível a nenhum).
- `alerta_pendente` sem o filtro acusar de novo (o alerta veio da ferramenta `acionar_equipe_saude`): o motor refaz só o aviso à equipe, como `alerta_saude`, sem texto novo à família e sem modelo de conversa.
- `ferramentas.ts`: `saudeAcionada` só liga quando o handoff registrou ou a reserva recebeu. Senão liga `saudeSemAviso`, as ferramentas seguintes viram no-op, a fala do modelo não sai e o pipeline lança `AlertaSemAviso`.
- `grupo_reserva_jid` continua aceito vazio (não quebra a config atual). Fica como passo obrigatório da ativação, acima.
- Testes: `pipeline.test.ts` ("alerta de saúde nunca se perde", 8 casos) e `supabase/tests/092_motor_nativo.sql` (7.2).

**2. Segredo do webhook no caminho (média).** O n8n do repositório recebia o webhook da UAZAPI sem autenticação no nó (`authentication: 'none'`) e validava a origem pelo corpo, então o repositório não prova que a UAZAPI manda cabeçalho próprio. A rota de caminho ficou, com segredo **separado** (`UAZAPI_WEBHOOK_SEGREDO_CAMINHO`) e **desligada por padrão**: responde 404 com a variável vazia. O segredo do cabeçalho não vale no caminho e o do caminho não vale no cabeçalho. **O caminho da URL fica registrado em log de acesso** (hospedagem, proxy, painel da UAZAPI): trate o segredo do caminho como exposto e troque com frequência (mudar a variável e a URL cadastrada na UAZAPI). Documentado no `.env.example`. Teste: `webhook.test.ts` ("segredo do webhook").

**3. Teto de custo (média).** `parametro.agente_teto_execucoes` (`{"por_hora": 20, "por_dia": 60}`, [confirmar: Leonardo]) é conferido em `agente.reivindicar_execucao`, que guarda o início das execuções das últimas 24 horas em `execucao_conversa.execucoes`. Zero, ausente ou inválido: sem teto.

- Acima do teto a execução ainda é reivindicada, com `acima_do_teto`. **Decisão:** nenhum modelo é chamado (nem o classificador de mensagem, que também custa); o filtro de termos de alerta, que é do banco, roda sempre, e o caminho de alerta segue inteiro (texto fixo e aviso à equipe não dependem de modelo). O que se perde acima do teto é o alerta sem termo da lista, que só o classificador pegaria. Para cobrir isso, a equipe recebe **uma** transferência por janela (`avisar_teto`; motivo `outro`, prioridade alta, resumo em `agente_textos_motor.resumo_teto_execucoes`, [confirmar: Leonardo]) para ler a conversa. Depois, silêncio até a conversa sair do teto. Se a transferência não registrar, a execução falha e a seguinte pede de novo.
- Testes: `pipeline.test.ts` ("teto de execuções por conversa", 4 casos) e `092_motor_nativo.sql` (7.3).

**4. Proativos em dobro (média/baixa).** O envio sai com `registrarMensagem: false` e o registro vem depois. Se o registro falhasse ou a função morresse no meio, a reserva expirava e a mesma mensagem saía de novo.

- `agente.marcar_envio_proativo(execucao_id, consulta_id, enviando)` (0094) grava o marco imediatamente antes do envio: `payload.enviando_em` na execução (cadência, falta, lembrete) e `reservada_em = infinity` na consulta à equipe (devolutiva e retomada de horário; a 0028 nunca serve de novo). Sem o marco gravado o app não envia (`proativos/tipos.ts`, `followup.ts`, `agenda.ts`).
- `privado.liberar_reservas_proativos`: reserva expirada com marco desta reserva não volta a agendada. A execução vira `falhou` (`envio_sem_registro`) e nasce uma tarefa de prioridade alta para o comercial conferir a conversa (o mesmo mecanismo de tarefa de `registrar_followup`: `followup_comercial`, ou `agendar_sessao` no lembrete). Na consulta, uma tarefa `devolutiva_envio_sem_registro`. Marco de uma tentativa anterior (antes da reserva atual) não segura nada.
- Consulta cujo envio comprovadamente não saiu tem o marco desfeito e volta à fila. Se o envio lançou, não se sabe: o marco fica e vira tarefa.
- Testes: `proativos.test.ts` ("marco de envio", 7 casos) e `094_proativos_nativo.sql` (4b).

**5. `privado.agente_entradas_prontas` (baixa).** `revoke execute ... from public, anon, authenticated, service_role`, como a 0013 e a 0094. Os privilégios padrão do schema já negavam o execute, então o teste (`092`, 7.1) fixa o estado e não falhava antes da correção.

**6. `depoimentos_aprovados` editável pelo app (baixa).** Renomeado para `agente_depoimentos_aprovados` na 0094, no teste 094 e nos documentos (não havia uso no seed nem no código do app). O prefixo `agente_` já é restrito. Teste: `094` (o parâmetro é restrito e o nome antigo não existe).

**7. E-mail de convite livre (baixa).** A agenda já recusava e-mail inválido na entrada (`decidirRota`). Agora o formato é conferido também na ferramenta `agendar_reuniao` (antes de chamar a agenda), em `prepararEvento` e `montarConvidados` (`n8n/src/code`, usados pelos dois motores) e em `criarEvento` do cliente do Google. Inválido devolve `email_invalido`. Testes: `pipeline.test.ts` ("e-mail do convite"), `n8n/fluxo-4.test.mjs` e `agenda/google.test.ts`.

**8. Mensagem crua do Google (baixa).** `agenda/google.ts` guarda só o HTTP e o código de máquina (`HTTP 400 INVALID_ARGUMENT`, `token_google: HTTP 400 invalid_grant`). `error.message`, `error_description` e a mensagem do `fetch` não são guardados. A leitura de evento apagado já usava o `httpCode` (404 e 410). Teste: `agenda/google.test.ts`.

Funções novas do schema `agente` (só `n8n_agente`): `marcar_alerta_pendente` (0092) e `marcar_envio_proativo` (0094), incluídas na lista do teste 013, em `contratos.ts` e em `banco.ts`.

Pendências desta revisão: confirmar com o Leonardo os valores do teto e o texto do resumo; preencher `grupo_reserva_jid` antes da virada; confirmar se a UAZAPI manda cabeçalho próprio no webhook (se mandar, a rota de caminho pode ser removida); os itens [confirmar] novos ainda não foram levados ao capítulo 22 do PRD.

## Como testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/modules/isadora        # 91 testes do núcleo
pnpm vitest run --maxWorkers=3
node --test n8n/*.test.mjs                 # n8n continua verde

# pgTAP (banco local sem Docker)
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-54401 PGPORT=54401 LC_ALL=C
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
P=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0
PERL5LIB=$P/blib/lib $P/blib/script/pg_prove --host 127.0.0.1 --port 54401 --dbname kraamzorg --username postgres \
  supabase/tests/000_harness.sql supabase/tests/092_motor_nativo.sql supabase/tests/013_agente_parte1.sql
supabase/sem-docker/scripts/parar.sh
```

Roteiro manual em homologação (depois da revisão da migration e com as variáveis do `.env.example`):

1. `UAZAPI_ENVIO_SIMULADO=true`, `UAZAPI_URL_CAPTURA=https://<homologação>/api/teste/uazapi`, `UAZAPI_INSTANCIA`, `UAZAPI_WEBHOOK_SEGREDO`, `AGENTE_DATABASE_URL`, `ANTHROPIC_API_KEY`.
2. `update parametro set valor = '"nativo"' where chave = 'agente_motor'` (e desligar o fluxo 3 do n8n).
3. `POST /api/webhooks/uazapi` com o cabeçalho `x-kz-uazapi-segredo` e um corpo `EventType: messages` fictício; conferir em `GET /api/teste/uazapi` (com `x-kz-interno-secret`) as mensagens curtas e o PDF.
4. `POST /api/agente/varredura` com `Authorization: Bearer $CRON_SECRET`.

## O que ficou de fora e pendências

Cruzando com as outras frentes do R7 (agenda, proativos, prompt):

- **Cadência de quatro passos (proativos).** `agente.followups_devidos` e `agente.registrar_followup` (0028) escolhem o texto pela etapa: 1 vira `followup_d1`, 2 vira `followup_d3`, o resto vira `followup_d14`, e `reoferecer` vale para etapa menor que 3. Com `[1,3,7,14]`, D+7 e D+14 caem no mesmo texto. A 0092 só destrava o parâmetro e a função `privado.agente_cadencia`; os textos e a regra por etapa são da frente de proativos.
- **`enviarComoIsadora` e `registrar_followup` (proativos).** O envio grava a mensagem por padrão (`registrar_mensagem`); `agente.registrar_followup` também grava a mensagem da Isadora. Quem fecha o envio por `registrar_followup` passa `registrarMensagem: false`, senão a mensagem entra duas vezes.
- **Prompt (frente de prompt).** O `isadora-system.md` ainda tem `{{variáveis}}` (inclusive nos exemplos, como `{{valor.essencial}}`): o motor nativo as troca por remissões ao bloco "Contexto desta conversa", que leva os mesmos nomes (`VARIAVEIS_PROMPT_ISADORA`). `prompts.test.ts` quebra se o texto novo usar variável que o pipeline não preenche. A regra de mensagens curtas (D-33) é do prompt e do parâmetro `agente_envio`; o código só quebra o que sobrar.
- **Agenda (frente de agenda).** `executarAgenda` ainda é o ponto de encaixe (devolve `indisponivel`); as cinco ferramentas de agenda do modelo já chamam `executarAgenda` e o validador já usa o que elas devolvem. Sem a agenda, a Isadora não consegue marcar reunião.
- **Arquivos compartilhados, com a menor mudança possível, em bloco próprio:** `package.json` e `pnpm-lock.yaml` (`@anthropic-ai/sdk@1.6.0`, a versão estável publicada há pelo menos duas semanas em 21/11/2026), `.env.example` (bloco "R7 · motor nativo" no fim), `src/modules/isadora/contratos.ts` (`config_motor` na união `FuncaoAgente`), `supabase/seed.sql` (`agente_cadencia_dias`), `supabase/tests/013` (cinco nomes de função), `007` (duas linhas de tabela), `003` e `005` (exclusão das duas tabelas de controle), `docs/adr/0002-permissoes.md` (uma linha), `next.config.ts` (`outputFileTracingIncludes` para os prompts). A lista `FUNCOES` de `banco.ts` é conferida na compilação contra `FuncaoAgente`: quem acrescentar uma função em `contratos.ts` acrescenta também lá.
- **Não verificado aqui (sem `next build`, sem deploy, sem Playwright):** o rastreio de `n8n/prompts/*.md` na função da Vercel; o `after()` num servidor de verdade e o `maxDuration` de 300 s (depende do plano; a trava expira em 420 s); se o `delay` do `/send/text` da UAZAPI bloqueia a chamada até acabar o "digitando" (a pausa entre mensagens vem de `agente_envio.pausa_min_ms` e `pausa_max_ms`).
- **Parcial.** Depois de `acionar_equipe_saude` as ferramentas seguintes viram no-op e a resposta é descartada, mas o laço do Tool Runner não é interrompido (o modelo recebe a ordem de responder só `[SILENCIO]` e gasta mais uma chamada). Texto do sistema (mídia sem legenda, não lead, áudio) sai em uma mensagem só, sem blocos e sem "digitando".
- **Critério de pronto do PRD (38 testes do capítulo 13 do treinamento v4, com agenda de teste):** não rodado. Precisa de agenda de teste, chave da Anthropic e o texto novo do prompt.
- **Decisões e credenciais da Kraamzorg:** L-07 (Anthropic como processadora das conversas comerciais), `agente_textos_motor.grupo_reserva_jid` (vazio até informarem o grupo), `AGENTE_URL_PUBLICA_MARKETING`, senha do papel `n8n_agente` e `AGENTE_DATABASE_URL`, `ANTHROPIC_API_KEY`, `UAZAPI_WEBHOOK_SEGREDO` e `UAZAPI_INSTANCIA`.
- **Virada do motor (cutover).** A migration já marca como processado o que existia quando rodou, e as entradas prontas respeitam `janela_horas`. O que chegou entre a migration e a virada (até `janela_horas` atrás, respondido pelo n8n) ainda entraria no lote: na hora de virar `agente_motor` para `nativo`, repetir como dono (`postgres`) o mesmo passo, que é idempotente:
  ```sql
  insert into agente.entrada_processada (mensagem_id, conversa_id, estado)
  select m.id, m.conversa_id, 'processada' from public.mensagem m where m.direcao = 'entrada'
  on conflict (mensagem_id) do nothing;
  ```
  (ou baixar `agente_varredura.janela_horas` para 1 na hora da virada.)
- **Aviso de reserva sem grupo.** `agente_textos_motor.grupo_reserva_jid` sai vazio de propósito: enquanto a Kraamzorg não informar o grupo, o registro de transferência que falha em alerta de saúde ou perda só gera log (sem aviso à equipe). Configurar antes de ligar o motor nativo.
- **Só testado com dublê, não contra a API real:** dois esquemas. O `z.record(...)` das ferramentas `atualizar_ficha` e `transferir_para_equipe` (o zod v4 gera `propertyNames` no JSON Schema) e o `anyOf` com ramo `null` do `ESQUEMA_REESCRITA`. O fetch roteirizado dos testes não pega um 400 da API nesses dois pontos; conferir na primeira chamada real em homologação (se `propertyNames` for recusado, trocar por `z.object({}).passthrough()`).
- **`gitleaks detect --no-banner`**: nenhum vazamento em 416 commits. O aviso de um hook sobre um roteiro de segurança antes de publicar não se aplica: nada foi publicado nem enviado (`git push`) nesta frente.
- **Varredura.** A rota existe (`/api/agente/varredura`, `CRON_SECRET`, GET ou POST); agendá-la (`pg_cron` com `pg_net`, ou cron da Vercel) é da frente de proativos.
- **PRD.** Nada editado. Quando a migration for aplicada, o Apêndice A ganha as cinco funções e a 6.8 ganha os parâmetros do motor.
