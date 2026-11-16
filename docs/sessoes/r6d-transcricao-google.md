# R6d: a transcrição do Google Meet chega sozinha

Data: 16/11/2026. Branch `r6d-transcricao-google`, a partir de `r6-ata-revisao2` (PRD v4.8). Migration: `0091_transcricao_google.sql`. Pedido da reunião de 10/11: a Kraamzorg liga a transcrição do Gemini no Google Meet da conta Google Workspace dela e o sistema puxa a transcrição sozinho, sem colar.

A ata é material de trabalho fora do repositório: nenhuma fala e nenhum nome real entram aqui. Os textos de teste e de demonstração são fictícios.

## Como o Google faz (conferido em 16/11/2026)

- Ao fim da reunião com transcrição ligada, o Meet salva a transcrição como **Google Doc no Drive do organizador** (pasta "Google Meet", uma subpasta por reunião) e **anexa o Doc ao evento do Google Agenda**. A transcrição pode ser ligada na hora, por quem organiza (ou coorganiza), ou já na criação do evento, em "Opções da videochamada > Registros da reunião > Transcrever a reunião"; nesse caso ela começa quando quem organiza entra pelo navegador. Português está entre os idiomas aceitos. Planos com transcrição: Business Standard, Business Plus, Enterprise e outros. Fonte: Ajuda do Google Meet, "Usar transcrições com o Google Meet" (https://support.google.com/meet/answer/12849897).
- Os artefatos do Meet vão para o Drive do organizador e a transcrição é um Google Docs. Fonte: Google Meet REST API, "Work with artifacts" (https://developers.google.com/workspace/meet/api/guides/artifacts).
- O evento traz `attachments[]` com `fileId` (o id do arquivo no Drive), `title` e `mimeType`; no máximo 25 anexos por evento. Fonte: Google Calendar API, recurso Events (https://developers.google.com/workspace/calendar/api/v3/reference/events).
- O texto sai por `GET https://www.googleapis.com/drive/v3/files/{fileId}/export?mimeType=text/plain`, até 10 MB. Um dos escopos aceitos é `https://www.googleapis.com/auth/drive.meet.readonly`. Fonte: Drive API, `files.export` (https://developers.google.com/workspace/drive/api/reference/rest/v3/files/export).
- `drive.meet.readonly` é só leitura dos arquivos criados ou editados pelo Google Meet: é o menor escopo que lê a transcrição (`drive.file` só alcança arquivo que o próprio app abriu ou criou). O Google o classifica como restrito. Fonte: Drive API, "Choose Google Drive API scopes" (https://developers.google.com/workspace/drive/api/guides/api-specific-auth).
- Na credencial "Google Calendar OAuth2 API" do n8n os escopos são fixos (`calendar` e `calendar.events`), mas ela tem a opção **Custom Scopes**, que troca a lista pelo que for escrito ali (código da credencial no repositório do n8n, `GoogleCalendarOAuth2Api.credentials.ts`).

## O que foi feito

### Banco (0091)

- `sessao_venda_gravacao` ganha `transcricao_origem` (`colada`, `arquivo` ou `google`) e `transcricao_google_buscada_em`. Texto guardado antes da 0091 vale como colado.
- Parâmetros: `transcricao_google_ativa` (**falso**) e `transcricao_google` (`intervalo_minutos` 30 entre duas procuras da mesma reunião, `espera_minutos` 15 depois do fim, `janela_dias` 3, `lote` 20 e `termos_titulo` com "Transcrição", "Transcript" e "Transcripción", que reconhecem o anexo pelo título).
- `agente.reunioes_sem_transcricao()`: com o parâmetro ligado, devolve só `tipo`, `reuniao_id` e `evento_id` das sessões de orientação que já acabaram (início mais `agenda_bloco_minutos` mais a espera), dentro da janela, em `agendada` ou `realizada`, **com evento no Google, com consentimento de gravação e sem transcrição**. Marca a procura, então a mesma reunião só volta depois do intervalo. Desligado, lista vazia. Cada procura marcada é um `update` da gravação e gera uma linha do gatilho de auditoria (sem texto): no máximo uma por reunião a cada `intervalo_minutos`, dentro da janela.
- `agente.gravar_transcricao_google(tipo, reuniao_id, evento_id, texto)`: só escreve e devolve `{ok, gravada, motivo}`, nunca o texto. Confere de novo, com a linha travada: parâmetro ligado, evento ainda é o da sessão, estado, consentimento, transcrição ainda vazia (a colada à mão nunca é trocada; repetir a entrega não muda nada), texto não vazio e o limite de `sessao_gravacao.transcricao_max_caracteres`. Grava com origem `google` e apaga o resumo antigo, como a colada. Log `transcricao_google` sem o texto; o gatilho de auditoria já grava a transcrição como "[oculto]" mais HMAC.
- `api.registrar_gravacao_sessao_venda` ganha o argumento `origem` (`colada`, o padrão, ou `arquivo`). A origem só muda quando o texto muda: guardar o formulário com o mesmo texto que veio do Google mantém "google".
- `api.sessao_venda_gravacao` devolve `transcricao_origem` e `transcricao_google_ativa` (ligado **e** a sessão tem evento no Google). O id do evento nunca vai ao app.
- Grants: as duas funções novas só para `n8n_agente`; o app (`authenticated`) não as chama.

### n8n: fluxo 4, entrada D

`n8n/src/fluxo-4-entrada-transcricao.mjs` e `n8n/src/code/transcricao-google.js`, gerados pelo `build.mjs` dentro do fluxo 4 (a credencial do Google mora só nele):

1. Gatilho a cada `config.transcricaoGoogle.verificarACadaMinutos` (padrão 10). O espaçamento real por reunião é o `intervalo_minutos` do parâmetro.
2. `agente.reunioes_sem_transcricao()` e um item por reunião.
3. Lê o evento no Google Agenda pelo id que veio do banco (o mesmo nó das entradas A e B).
4. Acha o anexo: Google Doc com um dos termos do parâmetro no título (o Meet também anexa gravação e anotações do Gemini); com dois, o último. Sem anexo, erro do Google ou evento diferente: para, e a reunião volta à lista no próximo intervalo. **Só a transcrição é puxada.** As "Anotações do Gemini" (o recurso "Fazer anotações para mim") são outro Doc e ficam de fora de propósito: se a Kraamzorg ligar só as anotações, nada chega. É preciso ligar a **transcrição**.
5. Exporta como texto pelo Drive, com a credencial do Google (`predefinedCredentialType`, `googleCalendarOAuth2Api`). Erro do Drive (escopo faltando, sem acesso) não quebra: não grava.
6. `agente.gravar_transcricao_google(...)` com os ids do banco.

Com `homologacao.agendaSimulada` ligado, o export vai à rota de captura (`/agenda/drive/exportar`), sem credencial: nunca sai chamada real ao Drive em homologação simulada. Essa rota não existe no app (o calendário simulado não anexa transcrição, então o passo nunca é alcançado).

### Tela

Sessão de orientação, bloco "Transcrição e resumo" (só quem conduziu e a diretoria, AAL2, como antes):

- Abaixo do campo, de onde veio a transcrição guardada: "Transcrição colada na tela.", "Transcrição lida de um arquivo de texto." ou "Transcrição que chegou sozinha do Google Meet.".
- Com o recurso ligado, a sessão com evento no Google, o consentimento registrado e a transcrição ainda vazia: "A transcrição do Google Meet chega sozinha alguns minutos depois do fim da reunião. Se preferir, cole o texto ou escolha o arquivo."
- O formulário manda a origem (`arquivo` quando o texto veio do botão de arquivo, `colada` quando foi digitado). Textos em `src/modules/crm/sessao-venda/mensagens.ts`.

A extração por IA não é chamada quando a transcrição chega: continua manual e desligada por `transcricao_extracao_ativa` (L-06).

## O que ficou de fora e por quê

- **Consulta pré-natal.** `consulta_prenatal` não guarda evento nem link de reunião (`api.agendar_consulta_prenatal`, 0021, recebe só data e condutor) e é agendada fora do Google pelo sistema, então não há evento para ler. Ponto de ligar: (1) guardar o id do evento na consulta quando ela for marcada com Meet; (2) incluir as consultas em `agente.reunioes_sem_transcricao` com `tipo = 'consulta_prenatal'`; (3) no ramo `tipo` de `agente.gravar_transcricao_google`, que hoje devolve `tipo_nao_coberto`, gravar em `consulta_prenatal_transcricao` com `origem = 'google'` (acrescentar o valor ao `check` da coluna). A consulta é assistencial: o ramo só escreve e não devolve conteúdo, como o da sessão. O pgTAP 013 já proíbe função do schema `agente` de citar a tabela pelo nome; esse teste precisa de uma exceção declarada para essa função quando o ramo for escrito. Falta também decidir o consentimento da transcrição pré-natal ([confirmar: jurídico], já aberto na R6).
- **Sessão marcada pela equipe na "Agenda da Edilaine".** A entrada C cria o evento com Meet, mas `api.agendar_sessao_venda` guarda só o link, não o id do evento. Só as reuniões marcadas pela Isadora (que guardam `evento_calendar_id`) recebem a transcrição sozinhas. Para cobrir as da equipe, guardar o id do evento no agendamento da equipe (pendência).
- **Rota simulada do Drive no app**: não criada (ver acima).
- **Aviso antes do consentimento.** Sem o consentimento registrado não há linha de gravação e a tela não mostra a frase de que a transcrição chega sozinha. É o estado mais comum antes da reunião: quem conduz precisa saber que registrar "Autorizou" é o que deixa a transcrição chegar. A frase só aparece depois de guardar o consentimento.
- **Tipos gerados** (`src/lib/db/types.ts`): não regenerados, a 0091 não foi aplicada em ambiente nenhum. O argumento `origem` vai ao banco só quando é `arquivo`, para "Guardar" seguir funcionando num banco sem a 0091 (texto colado); com arquivo, o banco sem a 0091 recusa. Aplicar a 0091 junto com o deploy.

## Passo a passo para o dono ligar

1. **Kraamzorg, no Google Workspace** (admin.google.com, conta de administrador): conferir que o plano tem transcrição do Meet (Business Standard ou superior) e que as transcrições do Meet estão ligadas nas configurações do Google Meet (vêm ligadas na maioria dos planos, pela Ajuda do Meet citada acima; o caminho exato no Admin console não foi confirmado nesta sessão, provavelmente Apps > Google Workspace > Google Meet, na parte de gravação e transcrição). Se a Kraamzorg quiser que a família aceite antes, ligar o consentimento de transcrição no mesmo lugar.
2. **Kraamzorg, na conta Google da agenda da reunião inicial** (a mesma da credencial do fluxo 4, que organiza os eventos da Isadora): em cada reunião, quem organiza liga "Transcrever a reunião" (na hora, ou deixando marcado nas opções da videochamada do evento). A transcrição vai para o Drive dessa conta e é anexada ao evento. Se o evento estiver numa agenda secundária, conferir na reunião de teste em qual Drive o Doc caiu e se ele aparece anexado ao evento.
3. **Gabriel, no n8n** (credencial "Google Calendar Kraamzorg", tipo Google Calendar OAuth2 API): ligar **Custom Scopes** e escrever os três escopos, separados por espaço:
   `https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/drive.meet.readonly`
   Salvar e **reconectar** a credencial com a conta Google da Kraamzorg (o consentimento novo pede a leitura dos arquivos do Meet). No projeto do Google Cloud dono do cliente OAuth, **ativar a Google Drive API** (cada API precisa estar ligada no projeto antes de ser chamada; https://developers.google.com/workspace/guides/enable-apis) e acrescentar o mesmo escopo na tela de consentimento; o escopo é restrito, e app restrito a usuários da própria organização (tipo "Interno") costuma dispensar a verificação do Google; conferir na tela de consentimento antes de reconectar (não confirmado nesta sessão). Se a versão do n8n não mostrar Custom Scopes, criar uma credencial "Google OAuth2 API" da mesma conta só com `drive.meet.readonly` e apontar `config.transcricaoGoogle.credencial` e `tipoCredencial` para ela (`googleOAuth2Api`).
4. **Gabriel**: aplicar a `0091_transcricao_google.sql` (depois da 0077 e da 0087), gerar o fluxo 4 (`node n8n/build.mjs --env hml`) e importar.
5. **Diretoria**, em Configurações: ligar `transcricao_google_ativa`. Ajustar, se quiser, `transcricao_google` (espera, intervalo, janela e os termos do título se a conta não estiver em português).

### Teste com uma reunião de teste

1. Pela Isadora, em homologação, marcar uma reunião inicial para uma família de teste (o evento nasce com Meet e o id fica na sessão).
2. Na tela da sessão, como quem conduz: registrar "Autorizou" no consentimento. Com o recurso ligado, aparece a frase de que a transcrição chega sozinha.
3. Entrar na reunião pelo navegador como organizador, ligar a transcrição, falar um minuto e encerrar.
4. Em até alguns minutos o Doc aparece anexado ao evento no Google Agenda. Conferir o título (precisa conter um dos `termos_titulo`).
5. Depois da espera e do próximo ciclo do fluxo 4, reabrir a sessão: o texto aparece com "Transcrição que chegou sozinha do Google Meet.".
6. Na execução do n8n, conferir "Transcrição · Gravar": `gravada` verdadeiro. Se parar em "Tem Anexo?", o anexo não veio no evento ou o título não casou; se "Exportar Texto do Doc" der 403, falta o escopo, a Google Drive API não está ativada no projeto do Google Cloud ou a conta da credencial não é a dona do Doc. Se só aparecer o Doc de "Anotações do Gemini", a transcrição não foi ligada na reunião.
7. Sem consentimento registrado, a transcrição não entra (`sem_consentimento`) e o Doc fica só no Drive da Kraamzorg.

## Não verificado

- Nenhuma chamada real ao Google foi feita. Ficam para a reunião de teste: se o nó do Google Agenda do n8n devolve `attachments` no evento (a API devolve o recurso inteiro; o nó repassa a resposta), se Custom Scopes aparece na credencial do n8n 2.40.6 e em qual Drive o Doc cai quando o evento está numa agenda secundária.
- Tela aberta só em teste de componente (jsdom), não em navegador nem em 390 px.

## Pendências

Do Gabriel:

- Revisar e aplicar a 0091. Depois, `pnpm db:types:local` e tirar o `as` do `registrarGravacao` em `src/lib/dados/supabase/venda.ts`.
- Passo a passo acima (credencial, build, importação).
- Arquivos compartilhados tocados: `src/lib/dados/demonstracao/parametros.json`, `src/lib/dados/repositorios.ts`, `src/lib/dados/tipos-venda.ts`, `src/lib/dados/demonstracao/venda.ts`, `src/lib/dados/supabase/venda.ts`, `src/modules/crm/sessao-venda/mensagens.ts`, `supabase/tests/013_agente_parte1.sql` (lista de funções do `n8n_agente`), `n8n/config.example.json` e `n8n/src/fluxo-4-agenda-isadora.mjs`. A 0091 redefine `api.registrar_gravacao_sessao_venda` (agora com 4 argumentos) e `api.sessao_venda_gravacao`: se outra frente mexer nelas, juntar à mão.
- CLAUDE.md diz que a credencial do Google Calendar mora só no fluxo 4: continua verdade, mas ela agora também lê arquivos do Meet no Drive. Vale ajustar a frase do CLAUDE.md (não editado aqui).
- PRD: o commit "R6d: PRD" mexeu só no capítulo 14 e no quadro da v4.8. Ficam desatualizados e pedem a marca [v4.8, R6d]: a fronteira do agente sobre o Google (11.10, "credencial com acesso limitado à agenda" e a lista do que cruza a fronteira), o Apêndice A (o pgTAP 013 confere "exatamente as funções do Apêndice A" e ganhou `reunioes_sem_transcricao` e `gravar_transcricao_google`), 6.8 (os dois parâmetros novos), 6.3 (colunas novas de `sessao_venda_gravacao`), 19.6 (entrada D do fluxo 4) e 21.3 (o n8n passa a ler a transcrição no Drive da Kraamzorg).

Da cliente:

- Ligar a transcrição no Workspace e testar uma reunião (passos 1 e 2).
- [confirmar: Leonardo] guardar o id do evento também na reunião marcada pela equipe, para ela receber a transcrição sozinha.

## Testes

```bash
node --test n8n/build.test.mjs n8n/fluxo-4-transcricao.test.mjs   # e node --test n8n/*.test.mjs
pnpm vitest run src/lib/dados/demonstracao/transcricao-google.test.ts \
  src/lib/dados/supabase/venda-gravacao.test.ts \
  src/modules/crm/sessao-venda/componentes/painel-gravacao.test.tsx
# pgTAP, banco local sem Docker:
# 000_harness, 003, 004, 005, 007, 013, 014, 016, 018, 028, 077, 087 e 091
```

## Migration

| Arquivo                       | O que faz                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0091_transcricao_google.sql` | Colunas `transcricao_origem` e `transcricao_google_buscada_em` em `sessao_venda_gravacao`; parâmetros `transcricao_google_ativa` (falso) e `transcricao_google`; `privado.transcricao_google_ativa`; `agente.reunioes_sem_transcricao` e `agente.gravar_transcricao_google` (só `n8n_agente`); recria `api.registrar_gravacao_sessao_venda` com `origem` e `api.sessao_venda_gravacao` com a origem e o aviso. Escrita, não aplicada em ambiente remoto; pgTAP 091 verde no banco local. |
