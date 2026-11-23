# R7 · Proativos do motor nativo da Isadora

Frente "proativos" do R7 (pedido do dono do repositório em 21/11/2026; PRD v4.9, D-31 a D-34, 11.15, 19 e o treinamento v4, capítulo 9). Branch `r7-proativos`, a partir de `r7-isadora-nativa`. Migration 0094. Nada foi aplicado em ambiente remoto, nada foi publicado e nenhuma API externa foi chamada: os testes usam dublês.

## O que foi feito

**Rota e módulo** (`src/app/api/agente/proativos/route.ts`, `src/modules/isadora/proativos/`)

- `POST /api/agente/proativos` com `Authorization: Bearer <CRON_SECRET>`, comparado em tempo constante (hash de cada lado, como as outras rotas internas). O corpo só diz a tarefa: `followup`, `agenda` ou `transcricao`. Quem recebe mensagem, o texto-base e o horário vêm do banco, nunca do corpo. Responde 202 na hora e roda a tarefa depois da resposta (`after()` do Next, como o webhook do 11.15): o `pg_net` desiste da chamada em cerca de 5 segundos e uma rodada chama o Claude uma família de cada vez. O log leva só contagens e nomes de etapa.
- `followup`: porta a entrada B do fluxo 3 (nós 36 a 41). `agente.followups_devidos` (o banco decide e reserva), `janela_followup`, texto do Claude com `n8n/prompts/isadora-followup.md`, validador do n8n, `pode_enviar` reconsultado, envio, `registrar_followup`, `sincronizar_memoria`.
  - Dentro da janela de 24 horas: o Claude reescreve o texto-base aprovado (saída estruturada `{texto}` ou `[SILENCIO]`), o `validarFollowup` do n8n confere (travessão, valores, horário, similaridade com os envios do dia) e `enviarComoIsadora` (núcleo) envia em mensagens curtas.
  - Fora da janela: só o modelo aprovado pela Meta, pelo adaptador `cloud_api` que já existia (`criarMensageiroCloudApi` com um catálogo de um modelo só, o que `janela_followup` devolveu, e `verificar` chamando `agente.pode_enviar`). O wamid vai para o `registrar_followup` de quatro argumentos. Sem modelo aprovado nada sai, nunca texto livre.
  - Todo item reservado é fechado, saia ou não a mensagem (exceção no meio vira `registrar_followup(ok = false)`): o banco volta uma vez e, na segunda, abre tarefa para o comercial. Proativo nunca transfere a conversa.
  - Guardas em código, além das do banco: no máximo quatro toques (`max_toques`, `etapas_total`, ambos vindos do banco) e uma mensagem por conversa por rodada.
  - Depois do encerramento (D+14) chama `registrar_marco(conversa, 'proximo_contato', '<semanas> semanas')` (semanas vindas do banco): nutrição de longo prazo com data de retorno. O banco só escolhe o texto que promete o retorno quando há DPP e a gestante ainda não chegou a essa semana; senão usa o texto sem data (ver "Revisão"). Se mesmo assim o banco recusar a data, o `ok: false` vai para o log (`followup_retorno_sem_data`).
  - Orçamento de tempo: passados 200 s da rodada nenhum item novo começa (`orcamentoMs`, `ORCAMENTO_RODADA_MS` em `deps.ts`); o resto fica reservado e o banco o devolve quando a reserva expira. O cliente da Anthropic tem prazo de 45 s e uma nova tentativa (`gerar.ts`).
- `agenda`: `sincronizarSessoes()` e, em seguida, os envios da agenda (nós 42 a 47): lembrete da véspera, falta, devolutiva de consulta, horário liberado. O lembrete só sai com o evento conferido agora (`evento_ok`, ou `evento_movido` para amanhã); Google fora do ar ou evento apagado: nada sai. Fecha por `registrar_lembrete`, `registrar_followup` ou `fechar_consulta`.
- `transcricao`: `buscarTranscricoesGoogle()`.
- Conferências do v4 que o validador do n8n não faz (`conferencias.ts`): depoimento da prova social exato; nunca número de vagas, só nos textos de disponibilidade (`cadencia_a_d7` e `cadencia_a_d7_sem_dpp`), com os termos em `parametro.validador_listas.termos_quantidade_vagas`.
- Claude (`gerar.ts`): SDK oficial `@anthropic-ai/sdk` 1.6.0 (a mais nova com pelo menos duas semanas, fixada sem `^`), modelo `claude-sonnet-5-5`, `output_config: { effort: "low", format: json_schema }`, sem temperature, top_p, thinking nem tool_choice, `max_tokens` 8000 (o raciocínio conta). `stop_reason: "refusal"` ou qualquer coisa diferente de `end_turn` é falha: nada sai.

**Banco** (`supabase/migrations/0094_proativos_nativo.sql`, não aplicada)

1. Parâmetros novos: `agente_motor` (`"n8n"`, padrão), `agente_rota_proativos`, `agente_rota_varredura`, `agente_depoimentos_aprovados` (`[]`), `agente_cadencia_max_toques` (4), `agente_retorno_longo_prazo_semanas` (26).
2. `privado.agente_cadencia()` aceitava só 1 a 3 valores e, com quatro, caía em silêncio na chave antiga e mandava um retorno só. Agora aceita quatro e respeita o teto. **`agente_cadencia_dias` continua `[1,3,14]`** (migration e seed): a D-34 pede `[1,3,7,14]`, mas o D+7 não tem texto de reserva, e uma etapa sem texto aprovado cancela a execução e a cadência daquele silêncio para ali (nem o D+14 nem a nutrição de longo prazo chegam). O caminho de quatro etapas está pronto e testado; liga com uma edição de dado depois de o Leonardo aprovar `cadencia_a_d7` e `cadencia_a_d7_sem_dpp`: `update parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';`. O pgTAP 094 fixa essa precondição (família 8). Divergência registrada contra o PRD D-34 (a decisão vale, a ativação espera a aprovação). Ao ligar, quem já recebeu os três retornos neste silêncio recebe o quarto.
3. `agente.followups_devidos()` (corpo da 0028, 9.2) escolhe o texto pela posição na cadência: a última etapa é sempre o encerramento (D+14), a penúltima de uma cadência de quatro é a disponibilidade (D+7), a segunda é a prova social (só com depoimento aprovado; um por família, escolhido pelo id da conversa) ou a reunião de 30 minutos. Cadência de três dias continua como era (028 e 075 passam sem mudança). O texto do v4 vale quando aprovado; senão vale o de antes, enquanto o Leonardo aprova.
   - Cadência E (respondeu, nunca recebeu o preço): toque 1 e D+3 do capítulo 9.5.
   - Mensagem única I (DPP que já passou) e J (fora da área): sem o texto aprovado, nada sai (nunca o texto de pré-reunião para quem já teve o bebê) e a execução espera, sem ser cancelada; a etapa seguinte é cancelada depois que a mensagem única saiu.
   - Campos novos por item: `etapas_total`, `chave_texto`, `prova_social`, `depoimento`, `retorno_semanas`; no topo `max_toques`.
4. 18 textos-base do capítulo 9 em `mensagem_modelo`, todos em rascunho, sem nome de cliente, sem depoimento e sem as palavras evitadas pela marca. A prova social lê a variável `{depoimento}`.
5. `validador_listas.palavras_evitadas` ganha "aguardo seu contato" e "aguardo seu retorno" (dado, não código; o seed também).
6. `privado.chamar_rota_agente(rota, corpo)`: `pg_net` com a URL de `parametro.agente_rota_*` e o segredo do Vault (`agente_rotas_segredo`), só com `agente_motor = 'nativo'`; qualquer falta devolve nulo sem levantar erro (mesmo padrão de `whatsapp_interno_enviar`). Sem grant. Quatro jobs do `pg_cron`: follow-up a cada 30 minutos, agenda a cada 30 (defasada 15), transcrição a cada 10, varredura a cada 3.

## Revisão (achados do revisor)

**Corrigido**

- **Fila reservada que não volta** (importante). Duas camadas. (a) Lote: `agente.followups_devidos` reserva no máximo `parametro.agente_proativos_lote_max` (20, zero ou vazio: sem limite) e o que passa fica para a rodada seguinte. (b) Expiração: `privado.liberar_reservas_proativos()` (sem grant, `security definer`, chamada no início de `followups_devidos`) tira `reservada_em` de execução `agendada` da cadência, da falta e do lembrete reservada há mais de `parametro.agente_reserva_expira_minutos` (20, maior que os 5 minutos de uma rodada), sem gastar tentativa. No código, passados 200 s nenhum item novo começa (os adiados ficam reservados, nunca são fechados com `false`, que gastaria uma tentativa) e o cliente Anthropic tem `timeout` 45 s e `maxRetries` 1 (o pior item leva menos que os 100 s que sobram dos 300). `ResumoLote.adiados` conta os adiados. pgTAP 094 (lote de 1, rodadas seguintes, reserva de 30 minutos volta, a de 5 não) e vitest cobrem.
- **"26 semanas" fixo no D+14**. O texto agora usa `{semanas}`, preenchida por `agente_retorno_longo_prazo_semanas`.
- **Promessa sem data** (menor). `followups_devidos` só escolhe `cadencia_a_d14` (promete o retorno) quando há DPP e `ig(dpp, hoje).semanas` é menor que o parâmetro, que é quando `registrar_marco` aceita a data. Sem DPP ou já além da semana vale o novo texto `cadencia_a_d14_sem_data` (rascunho, sem promessa; reserva: `followup_d14`, que já não promete data) e o item não pede a data (`retorno_semanas` nulo). O código também confere o `ok` do `registrar_marco` e loga a recusa. Não abri tarefa humana: o texto sem promessa já resolve e não há função de tarefa neste pacote.
- **Lista de termos de vagas no código** (menor). Os termos moram em `parametro.validador_listas.termos_quantidade_vagas` (migration e seed). A regra só vale para `cadencia_a_d7` e `cadencia_a_d7_sem_dpp`; no lembrete, na falta e na retomada de opções "abriu uma vaga na quinta às 19h" não reprova mais. Sem a lista só o dígito é conferido.
- **I e J no motor legado** (menor). Sem o texto aprovado, a execução agora espera (conta em `aguardando`) em vez de ser cancelada: quando o Leonardo aprovar, a família ainda sem resposta recebe a mensagem. Fica declarado: **com a 0094, o motor n8n também deixa de mandar follow-up a quem tem DPP passada ou está fora da área, até o texto I ou J ser aprovado** (antes recebiam a cadência de pré-reunião, que não serve para quem já teve o bebê).

**Recusado, com motivo**

- **D+7 ligado por padrão e texto de reserva do D+7.** Nenhum texto novo nasce aprovado (CLAUDE.md, aprovação do Leonardo) e não há texto antigo equivalente: uma etapa de cadência sem texto aprovado cancela o silêncio inteiro e a família nunca chegaria ao D+14. Por isso `agente_cadencia_dias` fica `[1,3,14]`; ligar é a edição de dado descrita abaixo, depois de aprovar `cadencia_a_d7` e `cadencia_a_d7_sem_dpp`. O pgTAP 094 fixa a precondição. Pedido aberto.
- **Gatilhos de B, G e H.** B e H dependem de marcos (`decisao_casal`, presente) que `registrar_marco` e `atualizar_lead` não têm; são corpos grandes e de outra frente. Fica o registro: só os textos entram em `mensagem_modelo`, em rascunho, e o pedido continua aberto para a frente do núcleo ou do banco do atendimento.
- **LIMIT em `proativos_agenda_devidos`.** A função (0028, ~220 linhas, três laços) é compartilhada com o n8n e não foi tocada. Na prática sai um lembrete por sessão no dia seguinte e poucas faltas por rodada; o que sobrar por tempo é adiado no código e volta pela expiração (`liberar_reservas_proativos` roda no `followups_devidos` do follow-up, a cada 30 minutos, o que cobre `lembrete_sessao` e `reuniao_falta_remarcar`). Se a agenda crescer, o LIMIT entra numa migration própria.
- **Versão do SDK.** `@anthropic-ai/sdk` 1.6.0 continua sem confirmação de data de publicação (sem rede para `npm view`); conferir antes do deploy.
- Risco que fica: se uma mensagem sair e o `registrar_*` falhar, a reserva expira e o item pode sair de novo; o `pode_enviar` (um conteúdo por dia) é a trava, e o log guarda o id da execução para conferir.

## Decisões

- **Gatilho continua sendo o silêncio da família.** CLAUDE.md (v4.8) proíbe mensagem à família disparada pela DPP. A cadência nasce de `ultima_entrada_em`, como já era. A DPP só escolhe qual texto sai (I: DPP que passou; D+7: o mês) e a data de retorno da nutrição de longo prazo, que é planejamento comercial do pipeline 1 (PRD 6.10, item 3, exceção expressa).
- **Texto do v4 só depois de aprovado.** Nenhum texto novo nasce aprovado. Cada chave nova tem a chave antiga como reserva (A: D+1, D+3 reunião, D+14; E: abertura), então a cadência de hoje (três dias, motor n8n incluído) não muda até o Leonardo aprovar. I e J não têm reserva de propósito. O banco também grava `comment on column oportunidade.cadencia_etapa`: com quatro etapas, 3 é o D+7 e 4 é o D+14 (nada em `src` lê a coluna).
- **O depoimento do treinamento não entrou no repositório**, nem em texto, seed ou teste (os testes usam uma frase fictícia). A prova social lê `parametro.agente_depoimentos_aprovados`.
- **Gravação da mensagem.** `registrar_followup`, `registrar_lembrete` e `fechar_consulta` já inserem a linha em `mensagem`; por isso os proativos pedem `registrarMensagem: false` a `enviarComoIsadora`, que só envia. Sem isso a mensagem seria gravada duas vezes. A memória do agente é sincronizada aqui, com o papel `followup`, como o n8n fazia.
- **O proativo nunca transfere.** Falha ou recusa do modelo: o item fecha como "não saiu", volta uma vez e depois vira tarefa do comercial com o texto aprovado (regra do banco). O caminho "IA fora do ar" que transfere é só do atendimento (núcleo).
- **Sem Cloud API na agenda.** Como no n8n, os envios da agenda (lembrete, falta, devolutiva) vão sempre pelo envio do núcleo; só o follow-up da cadência tem o caminho do modelo aprovado.

## Parcial e pendências

- **Cadências B, G e H só têm os textos.** Faltam os gatilhos: B depende de um marco "decisão do casal" que não existe em `registrar_marco` e `atualizar_lead` (corpos grandes e compartilhados, não mexi); G tem o primeiro toque como texto e o retorno às 26 semanas já é a tarefa de retorno combinado (`retorno_combinado`, humana); H depende de a Isadora perceber que quem escreve não é a gestante. Os textos entram como `mensagem_modelo` para o núcleo e o prompt usarem na conversa.
- **Texto I ("Parabéns!") é sensível:** pode chegar a quem perdeu o bebê. Fica em rascunho; revisão da Edilaine antes de aprovar [confirmar: Edilaine e Leonardo].
- Confirmar com o Leonardo: o D+1 diz "já reservo um horário com a Edilaine" e o B/D+1 promete "resumo" do que a enfermeira faz; o texto "quantos dias" (sem preço, para não cair na regra do PDF antes do valor).
- ~~**Risco de produção: item reservado e função morta.**~~ Resolvido na revisão (lote, expiração e orçamento de tempo, ver acima). Texto original: **item reservado e função morta.** `followups_devidos` e `proativos_agenda_devidos` marcam `reservada_em` e não servem o item de novo. Se a função do app for encerrada no meio de uma rodada (`maxDuration` de 300 s, queda), os itens ainda não fechados ficam presos. O orquestrador fecha cada item mesmo com falha, mas não há expiração de reserva no banco: uma migration futura pode devolver a `agendada` o que está reservado há mais de X minutos. Uma rodada tem poucos itens por vez na prática (a cadência é lenta e o banco só devolve o que passou de 1, 3, 7 ou 14 dias).
- ~~`depoimentos_aprovados` não está na lista de chaves restritas.~~ Resolvido na revisão de segurança: o parâmetro passou a se chamar `agente_depoimentos_aprovados` (o prefixo `agente_` já é restrito), ver `docs/sessoes/r7-nucleo.md`.
- **Ligar na prática** (nada disso foi feito aqui): `parametro.agente_rota_proativos` e `agente_rota_varredura` com as URLs; `select vault.create_secret('<mesmo valor de CRON_SECRET>', 'agente_rotas_segredo')`; `CRON_SECRET` no servidor; `agente_motor = 'nativo'` e os agendamentos do n8n desligados.
- Modelo da Meta para os textos novos (D+3 prova social, D+7, D+14 do v4, E, I, J): só existem modelos aprovados para as chaves antigas (`infra_seed.sql`). Com `whatsapp_canal_agente = cloud_api`, uma etapa cujo texto-base é uma chave nova sem modelo aprovado não sai fora da janela (por segurança). Com `uazapi` (padrão atual, O-18) a janela não se aplica.

## Arquivos compartilhados que toquei (menor mudança, em bloco próprio)

- `src/modules/isadora/envio.ts`: campo opcional `registrarMensagem` em `EnvioDaIsadora` (o núcleo precisa respeitá-lo em `enviarComoIsadora`).
- `src/modules/isadora/agenda/index.ts`: pontos de encaixe `sincronizarSessoes` e `buscarTranscricoesGoogle` (e o tipo `ResumoRodadaAgenda`), a frente de agenda os implementa.
- `package.json` e `pnpm-lock.yaml`: `@anthropic-ai/sdk` 1.6.0 (o núcleo também vai adicionar).
- `next.config.ts`: `outputFileTracingIncludes` da rota (o prompt `.md` precisa ir no pacote da função).
- `supabase/seed.sql`: `agente_cadencia_dias` e `palavras_evitadas`.
- `n8n/prompts/isadora-followup.md`: regra 13 (depoimento exato, nunca número de vagas) e nota da v4.9. O n8n continua usando o arquivo; nenhum teste do n8n mudou.

## Como testar

```bash
pnpm vitest run src/modules/isadora/proativos src/app/api/agente/proativos   # 62 testes, com dublês (vitest 5 de 5.0.1)
pnpm typecheck && pnpm lint
node --test n8n/*.test.mjs
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-54403 PGPORT=54403 LC_ALL=C
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
P=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0
PERL5LIB=$P/blib/lib $P/blib/script/pg_prove --host 127.0.0.1 --port 54403 --dbname kraamzorg --username postgres \
  supabase/tests/000_harness.sql supabase/tests/094_proativos_nativo.sql supabase/tests/013_agente_parte1.sql \
  supabase/tests/014_agente_parte2.sql supabase/tests/028_agenda_isadora.sql supabase/tests/075_agenda_dia_seguinte_nutricao.sql
supabase/sem-docker/scripts/parar.sh
```

Contagens da última rodada: 094 com 114 testes, 013, 014, 028, 075, 079 e 007 verdes. O `014` falhou uma vez (teste 93) logo depois de o `pg_cron` real do banco local criar uma execução `followup_d1` sobre o seed; nas 56 repetições seguintes passou, e não tem relação com a 0094.

Rodando a suíte pgTAP inteira (76 arquivos) o `007_permissoes.sql` falhou uma vez no teste 1575 ("comercial vê só a própria tarefa", 8 no lugar de 1): eram sete tarefas `agendar_sessao` que o `pg_cron` real do banco local (`processar_automacoes`, a cada 5 minutos) criou sobre o seed às 08:55. Apagadas essas sete linhas, o 007 passou inteiro (1689 testes). Não tem relação com a 0094. Rode a suíte logo depois do `resetar.sh` ou com o `pg_cron` parado.
