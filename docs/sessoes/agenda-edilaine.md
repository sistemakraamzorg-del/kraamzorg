# Agenda da Edilaine: tela da equipe para marcar a reunião inicial

Branch `r3-agenda-edilaine`, a partir de `revisao2-homologacao` (a4093c5). Sessão de 30/10/2026.

## Pedido

O Gabriel pediu um lugar no sistema para a equipe ver a agenda da Edilaine e marcar a reunião inicial sem depender da Isadora, que ainda não está atendendo. Quando a Isadora entrar, as duas usam a mesma agenda e a mesma regra.

## Desenho

- **Credencial do Google continua só no n8n, no fluxo 4** (T-11, CLAUDE.md). O pedido sugeria um fluxo irmão; a regra do CLAUDE.md diz "fluxo 4", então a parte da equipe virou a **entrada C do fluxo 4**, num arquivo à parte (`n8n/src/fluxo-4-entrada-equipe.mjs`). A edição no fluxo 4 em si são três linhas (import, chamada e comentário). O Gabriel importa o mesmo fluxo 4 de sempre, sem fluxo novo nem id novo.
- **Webhook com segredo no cabeçalho**: `POST /webhook/<webhooks.agendaEquipe>` com o cabeçalho `X-Kraamzorg-Agenda`, conferido pela credencial Header Auth do n8n. O app chama só do servidor (ação de servidor), nunca do navegador. Três operações:
  - `horarios` (de uma data a outra, no máximo 14 dias): blocos livres pela mesma regra da Isadora (`agenda.js`: `agenda_faixas`, bloco, antecedência, intervalo e ocupado do Google em todos os calendários de ocupação);
  - `marcar` (`pedido_id`, `inicio`, `email`): confere o horário de novo no Google (tem de ser um bloco da faixa, fora da antecedência e livre agora), cria o evento com Meet e convite (título e descrição de `agenda_titulo_evento` e `agenda_descricao_evento`, sem nome da família), confere que voltou com id, Meet e o horário pedido, lê de novo se o Meet atrasou e apaga o evento se o Meet não vier;
  - `desfazer` (`evento_id`): apaga um evento da equipe.
- **Id do evento**: `equipe` + o `pedido_id` (uuid gerado no servidor do app). Repetir o mesmo pedido não cria outro evento. O prefixo é diferente do `kraam` da Isadora, então ela nunca move nem apaga esse evento, e o `desfazer` recusa qualquer id que não seja da equipe.
- **Quem grava a sessão é o app**, pela `api.agendar_sessao_venda` de sempre (comercial ou diretoria, mesmas recusas: freio, não contatar, uma sessão por vez, estágio, condutor). A sessão fica `agendada_por = humano`, com o link do Meet, o lembrete da véspera como tarefa, e a cadência e as opções do dia da Isadora são canceladas como já acontecia. Se o banco recusar, o app chama `desfazer` e o horário volta a ficar livre. **Sem migration nova**: o caminho do banco que a Isadora usa (`agente.registrar_reuniao`) exige conversa e opção oferecida a ela, e não cabe numa marcação da equipe; o caminho humano já existente cobre tudo.
- **O n8n não recebe nada da família** além do e-mail do convite. O e-mail não é gravado no sistema.
- **App**: `src/modules/crm/sessao-venda/agenda-edilaine.ts` (cliente do webhook, só servidor), `acaoMarcarNaAgenda` em `acoes.ts` (papel comercial ou diretoria e AAL2 conferidos antes de chamar o n8n), tela `src/app/(app)/sessoes-venda/agenda/page.tsx` e o formulário `componentes/formulario-agenda-edilaine.tsx`.
- **Tela**: botão "Agenda da Edilaine" no cabeçalho de Sessões de venda e "Ver horários livres" em cada pedido de conversa. Semana navegável (sem voltar antes da semana atual), lista por dia com botões de horário de 44 px em grade de 3 colunas no celular, sem tabela. Ao tocar num horário: família, quem conduz e e-mail do convite; "Marcar e enviar o convite" leva ao detalhe da sessão com "Abrir o link da reunião". A URL leva só datas e ids.
- **Sem n8n configurado** (variáveis ausentes): a tela diz que a agenda ainda não está conectada e oferece "Marcar com o link colado" (Nova sessão). **Modo demonstração**: horários simulados (seg a sex, 9h às 12h e 14h às 18h, 24 horas de antecedência, alguns ocupados fixos) e Meet de mentira, para a tela ser testável.

## O que ficou de fora

- Remarcar e cancelar pelo calendário a reunião marcada pela equipe: a sessão humana segue como hoje (Remarcar na tela, com o link). Mover ou apagar o evento no Google não atualiza a sessão da equipe (a sincronização de 30 minutos só olha as da Isadora). Se for preciso, o próximo passo é gravar `evento_calendar_id` também na sessão humana (migration 0060) e estender a sincronização.
- E-mail do parceiro no convite (a Isadora aceita; a tela pede um e-mail só).
- Busca de família por texto: a lista traz até 300 famílias, sem as com freio ou "não contatar".

## Passos do Gabriel quando o n8n de homologação subir

Nenhum segredo passa pelo chat nem entra no repositório.

1. Gere um segredo longo (por exemplo `openssl rand -hex 32`) e guarde no cofre da Kraamzorg.
2. No n8n de homologação: **Credentials**, **Add credential**, **Header Auth**. Nome exato `Agenda Equipe Kraamzorg`. Name: `X-Kraamzorg-Agenda`. Value: o segredo. Anote o id da credencial (final da URL).
3. No config de homologação (fora do repositório):
   - `credenciais.agendaEquipe`: `{ "id": "<id anotado>", "name": "Agenda Equipe Kraamzorg" }`;
   - `webhooks.agendaEquipe`: um caminho próprio, só letras, dígitos, `-` e `_` (por exemplo `agenda-equipe-` seguido de uns 16 caracteres aleatórios).
4. Build e reimportação do fluxo 4 (`n8n/IMPORTAR.md`, seções 3 e 4). O id do fluxo 4 não muda. Confira que o fluxo 4 está ativo (o webhook só responde com o fluxo ativo).
5. Na Vercel, no ambiente de homologação (Preview ou o projeto de homologação), variáveis de servidor, **nunca** `NEXT_PUBLIC_*`:
   - `AGENDA_EDILAINE_URL` = `https://<seu-n8n>/webhook/<webhooks.agendaEquipe>`;
   - `AGENDA_EDILAINE_SEGREDO` = o segredo do passo 1.
   Redeploy.
6. Teste de fumaça: entre como comercial (com o código do aplicativo de verificação), abra Sessões de venda, **Agenda da Edilaine**. Os horários devem bater com a agenda dela. Bloqueie um horário no Google Agenda e recarregue: ele some. Marque uma família de teste com um e-mail de teste: o evento aparece na agenda com Meet e título "Reunião inicial Kraamzorg", o convite chega e a sessão abre com "Abrir o link da reunião".

Sem os passos 2 a 5, a tela mostra o caminho manual e nada quebra.

## Verificação desta sessão

```bash
node --test n8n/fluxo-4-equipe.test.mjs        # 10 testes da entrada C no simulador
for f in n8n/*.test.mjs; do node --test "$f"; done   # build 407, fluxo 1 33, fluxo 2 58, fluxo 3 152, fluxo 4 40, convite 8: todos verdes
pnpm typecheck
pnpm lint                                      # 0 erros (1 aviso antigo em rotina.test.ts)
pnpm vitest run --maxWorkers=2 src/modules/crm/sessao-venda   # 43 testes
```

O e2e da tela (`tests/e2e/p29-p30-venda/agenda-edilaine.spec.ts`) rodou num servidor próprio na porta 4310 (config temporário), celular 390 px e computador, com `--workers=1`: 4 testes verdes. Cobre marcar com Meet, URL sem nome de família, sem rolagem lateral, acessibilidade sem violação grave e e-mail inválido. Na suíte completa ele roda nos projetos `celular-venda` e `computador-venda`.

`supabase test db` e `pnpm e2e:offline` não rodaram: a sessão não mudou SQL nem o caminho offline.

## Segurança (colinha do Gabriel)

- Controle de acesso e MFA: a ação confere comercial ou diretoria e AAL2 antes de chamar o n8n; o banco confere de novo na `api.agendar_sessao_venda`. A tela redireciona quem não pode marcar.
- Validação de entrada: zod no servidor (uuid, ISO com fuso, e-mail); o n8n valida de novo (operação, período de até 14 dias, e-mail, uuid, prefixo do evento).
- Segredo: só em variável de servidor e na credencial do n8n; o teste prova que o cabeçalho não volta na resposta. HTTPS obrigatório na URL (sem `https://`, a agenda conta como não conectada).
- Privilégio mínimo: o n8n não recebe dado da família além do e-mail; o `desfazer` só apaga eventos com o prefixo da equipe.
- Sem migration, sem SQL aplicado, sem dependência nova. Rate limit: não há, fica como pendência (a tela só é aberta por quem já passou por login e AAL2).
