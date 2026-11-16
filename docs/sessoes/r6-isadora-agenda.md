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
- **Os retornos param de verdade (revisão).** Os dois marcos gravam `oportunidade.qualificacao.retornos_parados_em`. Com a marca e o P1 em `nutricao` ou `perdido`, `privado.agendar_followup_d1` (o único lugar onde a cadência nasce) não agenda retorno para a família, mesmo que ela ainda escreva um "obrigada" depois. A marca sai quando a família volta a conversar de fato e a ficha reabre (abaixo); se o estágio andar por outra porta (reunião marcada, equipe movendo à mão), a marca deixa de valer sozinha.
- **Sumiu depois da cadência (revisão).** Parâmetro novo `agente_nutricao_apos_cadencia` (ligado). O motor leva para `nutricao` o lead em `novo`, `em_conversa_ia` ou `qualificado` que recebeu a cadência inteira no silêncio atual (as três etapas; duas para quem nunca respondeu à abertura) e não respondeu. Acontece na rodada do motor seguinte ao último retorno (até 5 minutos). Desligado, o lead fica onde estava.
- **Vai pensar, achou caro (revisão).** `agente.atualizar_lead` aceita a chave `nutricao` (vira o marco `nutricao`, que já existia e nenhum fluxo chamava). Leva a `nutricao` sem gravar a marca: os retornos de 1, 3 e 14 dias que o texto da Isadora promete continuam.
- **Reabertura (revisão).** Quem está em `nutricao` e volta a informar DPP, cidade ou bairro reabre em `em_conversa_ia` (e segue para `qualificado` pela regra de sempre), como já acontecia com `perdido`, `nao_qualificado` e `fora_de_cobertura`. A reabertura apaga a marca.
- **Em nutrição e fechou com outra empresa (revisão).** [superado na R6b, 0079: a máquina agora tem `nutricao` para `perdido` e o marco vai direto, sem desvio] A máquina do PRD 7.1 não tinha `nutricao` para `perdido`. O marco usava as duas transições que ela tem: `nutricao` para `em_conversa_ia` e `em_conversa_ia` para `perdido`, na mesma chamada. A linha do tempo mostra as duas.
- `agente.atualizar_lead` aceita as chaves `fechou_com_outro` e `nutricao` (viram marco), então a ferramenta `atualizar_ficha` continua sendo a única porta, como o PRD 11.9 descreve. Continuam quinze ferramentas e nenhuma função nova no schema `agente` por causa disso.
- `privado.transicao_permitida`: as transições para `nao_qualificado` deixam de ser automáticas. Só uma pessoa da equipe move para lá.
- Objeção de preço: nada no banco tratava preço como perda; a regra entrou no texto da Isadora (abaixo).

## Texto da Isadora alterado (rascunho, para aprovação do Leonardo)

`n8n/prompts/isadora-system.md`, cinco frases novas (as duas últimas vieram da revisão), nenhuma frase existente removida:

1. Seção da reunião, depois de "Se nenhuma opção servir": "A agenda só tem horário a partir do dia seguinte: nunca ofereça nem prometa reunião para o mesmo dia. Se a família pedir para hoje, diga que os horários da Edilaine começam amanhã e ofereça as opções que a ferramenta devolver. Se ela só puder hoje, chame `consultar_horarios_edilaine` com `modo` = `sugerir` e essa `preferencia`; com `sem_horario`, responda como acima, que vai ver com a Edilaine."
2. Fechamento, depois de "use `atualizar_ficha` com `sem_interesse` e encerre": "Se ela contar que fechou com outra empresa ou contratou outra solução, agradeça do mesmo jeito e use `atualizar_ficha` com `fechou_com_outro`."
3. Em seguida: "Achar caro, querer pensar ou deixar para depois não é falta de interesse: nunca registre `sem_interesse` nem `fechou_com_outro` por causa disso."

4. Em seguida: "Quando a pessoa encerrar a conversa dizendo que vai pensar, que achou caro ou que prefere deixar para depois, use `atualizar_ficha` com `nutricao`: a equipe continua acompanhando e os retornos do sistema seguem normalmente. Não use `nutricao` na primeira menção a preço nem enquanto a conversa continua."
5. Passo 3 do agendamento, depois do exemplo de `criada`: "Só prometa o lembrete da véspera quando o resultado vier com `lembrete` = `sim`. Com `lembrete` = `nao`, termine em "O convite com o link chegou no seu e-mail." e não fale em lembrar na véspera. Vale também para `remarcada`."

Descrição da ferramenta `atualizar_ficha` (fluxo 3): a lista de chaves ganhou "fechou_com_outro (só quando a pessoa contar que fechou com outra empresa ou outra solução)" e "nutricao (só quando a pessoa encerrar a conversa dizendo que vai pensar, achou caro ou deixa para depois)".

Fluxo 4: o resultado de `criada` e `remarcada` passou a levar `lembrete` (`sim` ou `nao`), lido do `lembrete_em` que `agente.registrar_reuniao` e `agente.registrar_remarcacao` já devolviam. Reunião para amanhã marcada depois de `agenda_lembrete_hora` nasce sem lembrete; com `nao`, a Isadora não promete lembrar. O banco não mudou nesse ponto.

O filtro de saúde continua antes de tudo no fluxo 3: nenhuma ligação do fluxo 3 mudou, só o texto da descrição de uma ferramenta.

## O que ficou de fora e por quê

- **Aviso à coordenadora no app e no aparelho** (PRD 23.3 cita "os outros canais"): esta frente entregou o WhatsApp. Notificação no app é da frente de notificações.
- **"Explicar o serviço antes de oferecer a reunião"** (C-43): não é ação desta frente e o prompt já manda responder primeiro e convidar depois de qualificar e de enviar a apresentação. Sem mudança.
- **Régua de nutrição automática**: a reunião deixou de fora por ora (risco ao número sem a API oficial).
- **Texto de confirmação "Na véspera eu te lembro por aqui"**: a frase aprovada continua; o que entrou foi a condição para usá-la (frase 5 acima).
- **Reunião marcada depois da hora do lembrete continua sem lembrete.** A revisão tirou a promessa falsa, não criou um lembrete no próprio dia: quando ele sairia e com que texto é decisão do Leonardo e da Edilaine (pendência 1).
- **Regra de retenção da LGPD** (`privado.retencao_diaria`, 0012): não mexi. Ver a pendência 9.
- **PRD.md**: não editei (arquivo dividido entre as frentes). O que precisa entrar nele está na pendência 6.
- **Motor que libera os retornos (`agente.followups_devidos`)**: não foi recriado. O corte fica onde a cadência nasce (`agendar_followup_d1`) e no cancelamento feito pelo marco. Recriar as 210 linhas dele para repetir a checagem aumentava a chance de outra frente sobrescrever a função.

## Decisões

- **Remarcação também avisa a coordenadora.** A ata fala em "agendamento confirmado"; uma reunião remarcada pela Isadora muda o horário na agenda dela do mesmo jeito, e sem o aviso ela não fica sabendo. O texto é o mesmo.
- **Função nova para o aviso, em vez de mudar `registrar_reuniao` e `registrar_remarcacao`.** São duas funções longas e centrais; uma função pequena e um passo a mais no fechamento do fluxo cobrem os dois casos sem tocar nelas.
- **Antecedência com piso em três lugares** (trava do parâmetro, leitura no banco e leitura no fluxo): o erro que a regra evita é a Isadora marcar para hoje.
- **Erro `antecedencia` mantido** como código devolvido ao fluxo, para não mexer no que o validador e os testes já leem.
- **Rota de reagendar em vez de buscar a conversa de cada reunião na lista**: a lista não faz uma consulta por linha, e o detalhe da reunião (arquivo dividido com a frente de transcrição) ganhou só o botão.
- **Texto em rascunho sai no aviso interno**, como já acontece com o aviso ao grupo, e volta marcado com `aprovada` falso.

- **Marca no dado, não o estágio, para parar os retornos.** Quem vai pensar também fica em `nutricao` e continua recebendo a cadência; quem recusou não. O estágio sozinho não separa os dois.
- **A marca só sai na reabertura**, não na primeira mensagem nova. Um "obrigada" depois da recusa não religa a cadência. Custo: quem recusou, voltou a conversar sem informar DPP nem cidade (porque já estavam na ficha) e sumiu de novo não recebe a cadência; fica com a régua de nutrição, que é tarefa da equipe.
- **Cadência sem resposta vira nutrição no motor**, não no fechamento de cada envio: o motor já conta as etapas enviadas no silêncio atual, e uma função só foi recriada para as duas regras.
- **Aba de agenda da ação 4.** O botão Reagendar fica em Reuniões (`/sessoes-venda`, a lista das reuniões marcadas) e no detalhe da reunião. A tela "Agenda da Edilaine" (`/sessoes-venda/agenda`) mostra só horários livres para marcar e não lista reuniões; não ganhou o botão. Se a cliente quiser ver as reuniões marcadas também nessa tela, é uma lista nova lá, não só um botão.
- **Tela de reagendar com falha de leitura**: mostra "Não deu para abrir a conversa agora", com Tentar de novo. Antes, uma falha do banco aparecia como "família sem conversa".
- **Hora do lembrete no roteiro local (23:59)**: fica. É preparo dos casos que testam o próprio lembrete (antes da R6 já era trocada, para 18:00). O caso sem lembrete tem teste próprio: `n8n/fluxo-4.test.mjs` (`criada` com `lembrete` = `nao`) e uma asserção no pgTAP 075.

## Pendências novas

1. **Lembrete da véspera (O-18, já aberto).** Com a primeira opção sempre amanhã, toda reunião marcada depois de `agenda_lembrete_hora` (10:00) para o dia seguinte nasce sem lembrete. A Isadora deixou de prometer nesse caso, mas a família fica sem lembrete. A linha do prompt "Se ela perguntar o link, diga que está no convite do e-mail e que na véspera você manda de novo por aqui" não foi condicionada. [confirmar: Leonardo e Edilaine, lembrete no próprio dia, outra hora ou outro texto]
2. ~~**Máquina do pipeline 1 não tem `nutricao` para `perdido`.**~~ **Fechada na R6b (0079).** ~~A Isadora resolve passando por `em_conversa_ia`. Uma pessoa da equipe, pela tela, precisa fazer os mesmos dois passos.~~ A transição direta entrou (PRD 7.1, `estagios.ts`, migration 0079).
3. **Aprovar os textos**: as cinco frases do prompt, a descrição da ferramenta e `coordenacao_reuniao_agendada` (C-43). [Leonardo]
4. **Telefone da coordenadora**: `coordenacao_clinica_telefone` está vazio; o aviso só sai depois de preenchido em produção, em E.164. [Kraamzorg]
5. **Reimportar os fluxos 3 e 4** no n8n depois de aplicar a 0075 (`node n8n/build.mjs --env hml`). Ordem segura: migration primeiro. Com a migration aplicada e o fluxo antigo, a Isadora continua funcionando (a antecedência de 24 horas do fluxo antigo sempre cai no dia seguinte ou depois).
6. **PRD a atualizar** (não editei): 19.6, a tabela de nós do fluxo 4 não lista "Aviso à Coordenadora" e "Ler Aviso à Coordenadora"; Apêndice A não lista `agente.aviso_coordenacao_reuniao`, a chave `nutricao` de `atualizar_lead`, a marca `retornos_parados_em` nem o campo `lembrete` do resultado da agenda; 6.8 não lista `agente_nutricao_apos_cadencia`; capítulo 22 não tem o item da pendência 9.
7. **Os quatro pontos em que os sócios divergiram (O-23)**: a janela da agenda está em parâmetro (`agenda_antecedencia_dias`), mas o piso é 1; voltar a permitir o mesmo dia pela Isadora pede decisão e mudança da trava.
8. **Arquivos compartilhados tocados**: `src/app/(app)/sessoes-venda/[id]/page.tsx` (um import e um bloco do botão), `src/app/(app)/sessoes-venda/page.tsx` (um import e um bloco na lista de próximas), `src/modules/tour/passos.ts` (uma frase), `tests/agente/lib/preparo.ts` (hora do lembrete do roteiro local), `supabase/tests/013_agente_parte1.sql` e `028_agenda_isadora.sql` (expectativas da regra nova). Também `src/modules/configuracoes/nomes-mensagens.ts` (uma entrada: o nome do aviso novo em Configurações, para não aparecer sem acento) e o teste dele. Não toquei em `seed.sql`, `types.ts`, `estagios.ts`, `navegacao` nem no PRD.
9. **Retenção de conversa de lead em nutrição (LGPD).** `privado.retencao_diaria` (0012) apaga mensagem, transferência e conversa de família sem contrato X meses depois de o P1 ir para `perdido` ou `nao_qualificado`. Com a D-23 quase ninguém passa mais por esses dois estágios: quem recusa ou some vai para `nutricao`, e a conversa (com dado de gestante, art. 11) fica guardada sem prazo. Não decidi nem mudei a regra. Opção técnica para quando houver decisão: em migration nova, a retenção contar também X meses sem mensagem para família sem contrato em `nutricao`, com parâmetro próprio e desligado até a aprovação. [confirmar: Kraamzorg e quem responde pela LGPD; entra no capítulo 22 do PRD]
10. **Aprovar o padrão de `agente_nutricao_apos_cadencia`** (entrou ligado, porque a D-23 trata nutrição como destino padrão). Na primeira rodada do motor depois de aplicar a 0075, todo lead que já tinha recebido a cadência inteira sem responder vai para `nutricao` de uma vez: a coluna Nutrição cresce nesse dia. Para aplicar sem esse efeito, gravar o parâmetro como `false` antes e ligar depois. [confirmar: Leonardo]
11. **Troca manual de estágio não cancela retorno já agendado.** Se a equipe move à mão um lead para `nutricao` com um retorno da cadência já na fila, esse retorno ainda pode sair. Só os marcos da Isadora cancelam e gravam a marca.
12. **Tela Reagendar sem `error.tsx` na rota `/sessoes-venda`**: a falha de leitura da conversa é tratada na própria página; as outras falhas da rota caem no erro padrão do app.

## Migrations

- `supabase/migrations/0075_agenda_dia_seguinte_nutricao.sql` (escrita, **não aplicada**; revisão humana antes):
  1. Parâmetros `agenda_antecedencia_dias` e `agenda_hora_minima`, com duas travas em `public.parametro`; descrição de `agenda_antecedencia_horas` atualizada; texto `coordenacao_reuniao_agendada` em rascunho.
  2. Funções novas `privado.agenda_antecedencia_dias()`, `privado.agenda_hora_minima()` e `privado.agenda_inicio_permitido(timestamptz, timestamptz)`.
  3. `privado.agenda_opcao`, `agente.parametros_agenda` e `agente.registrar_opcoes_horario` com o corpo vigente (0028) e a regra nova.
  4. Função nova `agente.aviso_coordenacao_reuniao(uuid)`, `security definer`, `search_path` vazio, execute só para `n8n_agente`.
  5. `privado.transicao_permitida`: `nao_qualificado` deixa de ser automática.
  6. `agente.registrar_marco` (corpo da 0028) e `agente.atualizar_lead` (corpo da 0013) com `sem_interesse` para nutrição, `fechou_com_outro` (de `nutricao`, passando por `em_conversa_ia`), a marca `qualificacao.retornos_parados_em`, a chave `nutricao` e a reabertura de quem está em `nutricao`.
  7. Parâmetro `agente_nutricao_apos_cadencia` (ligado) e `privado.agendar_followup_d1` (corpo da 0028) com duas diferenças: não agenda para a família com a marca e leva para `nutricao` quem recebeu a cadência inteira sem responder.
  Sem tabela, enum ou coluna nova (a marca é uma chave no `jsonb` que já existia). Idempotente (`on conflict do nothing`, `drop constraint if exists`, `create or replace`).

## Testes

```bash
node --test n8n/fluxo-4.test.mjs n8n/fluxo-4-equipe.test.mjs   # regra do dia seguinte, hora mínima, virada do dia e aviso
node --test n8n/build.test.mjs
pnpm vitest run src/modules/crm/sessao-venda src/modules/tour/passos.test.ts
pnpm typecheck && pnpm lint
pnpm test -- --maxWorkers=2
```

- pgTAP: `supabase/tests/075_agenda_dia_seguinte_nutricao.sql` (64 asserções; a parte 5 cobre a marca, o motor sem retorno depois de `sem_interesse` com um lead de controle e um com a marca velha fora de nutrição, a cadência inteira com o parâmetro desligado e ligado, a chave `nutricao`, a reabertura e o lembrete nulo) **escrito, não rodado**. Atenção ao rodar: `028_agenda_isadora.sql` leva duas famílias de teste até o fim da cadência e, com o parâmetro ligado, elas passam a `nutricao`; nenhuma asserção de lá lê o estágio delas depois disso, mas isso foi conferido por leitura. `013_agente_parte1.sql` (lista de funções do `n8n_agente` e `sem_interesse`) e `028_agenda_isadora.sql` (parâmetros e a opção do limite, que dependia da hora do relógio) foram ajustados e também **não foram rodados**.
- Rodada da revisão, 16/11, com as outras frentes rodando na mesma máquina (carga entre 60 e 200):
  - `pnpm typecheck`: limpo. `pnpm lint`: 0 erros, 2 avisos em arquivos que esta frente não tocou (`rotina.test.ts`, `operacao/equipe/acoes.ts`).
  - `pnpm test -- --maxWorkers=2`: 251 arquivos passam e 7 falham, 3595 testes passam e 17 falham, 80 pulados. As 17 falhas são estouro do limite de 5 segundos em arquivos que esta frente não tocou (contrato, pedido, folha de perda do pipeline, entre outros).
  - Com o limite alargado (`pnpm vitest run --maxWorkers=2 --testTimeout=60000 --hookTimeout=60000`): 257 arquivos passam e 1 falha, 3611 testes passam e 1 falha (`src/modules/operacao/portal/portal-offline.test.tsx`, que esta frente não tocou). Esse arquivo rodado sozinho passa: 6 de 6.
  - `node --test n8n/build.test.mjs n8n/fluxo-4.test.mjs n8n/fluxo-4-equipe.test.mjs`: 479 testes, 478 passam, 0 falham, 1 pulado.
  - `node --test n8n/fluxo-3.test.mjs`: uma falha na primeira rodada, o teste de tempo SEG-BANCO-01 (1183 ms contra o limite de 1000 ms, com a máquina carregada); rodado sozinho, passa.
- Roteiro local da Isadora (`tests/agente/local`): **não rodado** (precisa do Postgres local). O preparo passou a usar 23:59 como hora do lembrete; C28 ("Sem interesse") não afirma estágio.

Roteiro manual, em demonstração (`pnpm dev:demo`):
1. Reuniões: uma conversa marcada mostra "Reagendar" embaixo do cartão. Tocar abre a conversa da família; família sem conversa mostra a tela com "Abrir a ficha".
2. Detalhe da reunião: "Reagendar" abaixo do link da reunião; some em reunião realizada, cancelada ou com o freio.
3. Agenda da Edilaine: os horários de hoje que ainda não passaram aparecem.
4. Celular (390 px): o botão ocupa uma linha própria à direita, com área de toque de 44 px.

## R6b (16/11): reuniões marcadas na Agenda da Edilaine

Ação 4 da ata, fechamento. Branch `r6b-agenda-reagendar`, a partir de `r6-ata-revisao2`. A R6 tinha posto o Reagendar em Reuniões e no detalhe; a tela Agenda da Edilaine (`/sessoes-venda/agenda`) só mostrava horários livres.

- A tela Agenda da Edilaine agora mostra "Reuniões já marcadas": as reuniões ainda por vir, por dia, com o mesmo cartão de Reuniões e o botão Reagendar já existente (`BotaoReagendar`, rota `/sessoes-venda/agenda/reagendar?sessao=<id>`, que abre a conversa da família). Sem nome de família em URL.
- Onde fica: no computador, numa coluna de 360 px ao lado da grade de horários livres (mesmo padrão de Reuniões, com os pedidos); no celular (390 px), embaixo da grade. Acompanha a semana navegada (segunda a domingo), como os horários livres. Sem o n8n conectado, a tela mostra todas as reuniões por vir embaixo do aviso, porque ali não há semana para navegar.
- Papel e AAL: nada novo. A página já redireciona quem não é comercial ou diretoria e exige a sessão com AAL2; a leitura é a mesma de Reuniões (`api.sessoes_venda`, que já recusa quem não tem papel, no banco). Reunião com o freio acionado aparece sem Reagendar (`podeReagendar`). Falha ao ler as reuniões mostra um aviso e não derruba a grade de horários.
- Código: `componentes/proximas-reunioes.tsx` (a lista por dia com o Reagendar, agora usada em Reuniões e na Agenda), `gruposDaSemana` em `agenda-semana.ts`, `ReunioesMarcadas` na página. O verbete do tour de Reuniões cita a lista nova.
- Banco e dados: sem migration (a 0083 ficou sem uso). `api.sessoes_venda` e `venda.listarSessoes` já existiam nas duas camadas, supabase e demonstração.
- Testes: `componentes/proximas-reunioes.test.tsx` (Reagendar por reunião marcada, id só na URL, freio sem Reagendar, filtro da semana). Não rodei e2e (proibido nesta rodada); o spec `tests/e2e/p29-p30-venda/agenda-edilaine.spec.ts` segue como estava.

## R6b (16/11): ação 11 fechada, nutrição para perdido

Lacuna da lista: o lead em nutrição que conta que fechou com outra empresa só chegava a `perdido` por um desvio do marco (nutrição, `em_conversa_ia`, `perdido`), que deixava um estágio falso na linha do tempo, e a equipe não tinha o caminho: a máquina do pipeline 1 não tinha `nutricao` para `perdido`. Regra do PRD 7.1 e D-23: perdido é quando a paciente informa que fechou com outra empresa ou contratou outra solução (`motivo_perda = optou_outro_servico`).

O que mudou:
- PRD 7.1 (commit "R6b: PRD"): a transição `nutricao` para `perdido` entra no texto, manual pela equipe comercial e automática pelo marco `fechou_com_outro`.
- Migration `0079_nutricao_para_perdido.sql`: a linha em `privado.transicao_permitida` (`p1`, `nutricao`, `perdido`, automática, papel mínimo `comercial`, como as linhas vizinhas de `qualificado` e `em_conversa_ia`) e `agente.registrar_marco` com o corpo vigente da 0075 inteiro; a única diferença é `fechou_com_outro` ir direto para `perdido`, sem passar por `em_conversa_ia`. Motivo, cancelamento dos retornos e da régua e marca `retornos_parados_em` iguais. Sem grant novo. A 0075 não foi editada.
- Espelhos: `TRANSICOES_P1` em `estagios.ts` e `transicoes.json` da demonstração ganham a linha. O menu "Mover para" e o arrastar no quadro passam a oferecer "Perdido, com motivo" nos cartões de nutrição, sem código novo nos dois.
- Tela: `FolhaPerda` recebe `estagioAtual`. Em nutrição, o motivo "Optou por outro serviço" já vem marcado e a descrição acrescenta que perdido é para quem fechou com outra empresa e que quem só quer pensar ou achou caro continua em Nutrição. Nos outros estágios a folha não mudou. É a mesma folha em 390 px e no computador (diálogo existente); sem tela nova, então o tour não mudou.
- Testes: pgTAP novo `079_nutricao_para_perdido.sql` (24 asserções: a linha, papéis, sistema sem usuário, reabertura, marco direto sem `em_conversa_ia`, `atualizar_lead`, `qualificado` e `sem_interesse` sem mudança); contagem do p1 de 22 para 23 em `006_maquinas_estado.sql` e `015_crm_apoio.sql`; comentário do `075` atualizado; vitest em `estagios.test.ts` e `folha-perda.test.tsx`.

Fica de fora: `sessao_venda_agendada` para `perdido` continua sem transição (quem já marcou a reunião e conta que fechou com outro vira aviso `transicao_recusada` no marco e a equipe move). Não é da ação 11; se a equipe quiser, é uma linha nova na máquina. O ADR 0003 ainda descreve `sem_interesse` como P1 para `perdido` (texto de antes da 0075); atualizar quando o arquivo ficar livre.
