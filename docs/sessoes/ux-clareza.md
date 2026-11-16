# Revisão 3 · Clareza e uso no celular

Pedido do dono do projeto (30/10): deixar a plataforma mais prática e a linguagem mais fácil, para quem usa no celular entender onde está cada coisa e para que serve. Sem mudar regra de negócio, sem migration, sem SQL. Branch `r3-ux-clareza`, a partir de `revisao2-homologacao` (a4093c5).

## Como foi feita a auditoria

App no modo demonstração (`pnpm dev:demo --port 4320`), entrando com cada papel do seed (comercial, coordenação, diretoria, financeiro, marketing, enfermeira). Um roteiro do Playwright abriu as 49 telas do menu de cada papel em 390 px e mediu, em cada uma: o título, o texto do topo, rolagem lateral, alvos de toque menores que 44 px e termos internos vazando (pipeline, lead, handoff, freio, NPS, P1, AAL, palavra com sublinhado). Os prints ficaram em `~/Downloads/ux-antes-depois/` (fora do repositório).

O que já estava bom: nenhuma tela tem rolagem lateral em 390 px; quase todas abrem com uma frase que diz para que servem; os erros já dizem o que aconteceu e o que fazer; nenhum "com sucesso" ou "Algo deu errado". A base do redesenho é sólida, então o trabalho foi de acabamento.

## O que mais atrapalhava o dia a dia, em ordem de impacto

1. **No celular, o que pede ação ficava escondido.** No Início da coordenação e da diretoria, quatro cartões de número, um embaixo do outro, e três gráficos vinham antes dos alertas clínicos e da agenda do dia. A Edilaine precisava rolar mais de três telas para ver "Família Teste Cedro, alerta clínico, conduta imediata". No comercial, os gráficos vinham antes da fila de transferências. No Hoje da enfermeira, os três números ocupavam a tela inteira e a visita do dia ficava para baixo.
2. **Nomes de menu em inglês ou em linguagem de sistema.** "Pipeline", "CRM · pipelines", "Copiloto", "Painel executivo" no celular e "Indicadores" no computador (a mesma tela com dois nomes), "Agente de IA" no computador e "Isadora" no celular, "Sessões e acessos" (sessão de login) ao lado de "Sessões de venda" (reunião com a família). Na tela da Isadora, as abas "Handoffs" e "Limites e FAQs".
3. **Mesma coisa com nomes diferentes.** A reunião online com a família aparecia como "Sessões de venda" no menu, "Conversas de orientação" no gráfico e "Conversa marcada" no número do Início, e "Conversas" já é o nome do WhatsApp.
4. **Abas de etapas cortadas na tela de vendas.** As quatro abas ("1 · Entrada e qualificação" etc.) quebravam em três linhas e a quarta ficava cortada fora da tela.
5. **Alvos de toque pequenos.** Setas de semana da Agenda com 40 px de largura; nome da família com 16 a 20 px de altura no Radar, na Agenda e em Cobranças.
6. **"follow-up" e "pipeline" nos textos que a equipe lê** (avisos de ação, estados vazios, folha de "não seguiu").

## Menu, antes e depois

As telas e a ordem continuam as mesmas; muda só o nome. O nome é o mesmo no celular, no computador, no título da tela e no tour.

| Antes (celular)                                                                                    | Antes (computador)     | Depois                              |
| :------------------------------------------------------------------------------------------------- | :--------------------- | :---------------------------------- |
| Início                                                                                             | Início                 | Início                              |
| Pipeline                                                                                           | CRM · pipelines        | **Vendas**                          |
| Conversas                                                                                          | Conversas              | Conversas                           |
| Sessões de venda                                                                                   | Sessões de venda       | **Reuniões**                        |
| Famílias                                                                                           | Famílias               | Famílias                            |
| Tarefas                                                                                            | Tarefas                | Tarefas                             |
| Tarefas por equipe                                                                                 | Tarefas por equipe     | **Tarefas da equipe**               |
| Copiloto                                                                                           | Copiloto interno       | **Consultar números**               |
| Parceiros médicos                                                                                  | Parceiros médicos      | Parceiros médicos                   |
| Portal da família                                                                                  | Portal da família      | Portal da família                   |
| Isadora                                                                                            | Agente de IA           | **Isadora** (um nome só)            |
| Radar                                                                                              | Radar & capacidade     | **Radar** (Capacidade é outro item) |
| Agenda, Equipe, Pré-natal, Alertas clínicos, Evoluções, Ocorrências, Capacidade, Banco de talentos | iguais                 | iguais                              |
| Pós-venda                                                                                          | Pesquisa & NPS         | **Pós-venda** (um nome só)          |
| Painel executivo                                                                                   | Indicadores            | **Resultados**                      |
| Financeiro, Cobranças                                                                              | iguais                 | iguais                              |
| Notas                                                                                              | Notas                  | **Notas fiscais**                   |
| Marketing                                                                                          | Marketing              | Marketing                           |
| Configurações                                                                                      | Configurações          | Configurações                       |
| Sessões e acessos                                                                                  | Sessões e acessos      | **Acessos ao sistema**              |
| Manuais                                                                                            | Manuais & treinamentos | **Manuais** (um nome só)            |
| Enfermeira: Hoje, Famílias, Alertas, Perfil                                                        | (portal)               | iguais                              |

Abas do celular por papel, depois: comercial Início, Vendas, Conversas, Famílias, Mais; coordenação Início, Radar, Agenda, Famílias, Mais; diretoria Início, Vendas, Radar, Financeiro, Mais; financeiro Início, Cobranças, Notas fiscais, Mais.

Os grupos da barra lateral (Comercial, Operação, Experiência, Gestão, Sistema) ficaram como estão: vêm do mockup da cliente e do PRD 20.4.

## O que mudou

**Navegação** (`src/lib/navegacao/index.ts`, `navegacao-app.tsx`). Nomes da tabela acima. Saiu o mapa de rótulos só da barra lateral (`ROTULO_LATERAL`): com um nome por tela, ele deixou de ter uso. O PRD 20.4 foi atualizado em commit separado.

**Títulos e textos das telas.**

- Vendas: título "Vendas" e uma linha de ajuda no topo ("Cada família que chegou, na etapa da venda em que está. Toque no cartão para abrir a ficha."). "Cadastrar lead" virou "Cadastrar família"; "Duplicatas" virou "Cadastros repetidos". No celular, as quatro etapas ficam em duas linhas de duas, todas à vista.
- Notas fiscais: linha de ajuda "Uma nota para cada pagamento confirmado. Comece pelas que voltaram com erro."
- Isadora: abas "Transferências" (era Handoffs), "Números" (era Métricas) e "O que ela responde" (era Limites e FAQs).
- Chip do topo no computador: "Consultar números" (era Copiloto).
- Textos com "pipeline" e "follow-up" que a equipe lê viraram "Vendas", "etapa" e "mensagens de acompanhamento" (avisos das ações de venda, estado vazio de Famílias e da proposta, folha de não seguiu, filtro do celular, mensagens da sessão de venda e da nota fiscal).
- Início: "Conversa marcada" e "Conversas de orientação" viraram "Reunião marcada" e "Reuniões com as famílias"; a frase do dia da coordenação também.
- Tour: títulos e explicações acompanham os nomes novos e não citam mais nomes antigos do menu do computador.

**Ordem no Início e no Hoje.**

- Coordenação e diretoria: alertas prioritários, fichas e agenda do dia vêm logo depois dos números; os gráficos foram para baixo.
- Comercial: fila de transferências e tarefas de hoje vêm logo depois dos números; os gráficos foram para baixo.
- Números do Início, de Pós-venda, Banco de talentos, Ocorrências, Parceiros e Isadora: duas colunas no celular (antes, uma). Corta a altura pela metade. As telas com valor em reais (Financeiro, Resultados) ficaram em uma coluna, porque "R$ 16.550" não cabe na metade da largura.
- Hoje da enfermeira: os três números numa linha só; a ficha pendente e a primeira visita aparecem na primeira tela.

**Toque.** Setas de dia e semana da Agenda com 44 px de largura; nome da família no Radar, na Agenda e em Cobranças com área de toque de 44 px (padding com margem negativa, sem mudar o desenho).

## O que ficou de fora e por quê

- **Textos para a família** (`mensagem_modelo`): são do Leonardo. Nada mudou. As propostas do `docs/design/voz.md`, seção 3, continuam valendo.
- **Termos clínicos** (Evoluções, Ocorrências, códigos RN e PU, conduta): validados pela Edilaine, ficaram iguais.
- **Copiloto por dentro** (texto da caixa de pergunta e perguntas frequentes com "pipeline" e "leads"): a sessão de E2E mexe em `painel-copiloto.tsx`. Sugestão: "Pergunte sobre vendas, contratos, receita, ocupação ou de onde as famílias chegam."
- **Tela de Acessos ao sistema** (`/sessoes`): o título da tela ainda diz "Sessões e acessos" porque a sessão de papéis e RLS está reescrevendo essa página. Basta trocar o `titulo` do `CabecalhoTela` na junção.
- **Tela de Reuniões por dentro** (`/sessoes-venda`): o título mudou, mas o corpo ainda fala em "conversa" e "sessão". A sessão da agenda da Edilaine vai mexer nessa tela; o ideal é ela usar "reunião" no texto novo.
- **Número sem rótulo no cartão de Vendas** (a pontuação, como "40"): no computador tem dica ao passar o mouse; no celular não. Sugestão para a próxima rodada: "40 pts" ou o selo "Quente".
- **Configurações da diretoria, aba de parâmetros**: a descrição de cada parâmetro mostra texto de especificação ("PRD 6.10 regra 2 e 12; formato exigido por privado.buscar_duplicatas (P17, migration 0010)", "[confirmar: Leonardo]"). Esse texto mora em `parametro.descricao`, no banco: trocar pede migration, fora desta frente. Sugestão para a próxima migration de dados: uma frase por parâmetro dizendo o efeito ("Quantos segundos o botão Desfazer do freio fica na tela.").
- **Painel de Resultados**: "Leads", "CAC", "NPS" e "Conversão lead → contrato" ficaram, porque é a tela da diretoria e o Leonardo usa esses termos. Os 29 links pequenos ("A ...") das cinco perguntas ficaram para uma rodada própria, junto com a revisão do texto de cada pergunta.

## Depende do Leonardo

1. Aprovar os nomes novos do menu (Vendas, Reuniões, Consultar números, Resultados, Acessos ao sistema).
2. "Não lead" no filtro de Conversas: o `voz.md` já propõe "Outro assunto".
3. "Perdido" no estágio de venda: o `voz.md` propõe "Não seguiu", porque "perda" já nomeia a perda gestacional.
4. Os textos para a família do `voz.md`, seção 3 (`regua_28_34`, `regua_nasceu`, `promotor_indicacao`).

## Depende da Edilaine

1. "Radar" ficou com o nome. Uma alternativa mais direta seria "Próximos partos", mas a coordenação já usa a palavra Radar e a decisão é dela.
2. Nada clínico foi alterado.

## Verificação (30/10)

- `pnpm typecheck`, `pnpm lint` (só o aviso antigo de `rotina.test.ts`), `gitleaks` sem achado.
- Vitest: 3.470 testes passam (`--maxWorkers=2`); o único que falhou na primeira rodada era o do tour, ajustado aos nomes novos.
- E2E principal (navegação, vendas, acolhimento, tour, tarefas, linguagem, `--workers=1`): 145 passam, 14 falham. Nenhuma falha vem desta frente: acolhimento (3 testes x 2 telas), linguagem em `/configuracoes` e "Concluir" de tarefas já falhavam em `revisao2-homologacao` e estão corrigidos no branch `r3-e2e-qa`; o tour falha por contraste no cartão final enquanto ele ainda aparece (1,45 a 4,49), em papéis diferentes a cada rodada (na segunda, só um), intermitência já anotada pela sessão de E2E.
- E2E à parte: notas fiscais 10 de 10. Resultados: 8 passam, 2 falham esperando o texto "v1.0.0-rc.1" na tela (sem relação com nomes). Relação: as falhas caem em Parceiros, Marketing e na resposta do Consultar números, telas que o `r3-e2e-qa` corrigiu; o título novo "Consultar números" passou.
- Prints antes e depois das 6 telas principais em 390 px e do menu do computador: `~/Downloads/ux-antes-depois/`.

## Como testar

```bash
pnpm dev:demo --port 4320
pnpm typecheck && pnpm lint
pnpm vitest run --maxWorkers=2
pnpm e2e --workers=1 tests/e2e/navegacao-por-papel.spec.ts tests/e2e/p15-p17-pipeline tests/e2e/acolhimento tests/e2e/tour
```

Roteiro manual em 390 px: entrar como Coordenação e ver os alertas prioritários na primeira tela do Início; entrar como Comercial, abrir Vendas e ver as quatro etapas sem cortar; entrar como Enfermeira e ver a ficha pendente e a primeira visita sem rolar; abrir a Agenda e tocar nas setas de semana.
