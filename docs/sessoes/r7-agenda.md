# R7 (agenda): a Agenda da Isadora no servidor do app

Frente de agenda do motor nativo (PRD v4.9, D-31 a D-34, 11.14 e 11.15; treinamento v4, capítulo 5). Branch `r7-agenda`, a partir de `r7-isadora-nativa`. Migrations 0093a e 0093b (não aplicadas em nenhum ambiente remoto).

## O que foi feito

Módulo `src/modules/isadora/agenda/`:

- `index.ts`: `executarAgenda(entrada, deps?)`, o ponto de encaixe do contrato. Anda o mesmo grafo do fluxo 4 do n8n (`n8n/src/fluxo-4-agenda-isadora.mjs`) chamando as **mesmas funções puras importadas** de `n8n/src/code/agenda-fluxo4.js`, `agenda.js`, `agenda-equipe.js` e `transcricao-google.js`; nada de lógica reescrita. Operações: `consultar` (sugerir e conferir), `agendar`, `remarcar`, `cancelar`, `consultar_equipe`, `conferir_evento`, `abrir_consulta_horario`. Reexporta `executarAgendaEquipe`, `sincronizarSessoes` e `buscarTranscricoesGoogle`.
- `google.ts`: cliente do Google por `fetch`, sem dependência nova. OAuth com refresh token (token em memória, renovado um minuto antes de vencer e uma vez em 401), `freeBusy` numa chamada só para todos os calendários (calendário sem acesso é falha, nunca "livre"), `events.insert` com `conferenceDataVersion=1`, `createRequest` hangoutsMeet e `sendUpdates=all`, `events.get`, `events.patch` para mover, `events.delete` (204 sem corpo) e Drive `files.export`. Nenhuma função lança: falha volta como `{ error, httpCode }`, o formato que o nó do n8n entregava, então 404 e 410 continuam valendo "evento apagado". Modo simulado (`GOOGLE_AGENDA_SIMULADA=1`, só em homologação) chama direto o calendário de teste existente; fora de homologação a agenda recusa e age como Google fora do ar.
- `equipe.ts`: entrada C (tela "Agenda da Edilaine"): `horarios`, `marcar`, `desfazer`, mesmo formato de resposta do webhook.
- `proativos.ts`: `sincronizarSessoes()` (entrada B) e `buscarTranscricoesGoogle()` (entrada D).
- `motor.ts`: lê `agente_motor` por `agente.parametros_agenda().motor` (guarda 30 s; falha vale `n8n`).
- `contexto.ts`: dependências injetáveis (banco, envio, Google, relógio) e os adaptadores que reproduzem o formato dos nós do n8n (`{ resultado }` ou `{ error }`; argumentos jsonb como texto).
- `src/modules/crm/sessao-venda/agenda-edilaine.ts`: com `agente_motor = 'nativo'` e `GOOGLE_*` configurado, a tela chama o módulo direto; com `n8n` segue o webhook como estava.

Regras do treinamento v4 garantidas em código ou no banco, nunca só no prompt: só do dia seguinte em diante e nunca antes das 09h (`agenda_antecedencia_dias`, `agenda_hora_minima`); bloco do parâmetro (30 minutos); duas opções em dias ou turnos diferentes; opção vale só no dia em que foi sugerida (o banco devolve `expirada`); tripla consulta (sugerir, conferir, antes de criar); nunca confirma sem evento criado, conferido (id, link do Meet, início e fim) e gravado; compensação (evento apagado se o banco falhar); só move ou apaga o evento cujo id vem do banco e tem o prefixo `kraam`; título do evento do parâmetro, sem nome da família (C-47); parceiro só no convite se a família deu o e-mail.

**Pedido para o mesmo dia.** A Isadora não marca. `consultar_equipe` com `tipo = 'mesmo_dia'`, ou uma consulta de horário cuja preferência é só "hoje", abre a consulta `mesmo_dia` (destino coordenação clínica, tarefa de prioridade alta), o servidor avisa a coordenadora no WhatsApp dela na hora (telefone e texto vêm do banco) e a resposta ao modelo traz `estado: "aberta"` com a instrução "diga que vai ver com ela". Sem chamar o Google, sem oferecer horário. `tipo = 'sem_horario'` é aceito e vira `abrir_consulta_horario`.

## Migrations

- `0093a_consulta_mesmo_dia_enum.sql`: `add value 'mesmo_dia'` em `tipo_consulta_equipe` (sozinho no arquivo).
- `0093b_consulta_mesmo_dia.sql`: textos em `mensagem_modelo` (rascunho): `coordenacao_mesmo_dia`, `instrucao_mesmo_dia`, `agenda_pergunta_horario`, `agenda_pergunta_reuniao_equipe`, `agenda_pergunta_mesmo_dia`; `agente.registrar_consulta_equipe` aceita `mesmo_dia` e devolve `aviso_coordenacao`; `agente.parametros_agenda` devolve `motor` e `textos`. Nenhuma função nova (a trava da 0028 e as listas dos testes 013, 014 e 028 não mudam). Por que não reaproveitei `horario_edilaine`: enquanto aberta, ela faz os proativos consultarem a agenda e oferecerem horário a partir de amanhã, o contrário do pedido.
- pgTAP novo: `supabase/tests/093_consulta_mesmo_dia.sql` (31 testes).
- `src/lib/db/types.ts`: o novo valor do enum, à mão (regerar com `supabase gen types` quando houver Docker).

## Decisões

- Orquestrador sequencial em TypeScript em vez de port nó a nó: o grafo do n8n é uma máquina de estados cujas transições já estão em `rota`, `proximo` e `saida`; o código só segue esses campos e tem teto de passos.
- A lacuna dos textos (`textosSistema.agenda` do n8n) foi para o banco (`mensagem_modelo`), lida por `parametros_agenda`. Nenhum texto no código.
- Aviso à coordenadora no pedido de mesmo dia sem nome da família (o treinamento v4 pede o nome; a regra do sistema sobre nome de paciente e o texto do aviso de reunião marcada, 0075, ficam sem nome; a ficha vai no link). Divergência para a Edilaine decidir.
- Simulado chama o calendário de teste em memória, não a própria rota HTTP: mesma instância das rotas de controle. Não há Drive simulado (a transcrição nunca chega em homologação).

## Correções da revisão

- Mesmo dia por `consultar`: só vale quando "hoje" é o único critério de data (período junto é aceito: "hoje à tarde"). Dia da semana, "semana que vem", outra data ou palavra de negação ("hoje não posso, sexta à tarde", "hoje ou sexta", "hoje não dá, qualquer outro dia") seguem a consulta normal; se for mesmo um pedido para hoje, o modelo abre `consultar_equipe` com `mesmo_dia`.
- `registrar_consulta_equipe` (0093b, ainda não aplicada, editada no próprio arquivo): o ramo duplicado também devolve `instrucao_agente`; a família que insiste no mesmo dia recebe a mesma orientação (não oferecer horário). pgTAP 093 passa a ter 32 testes.
- Compensação: antes de apagar o evento, relê `reuniao_da_conversa`; se a reunião já aponta para esse `evento_id` (outro pedido da mesma opção o gravou depois do 409), o evento fica.
- Aviso do mesmo dia: uma segunda tentativa se o envio falhar.

Recusado: reenviar o aviso à coordenadora quando a família insiste no mesmo dia. A regra "uma consulta de mesmo dia por conversa por dia" existe para a coordenadora não receber o mesmo aviso a cada mensagem; sem coluna para saber se o primeiro aviso saiu, o reenvio viraria spam. Se o WhatsApp estiver fora do ar nas duas tentativas, a coordenadora ainda tem a tarefa de prioridade alta e o grupo. Marcar o aviso como enviado no banco exigiria função nova do schema agente (trava da 0028, grants), fora do escopo desta frente.

## O que ficou de fora e não foi verificado

- O OAuth e o Drive nunca rodaram contra o Google de verdade (nenhuma chamada real foi feita, por regra). O cliente foi provado contra um `fetch` falso que imita a API documentada e contra o calendário simulado.
- Não confirmado na documentação: se `calendar.freebusy` cobre calendários secundários, e quais escopos `events.get`, `patch` e `delete` aceitam (só `insert` e `freebusy.query` foram conferidos).
- O Drive não tem simulado: em homologação simulada a transcrição nunca chega.

## Pendências

Do núcleo (`banco.ts`, `uazapi.ts`, `envio.ts`):

- `bancoAgente().chamar` deve passar os argumentos posicionais como recebe. Os argumentos jsonb já chegam como texto (`JSON.stringify`), como o n8n mandava: não serializar de novo.
- `envioWhatsApp().texto` precisa aceitar JID de grupo e telefone só com dígitos, sem `agente.pode_enviar` e sem quebrar em partes: são avisos internos (grupo e coordenadora).
- O seed de `parametro.agente_motor` é do núcleo; ausente, vale `n8n`. `motor.ts` pode ser reaproveitado pelo núcleo para decidir o dono do webhook.

Dos proativos e do prompt:

- A rota de proativos chamada pelo `pg_cron` deve chamar `sincronizarSessoes()` a cada 30 minutos e `buscarTranscricoesGoogle()` no intervalo do parâmetro.
- A ferramenta `consultar_equipe` do modelo precisa expor `tipo: mesmo_dia` e `sem_horario` (o contrato já os declara). O modelo precisa tratar `estado: "aberta"` junto com `instrucao` (o pedido de mesmo dia devolve isso, como `consultar_equipe` já devolvia).

Migrations e arquivos compartilhados:

- A 0093b substitui por inteiro `agente.parametros_agenda` e `agente.registrar_consulta_equipe`. Se a 0092 (núcleo) mexer em qualquer uma das duas, a 0093b vence e precisa ser mesclada à mão.
- Arquivos compartilhados tocados, cada um com a menor mudança: `.env.example` (bloco `GOOGLE_*` no fim), `src/lib/db/types.ts` (novo valor do enum, à mão) e `src/modules/crm/sessao-venda/agenda-edilaine.ts`. `package.json`, `contratos.ts`, PRD e os testes 013, 014, 028 e 007 não foram alterados.
- `agendaConectada()` passa a valer verdadeiro com o Google configurado, mesmo que o motor seja `n8n` e não haja webhook: a tela aparece como conectada e depois mostra `nao_conectada`. Inconsistência conhecida.
- `src/modules/configuracoes/nomes-mensagens.ts` não tem rótulo para as cinco chaves novas (a tela usa o nome montado da chave).
- PRD, capítulo 22 (`[confirmar]`), não editado por ser arquivo compartilhado: registrar C-47 (título do evento sem nome, já descrito) e o novo item abaixo.

Para a Edilaine e o Leonardo decidirem:

- [confirmar] O aviso do pedido de mesmo dia à coordenadora vai sem o nome da família (o treinamento v4 pede o nome). Os cinco textos novos de `mensagem_modelo` nascem em rascunho e precisam de aprovação.

Teste que já falhava antes: pgTAP `007_permissoes.sql`, teste 1575 ("comercial vê só a própria tarefa", tem 8, esperava 1), falha também sem as migrations 0093 (conferido recriando o banco sem elas). Não é desta frente.

## Como testar

```bash
pnpm vitest run src/modules/isadora/agenda src/modules/crm/sessao-venda
node --test n8n/*.test.mjs
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-54402 PGPORT=54402 LC_ALL=C
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
P=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0
PERL5LIB=$P/blib/lib $P/blib/script/pg_prove --host 127.0.0.1 --port 54402 --dbname kraamzorg --username postgres \
  supabase/tests/000_harness.sql supabase/tests/093_consulta_mesmo_dia.sql supabase/tests/028_agenda_isadora.sql
supabase/sem-docker/scripts/parar.sh
```

Em homologação, `GOOGLE_AGENDA_SIMULADA=1` com `NEXT_PUBLIC_APP_ENV=homologacao` usa o calendário de teste (`/api/teste/uazapi/agenda`); `GOOGLE_CALENDAR_ID` fica vazio (vale `calendario-simulado`).

## Como gerar o refresh token (escopos mínimos)

Conferido na documentação oficial do Google em 21/11/2026:

- Escopos: <https://developers.google.com/identity/protocols/oauth2/scopes> lista `calendar.events` ("View and edit events on all your calendars"), `calendar.freebusy` ("View your availability in your calendars") e `drive.meet.readonly` ("See and download your Google Drive files that were created or edited by Google Meet"). [R8] Mais `meetings.space.settings` (não sensível, "Edit and see the settings for all of your Google Meet calls"): liga a transcrição automática na sala do Meet que o Calendar cria (`PATCH meet.googleapis.com/v2/spaces/{id}`, `config.artifactConfig.transcriptionConfig.autoTranscriptionGeneration = ON`; só o organizador pode).
- Quem aceita qual: `freebusy.query` aceita `calendar.freebusy` (<https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query>); `events.insert` aceita `calendar.events` (<https://developers.google.com/workspace/calendar/api/v3/reference/events/insert>), e `conferenceDataVersion=1` é o que faz o Google criar o Meet pelo `createRequest`; `files.export` aceita `drive.meet.readonly` e limita o conteúdo exportado a 10 MB (<https://developers.google.com/workspace/drive/api/reference/rest/v3/files/export>). Para `events.get`, `patch` e `delete`, conferir na referência de cada método que `calendar.events` basta.
- Fluxo do refresh token: `access_type=offline` e `prompt=consent` na autorização; troca do código em `https://oauth2.googleapis.com/token` (<https://developers.google.com/identity/protocols/oauth2/web-server>).
- Validade: projeto externo com publicação em "Testing" recebe refresh token que vence em 7 dias; token sem uso por seis meses também deixa de valer; revogar o acesso invalida (<https://developers.google.com/identity/protocols/oauth2>). Por isso o app de consentimento deve estar em "In production" (ou ser interno do Workspace da Kraamzorg).
- Não confirmado na documentação lida: se `calendar.freebusy` cobre calendários secundários além do principal da conta. O cliente trata calendário sem acesso como falha (nunca como livre), então o erro aparece como "Google fora do ar" em vez de horário errado. Conferir em homologação com o calendário de ocupação real.

Passo a passo (feito por quem é dono da conta Google da coordenadora, nunca por agente):

1. No Google Cloud, crie um projeto da Kraamzorg e ative as APIs Google Calendar e Google Drive.
2. Tela de consentimento OAuth: tipo interno se a conta for Google Workspace da Kraamzorg; senão externo e **publique em produção**. Adicione só os quatro escopos acima.
3. Credenciais: ID do cliente OAuth do tipo "Aplicativo da Web" com URI de redirecionamento `https://developers.google.com/oauthplayground`. Guarde `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` no cofre.
4. Em <https://developers.google.com/oauthplayground>, engrenagem, "Use your own OAuth credentials", cole o ID e o segredo. Em "Step 1" informe os quatro escopos, autorize **com a conta da coordenadora** (a dona da agenda) e, em "Step 2", troque o código. O playground já pede `access_type=offline`. Copie o refresh token para `GOOGLE_REFRESH_TOKEN` (cofre; nunca em chat, código, teste ou commit).
5. `GOOGLE_CALENDAR_ID`: o e-mail da conta da coordenadora (agenda principal). Outras agendas dela que bloqueiam horário entram em `GOOGLE_CALENDAR_IDS_OCUPACAO`, separadas por vírgula.
6. Configure as variáveis no servidor (Vercel), nunca como `NEXT_PUBLIC_*`. Defina `parametro.agente_motor = 'nativo'` só depois de a homologação passar.
7. Para revogar: conta Google da coordenadora, Segurança, Acesso de terceiros.
