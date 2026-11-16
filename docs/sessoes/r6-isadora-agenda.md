# R6, frente F5: Isadora e agenda

Data: 16/11/2026. Branch `r6-isadora-agenda`, a partir de `r6-ata-revisao2` (PRD v4.8).
Origem: Revisão 2 da interface (reunião de 10/11/2026), ações 1, 2, 3, 4 e 11 do plano de ação. Decisões do PRD: D-22 (agenda) e D-23 (destino de quem não avança).

## O que foi feito, por ação

### Ação 1: a Isadora só oferece horário a partir do dia seguinte

- Parâmetro novo `agenda_antecedencia_dias` (padrão 1, mínimo 1). A primeira data que a Isadora pode oferecer é hoje mais esse número de dias, pela data de America/Sao_Paulo. `agenda_antecedencia_horas` fica sem efeito e não é apagado.
- Banco (migration 0075): `privado.agenda_inicio_permitido(inicio, referencia)` é a regra única. `agente.registrar_opcoes_horario` recusa com `antecedencia` qualquer opção para hoje; `privado.agenda_opcao` (usada por `validar_opcao_horario`, pela conferência, por `registrar_reuniao` e pela remarcação) recusa opção com a data do dia em que foi oferecida. Uma trava (`check`) em `parametro` recusa gravar antecedência menor que 1.
- Fluxo 4 (`n8n/src/code/agenda.js`): `horariosLivres` corta pela data, não por horas; `diasDeAntecedencia` trata parâmetro ausente, zero ou inválido como 1; a janela consultada no Google começa à meia-noite do dia seguinte.
- Mesmo dia é exceção feita à mão: a agenda da equipe (`agenda-equipe.js` e a tela "Agenda da Edilaine") deixou de ter antecedência e mostra os horários de hoje que ainda não passaram. Antes ela herdava as 24 horas da Isadora, o que impedia justamente a exceção que a reunião pediu.
- Família que pede "hoje": a ferramenta não devolve opção de hoje. O caminho já existente (`sem_horario`, que abre a consulta `horario_edilaine` sem transferir) avisa a equipe, que marca à mão.

### Ação 2: sessões a partir das 09h00

- Parâmetro novo `agenda_hora_minima` (padrão "09:00"), com trava de formato HH:MM. Nenhuma opção começa antes dessa hora, qualquer que seja a faixa cadastrada, no banco e no fluxo 4. Vale também na agenda da equipe.
- `agente.parametros_agenda()` devolve `antecedencia_dias` e `hora_minima` (e ainda `antecedencia_horas`, para um fluxo antigo não quebrar antes da reimportação).

### Ação 3: aviso no WhatsApp da coordenadora a cada reunião confirmada

- Texto novo `coordenacao_reuniao_agendada` em `mensagem_modelo`, em rascunho: dia, data, hora e link da ficha. Sem nome de família e sem dado clínico.
- Função nova `agente.aviso_coordenacao_reuniao(conversa_id)`: devolve o telefone de `coordenacao_clinica_telefone` e o texto pronto. Telefone vazio ou fora do E.164: devolve telefone nulo, nada sai e nada quebra.
- Fluxo 4: dois nós novos no fechamento ("Aviso à Coordenadora" e "Ler Aviso à Coordenadora"). Depois de reunião criada ou remarcada, o fluxo avisa o grupo como antes, pede o aviso ao banco e o envia ao número dela pelo mesmo nó de envio. O `conversa_id` é o do estado do fluxo, nunca do modelo; o telefone não volta para o modelo. Falha do banco ou do envio não desfaz a reunião.
- O aviso ao grupo (`grupo_reuniao_agendada`) continua.

### Ação 4: Google Agenda, aba de reuniões e botão Reagendar

- Conferido, sem mudança: `agente.registrar_reuniao` só é chamada depois de o evento existir no Google Calendar e grava a `sessao_venda` na mesma operação; a reunião aparece em Reuniões (`/sessoes-venda`) com "marcada pela Isadora".
- Botão "Reagendar" na lista de Reuniões (próximas conversas) e no detalhe da reunião. Ele leva a `/sessoes-venda/agenda/reagendar?sessao=<id>`, que abre a conversa mais recente da família em Conversas. Sem conversa no WhatsApp do sistema, a rota mostra uma tela curta com o caminho da ficha. O botão não move evento nem muda a reunião.
- Só aparece para reunião ainda marcada e nunca com o freio acionado. Funciona nas duas camadas de dados (usa `agente.listarConversas({ familiaId })`, que já existia nas duas).
- Tour de Reuniões: o detalhe "Próximas conversas" explica o Reagendar.

### Ação 11: nutrição como destino padrão, não qualificado só manual

- `agente.registrar_marco`: `sem_interesse` leva o P1 para `nutricao` (antes, `perdido` com motivo `sem_interesse`), cancela os retornos da Isadora e o retorno combinado, e deixa a régua de nutrição. Marco novo `fechou_com_outro` leva para `perdido` com motivo `optou_outro_servico`. Nenhum marco leva a `nao_qualificado`.
- `agente.atualizar_lead` aceita a chave `fechou_com_outro` (vira marco), então a ferramenta `atualizar_ficha` continua sendo a única porta, como o PRD 11.9 descreve. Continuam quinze ferramentas.
- `privado.transicao_permitida`: as transições para `nao_qualificado` deixam de ser automáticas. Só uma pessoa da equipe move para lá.
- Objeção de preço: nada no banco tratava preço como perda; a regra entrou no texto da Isadora (abaixo).

## Texto da Isadora alterado (rascunho, para aprovação do Leonardo)

`n8n/prompts/isadora-system.md`, três frases novas, nenhuma frase existente removida:

1. Seção da reunião, depois de "Se nenhuma opção servir": "A agenda só tem horário a partir do dia seguinte: nunca ofereça nem prometa reunião para o mesmo dia. Se a família pedir para hoje, diga que os horários da Edilaine começam amanhã e ofereça as opções que a ferramenta devolver. Se ela só puder hoje, chame `consultar_horarios_edilaine` com `modo` = `sugerir` e essa `preferencia`; com `sem_horario`, responda como acima, que vai ver com a Edilaine."
2. Fechamento, depois de "use `atualizar_ficha` com `sem_interesse` e encerre": "Se ela contar que fechou com outra empresa ou contratou outra solução, agradeça do mesmo jeito e use `atualizar_ficha` com `fechou_com_outro`."
3. Em seguida: "Achar caro, querer pensar ou deixar para depois não é falta de interesse: nunca registre `sem_interesse` nem `fechou_com_outro` por causa disso."

Descrição da ferramenta `atualizar_ficha` (fluxo 3): a lista de chaves ganhou "fechou_com_outro (só quando a pessoa contar que fechou com outra empresa ou outra solução)".

O filtro de saúde continua antes de tudo no fluxo 3: nenhuma ligação do fluxo 3 mudou, só o texto da descrição de uma ferramenta.

## O que ficou de fora e por quê

- **Aviso à coordenadora no app e no aparelho** (PRD 23.3 cita "os outros canais"): esta frente entregou o WhatsApp. Notificação no app é da frente de notificações.
- **"Explicar o serviço antes de oferecer a reunião"** (C-43): não é ação desta frente e o prompt já manda responder primeiro e convidar depois de qualificar e de enviar a apresentação. Sem mudança.
- **Régua de nutrição automática**: a reunião deixou de fora por ora (risco ao número sem a API oficial).
- **Texto de confirmação "Na véspera eu te lembro por aqui"**: não mexi. Ver a primeira pendência.

## Decisões

- **Remarcação também avisa a coordenadora.** A ata fala em "agendamento confirmado"; uma reunião remarcada pela Isadora muda o horário na agenda dela do mesmo jeito, e sem o aviso ela não fica sabendo. O texto é o mesmo.
- **Função nova para o aviso, em vez de mudar `registrar_reuniao` e `registrar_remarcacao`.** São duas funções longas e centrais; uma função pequena e um passo a mais no fechamento do fluxo cobrem os dois casos sem tocar nelas.
- **Antecedência com piso em três lugares** (trava do parâmetro, leitura no banco e leitura no fluxo): o erro que a regra evita é a Isadora marcar para hoje.
- **Erro `antecedencia` mantido** como código devolvido ao fluxo, para não mexer no que o validador e os testes já leem.
- **Rota de reagendar em vez de buscar a conversa de cada reunião na lista**: a lista não faz uma consulta por linha, e o detalhe da reunião (arquivo dividido com a frente de transcrição) ganhou só o botão.
- **Texto em rascunho sai no aviso interno**, como já acontece com o aviso ao grupo, e volta marcado com `aprovada` falso.

## Pendências novas

1. **Lembrete da véspera (O-18, já aberto) fica mais frequente.** Com a primeira opção sempre amanhã, toda reunião marcada depois de `agenda_lembrete_hora` (10:00) para o dia seguinte nasce sem lembrete, e o texto de confirmação promete "na véspera eu te lembro". [confirmar: Leonardo e Edilaine, lembrete no próprio dia, outra hora ou outro texto]
2. **Máquina do pipeline 1 não tem `nutricao` para `perdido`.** Lead que já está em nutrição e conta que fechou com outra empresa: o marco fica na linha do tempo com o aviso `transicao_recusada:perdido` e o estágio não muda (nem a equipe consegue mover à mão). O PRD 7.1 não prevê a transição e não mexi na máquina. [confirmar: Leonardo; se sim, entra no PRD e numa migration nova]
3. **Aprovar os textos**: as três frases do prompt, a descrição da ferramenta e `coordenacao_reuniao_agendada` (C-43). [Leonardo]
4. **Telefone da coordenadora**: `coordenacao_clinica_telefone` está vazio; o aviso só sai depois de preenchido em produção, em E.164. [Kraamzorg]
5. **Reimportar os fluxos 3 e 4** no n8n depois de aplicar a 0075 (`node n8n/build.mjs --env hml`). Ordem segura: migration primeiro. Com a migration aplicada e o fluxo antigo, a Isadora continua funcionando (a antecedência de 24 horas do fluxo antigo sempre cai no dia seguinte ou depois).
6. **PRD 19.6**: a tabela de nós do fluxo 4 não lista "Aviso à Coordenadora" e "Ler Aviso à Coordenadora", e o Apêndice A não lista `agente.aviso_coordenacao_reuniao`. Não editei o PRD.
7. **Os quatro pontos em que os sócios divergiram (O-23)**: a janela da agenda está em parâmetro (`agenda_antecedencia_dias`), mas o piso é 1; voltar a permitir o mesmo dia pela Isadora pede decisão e mudança da trava.
8. **Arquivos compartilhados tocados**: `src/app/(app)/sessoes-venda/[id]/page.tsx` (um import e um bloco do botão), `src/app/(app)/sessoes-venda/page.tsx` (um import e um bloco na lista de próximas), `src/modules/tour/passos.ts` (uma frase), `tests/agente/lib/preparo.ts` (hora do lembrete do roteiro local), `supabase/tests/013_agente_parte1.sql` e `028_agenda_isadora.sql` (expectativas da regra nova). Também `src/modules/configuracoes/nomes-mensagens.ts` (uma entrada: o nome do aviso novo em Configurações, para não aparecer sem acento) e o teste dele. Não toquei em `seed.sql`, `types.ts`, `estagios.ts`, `navegacao` nem no PRD.

## Migrations

- `supabase/migrations/0075_agenda_dia_seguinte_nutricao.sql` (escrita, **não aplicada**; revisão humana antes):
  1. Parâmetros `agenda_antecedencia_dias` e `agenda_hora_minima`, com duas travas em `public.parametro`; descrição de `agenda_antecedencia_horas` atualizada; texto `coordenacao_reuniao_agendada` em rascunho.
  2. Funções novas `privado.agenda_antecedencia_dias()`, `privado.agenda_hora_minima()` e `privado.agenda_inicio_permitido(timestamptz, timestamptz)`.
  3. `privado.agenda_opcao`, `agente.parametros_agenda` e `agente.registrar_opcoes_horario` com o corpo vigente (0028) e a regra nova.
  4. Função nova `agente.aviso_coordenacao_reuniao(uuid)`, `security definer`, `search_path` vazio, execute só para `n8n_agente`.
  5. `privado.transicao_permitida`: `nao_qualificado` deixa de ser automática.
  6. `agente.registrar_marco` (corpo da 0028) e `agente.atualizar_lead` (corpo da 0013) com `sem_interesse` para nutrição e `fechou_com_outro`.
  Sem tabela, enum ou coluna nova. Idempotente (`on conflict do nothing`, `drop constraint if exists`, `create or replace`).

## Testes

```bash
node --test n8n/fluxo-4.test.mjs n8n/fluxo-4-equipe.test.mjs   # regra do dia seguinte, hora mínima, virada do dia e aviso
node --test n8n/build.test.mjs
pnpm vitest run src/modules/crm/sessao-venda src/modules/tour/passos.test.ts
pnpm typecheck && pnpm lint
pnpm test -- --maxWorkers=2
```

- pgTAP: `supabase/tests/075_agenda_dia_seguinte_nutricao.sql` (51 asserções) **escrito, não rodado**. `013_agente_parte1.sql` (lista de funções do `n8n_agente` e `sem_interesse`) e `028_agenda_isadora.sql` (parâmetros e a opção do limite, que dependia da hora do relógio) foram ajustados e também **não foram rodados**.
- Suíte inteira (`pnpm test -- --maxWorkers=2`), em 16/11 com as outras frentes rodando na mesma máquina (carga acima de 80): os arquivos desta frente passam; as falhas são estouro do limite de 5 segundos em arquivos que esta frente não tocou (contrato, PDF, tarefas, instrumentos) e mudam de uma rodada para outra. Com o limite alargado (`pnpm vitest run --maxWorkers=2 --testTimeout=60000 --hookTimeout=60000`) a suíte inteira passa: 258 arquivos e 3612 testes, 80 pulados, nenhuma falha.
- Roteiro local da Isadora (`tests/agente/local`): **não rodado** (precisa do Postgres local). O preparo passou a usar 23:59 como hora do lembrete; C28 ("Sem interesse") não afirma estágio.

Roteiro manual, em demonstração (`pnpm dev:demo`):
1. Reuniões: uma conversa marcada mostra "Reagendar" embaixo do cartão. Tocar abre a conversa da família; família sem conversa mostra a tela com "Abrir a ficha".
2. Detalhe da reunião: "Reagendar" abaixo do link da reunião; some em reunião realizada, cancelada ou com o freio.
3. Agenda da Edilaine: os horários de hoje que ainda não passaram aparecem.
4. Celular (390 px): o botão ocupa uma linha própria à direita, com área de toque de 44 px.
