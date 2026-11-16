# Agenda Google: Isadora agendando na agenda da Edilaine com Google Meet

Branch `agenda-google`, a partir de `drop/redesenho-camila-v2` (2c509f9). Sessão de 27/10/2026.

## Decisão

O pedido original falava em OAuth dentro do app, com o token no servidor e uma tela em Configurações. O PRD trava o contrário (T-11, D-19, 11.14, 14): a credencial do Google mora só no n8n, no fluxo 4, e o app nunca chama o Google. Em 27/10 o Gabriel escolheu seguir o PRD (opção A):

- credencial do Google só no n8n, sem OAuth nem tela nova no app;
- a Edilaine controla a semana direto no Google Agenda dela: há uma faixa base de atendimento e ela bloqueia ali o que estiver ocupado. A Isadora respeita os bloqueios pela consulta de ocupado e livre.

## O que já existia (nada a codar)

- **Fluxo 4, Agenda da Isadora** (`n8n/src/fluxo-4-agenda-isadora.mjs`): consulta ocupado e livre, sugere 2 opções de 30 minutos, confere de novo na escolha e antes de criar, cria o evento com Google Meet e convite por e-mail, move e apaga só os eventos que ela criou, e sincroniza a cada 30 minutos (evento movido ou apagado pela Edilaine atualiza a sessão).
- **Banco** (migration 0028): `agente.registrar_reuniao` grava a `sessao_venda` com `link_reuniao` (o Meet) e `evento_calendar_id`, move o P1 para `sessao_venda_agendada` e agenda o lembrete da véspera. Um gatilho impede o app de trocar o link de reunião marcada pela Isadora.
- **Tela de Sessões de venda**: o detalhe da sessão (`src/app/(app)/sessoes-venda/[id]/page.tsx`) já mostra o botão "Abrir o link da reunião" quando há link e a sessão está agendada. Vale também para o Meet que a Isadora gravou.
- **Sem agenda livre**: não existe estado "solicitação de reunião". O equivalente é a consulta `horario_edilaine` (aviso ao grupo e tarefa `responder_consulta_isadora`), mais a tarefa `agendar_sessao` da automação `sessao_sem_agenda` quando a consulta ao Google falha. O fluxo 4 reconsulta a cada 30 minutos e oferece horário quando aparecer.

## O que esta sessão fez

1. `supabase/migrations/0049_agenda_faixas_base.sql`: grava em `parametro.agenda_faixas` a faixa base de segunda a sexta, das 9h às 12h e das 14h às 18h. Sem faixa, `agente.parametros_agenda` devolve `configurada` falso e a Isadora nunca oferece horário. A migration só preenche quando a faixa está vazia ou ausente e nunca sobrescreve uma faixa já cadastrada. **Escrita e não aplicada**: aguarda a revisão do Gabriel. A faixa ainda precisa ser confirmada pela Edilaine (C-20).
2. PRD 22: as linhas T-11 e C-20 registram a decisão de 27/10.
3. Este passo a passo.

## Passo a passo para o Gabriel

Nenhum segredo passa pelo chat nem entra no repositório. O ID e o segredo do cliente vão direto para a tela de credenciais do n8n. **Não vão para a Vercel**, porque o app não fala com o Google.

### 1. Projeto no Google Cloud (uns 10 minutos)

1. Abra https://console.cloud.google.com com a conta administrativa da Kraamzorg (a da Edilaine).
2. No topo, clique no seletor de projeto, depois em **Novo projeto**. Nome: `Kraamzorg OS`. Crie e selecione o projeto.
3. Menu **APIs e serviços**, depois **Biblioteca**. Procure **Google Calendar API** e clique em **Ativar**.

### 2. Tela de consentimento

1. Menu **APIs e serviços**, depois **Tela de permissão OAuth** (em algumas contas aparece como **Google Auth Platform**). Clique em **Começar**.
2. Nome do app: `Kraamzorg Isadora`. E-mail de suporte: o e-mail administrativo.
3. Público:
   - se a conta é **Google Workspace** (domínio próprio), escolha **Interno**. É o melhor caso: não precisa de verificação do Google;
   - se é **Gmail comum**, escolha **Externo**. Depois de criar, abra **Público** e clique em **Publicar app** (status "Em produção"). **Não deixe em "Teste"**: nesse modo o Google derruba a autorização a cada 7 dias e a Isadora para de agendar sem aviso. Com o app publicado e não verificado, o login mostra "O Google não verificou este app". Para uso só da própria conta, isso é esperado: clique em **Avançado** e depois em **Acessar Kraamzorg Isadora**.
4. Dados de contato: o mesmo e-mail. Conclua.

### 3. Credencial OAuth (ID e segredo do cliente)

1. Antes, abra o n8n de homologação: **Credentials**, **Add credential**, **Google Calendar OAuth2 API**. Copie a **OAuth Redirect URL** que a tela mostra (algo como `https://<seu-n8n>/rest/oauth2-credential/callback`). Deixe a aba aberta.
2. De volta ao Google Cloud: **APIs e serviços**, **Credenciais**, **Criar credenciais**, **ID do cliente OAuth**.
3. Tipo: **Aplicativo da Web**. Nome: `n8n Kraamzorg`.
4. Em **URIs de redirecionamento autorizados**, cole a URL copiada do n8n. Clique em **Criar**.
5. O Google mostra o **ID do cliente** e a **Chave secreta do cliente**. Cole os dois direto na credencial aberta no n8n. Guarde uma cópia no cofre da Kraamzorg. Não mande no chat.

### 4. Autorização da Edilaine (no n8n)

1. Na credencial do n8n, nome exato: `Google Calendar Kraamzorg`.
2. Clique em **Sign in with Google**. Quem entra é a conta administrativa da Edilaine: ela mesma, ou você com a senha do guia de acessos e com o aval dela. Aceite o acesso à agenda.
3. Salve. A credencial fica verde. Anote o **id** dela (o final da URL, `.../credentials/<id>`).

Sobre o escopo: a credencial padrão do n8n pede acesso à agenda e aos eventos da conta, e não dá para reduzir isso pela interface do n8n. A trava fica no fluxo 4: ele lê só ocupado e livre dos outros eventos e só move ou apaga os eventos que a própria Isadora criou, com o id vindo do banco (PRD 11.14).

### 5. Config do build e importação do fluxo 4

No config de homologação, que fica fora do repositório (`n8n/IMPORTAR.md`, seção 2):

- `credenciais.googleCalendar`: `{ "id": "<id anotado>", "name": "Google Calendar Kraamzorg" }`;
- `agenda.calendarId`: **o e-mail da conta administrativa da Edilaine**. A agenda principal de uma conta Google tem o próprio e-mail como id, e o nó do n8n exige esse formato (não aceita `primary`). Os eventos da Isadora e os bloqueios da Edilaine ficam na mesma agenda, então a consulta de ocupado e livre já enxerga tudo;
- `agenda.calendarIdsOcupacao`: `[]`, a não ser que a Edilaine use outra agenda para compromissos pessoais. Nesse caso, ponha o id dessa outra agenda; ela também precisa estar compartilhada com a conta administrativa;
- `homologacao.agendaSimulada`: `false`.

Depois, siga `n8n/IMPORTAR.md`: build, importar ou reimportar o fluxo 4 (vincule a credencial aos nós do Google Calendar se a interface pedir), rebuild e reimportação do fluxo 3 se o id do fluxo 4 mudou, e ativação do fluxo 4.

### 6. Banco de homologação

1. Revise e aplique a 0049: `supabase db push` contra homologação.
2. Opcional, por SQL e com revisão do Leonardo (parâmetro restrito, PRD v4.5): `agenda_condutora_perfil_id` com o id do perfil da Edilaine, para ela aparecer como condutora das sessões marcadas pela Isadora. Sem isso, a sessão fica sem condutora e o resto funciona.

### 7. Teste de fumaça

1. Com o número de teste na `agente_whitelist`, peça à Isadora para marcar a conversa com a Edilaine.
2. Ela deve oferecer 2 horários dentro da faixa base que **não** colidam com nada da agenda da Edilaine. Crie um bloqueio no Google Agenda num desses horários e peça de novo: ele não pode voltar.
3. Escolha um horário e dê um e-mail de teste. Confira:
   - o evento aparece na agenda com Google Meet, título "Reunião inicial Kraamzorg" (sem nome da família) e o convite chega ao e-mail de teste;
   - a Isadora só confirma depois de o evento existir;
   - em Sessões de venda, a sessão aparece agendada, e o detalhe mostra "Abrir o link da reunião" com o Meet.
4. Mova o evento no Google Agenda. Em até 30 minutos a sessão se atualiza. Apague o evento: a sessão é cancelada e nasce a tarefa para a Edilaine.
5. Bloqueie a semana inteira na agenda e peça horário: a Isadora diz que vai confirmar com a equipe e abre a consulta `horario_edilaine` (a "solicitação de reunião").

## O que ficou de fora

- OAuth no app, tela de conexão em Configurações, botão "conectar Google" e agendamento com Meet pela tela de Sessões de venda. Ficaram fora por decisão (PRD T-11). A equipe continua marcando à mão pela tela "Nova sessão", colando o link.
- A Edilaine não edita a faixa base pela tela: `agenda_*` é restrito (PRD v4.5). Ela controla a semana bloqueando horários no Google Agenda. Mudar a faixa base é SQL ou migration, com revisão.
- Produção: só depois do aceite em homologação, com o mesmo passo a passo e um config de produção.

## Pendências novas

- Edilaine confirma a faixa base (seg a sex, 9h às 12h e 14h às 18h), a antecedência de 24 horas e se usa uma segunda agenda pessoal (C-20).
- Gabriel: passos 1 a 6 acima. O teste de fumaça (7) prova a credencial; importar sem erro não prova.

## Verificação desta sessão

- A 0049 rodou num Postgres 16 local mínimo (só a tabela `parametro`): com a faixa vazia preenche, com uma faixa já cadastrada mantém, e sem a linha insere. O banco local completo (`supabase/sem-docker`) não sobe nesta máquina porque falta a extensão `pg_cron` no Postgres do Homebrew, então `supabase test db` não rodou aqui. O seed de desenvolvimento volta a faixa para vazia depois das migrations, de propósito (os testes do agente preparam as próprias faixas).
- `pnpm typecheck`, `pnpm lint` e `pnpm test` não rodaram até o fim: a sessão foi encerrada a pedido do Gabriel para poupar o computador. A sessão não mudou TypeScript nem testes (só SQL e Markdown), então nenhum deles é afetado.

## Para retomar

Branch `agenda-google`, nenhum push. Primeiro item: o Gabriel revisa a 0049 e faz os passos 1 a 6 do passo a passo; depois o teste de fumaça (7).

```bash
git -C ~/Desktop/kraamzorg/.claude/worktrees/local-agenda-google-26c2a2 log --oneline -1 agenda-google
```

## Comandos

```bash
node n8n/build.mjs --env hml --config /caminho/fora-do-repo/config.hml.json --saida /pasta/temporaria/n8n-hml
node --test n8n/build.test.mjs
supabase db push
```
