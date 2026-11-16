# E2E e QA da Revisão 2 (branch `r3-e2e-qa`)

Base: `revisao2-homologacao` em a4093c5. Modo demonstração, `--workers=1`, porta 4300.

## Resultado por suíte

Primeira rodada (antes das correções):

| Suíte | Resultado |
| :-- | :-- |
| `pnpm e2e` (principal, 360 testes) | 316 passaram, 2 ignorados, 34 falharam (17 testes × celular e computador) |
| `pnpm e2e:offline` | 5 de 5 passaram |
| `pnpm e2e:relacao` | 19 passaram, 16 falharam |

Depois das correções, rodadas só dos arquivos que falhavam:

| Suíte | Resultado |
| :-- | :-- |
| Principal, arquivos que falhavam (acolhimento, linguagem, instrumentos, ficha, tarefas, contrato, operação, tour) | 190 passaram, 7 falharam; destes, 5 foram consertados depois (seletores de Início, ficha e freio) |
| Principal, reconferência (acolhimento, ficha, tour, overflow) | 57 passaram, 2 falharam (os dois são do tour, abaixo) |
| Relação, completa | 44 passaram, 2 falharam (banco de talentos, consertado depois) |
| Relação, reconferência (talentos, portal, equipe, parceiros) | 28 passaram, 0 falharam |
| Typecheck, lint | limpos (1 aviso antigo em `rotina.test.ts`) |
| Vitest `--maxWorkers=2` | 3470 passaram, 80 ignorados |

A suíte principal inteira não foi rodada de novo depois das correções, só os arquivos que falhavam.

## Bugs reais corrigidos no código

- Portal da família (`portal-familia.tsx`): o selo "Estimativa/Confirmado" estava dentro do `<dl>` fora de `dt`/`dd`; o axe acusava `definition-list`. Agora fica dentro do `dd`.
- `/portal-familia` da equipe no celular (`lista-acessos.tsx`): a linha da pessoa estourava a largura (texto de situação espremido em 9 px e botões sem quebra). O texto ganhou `basis-40` e os botões quebram linha.
- `/parceiros` (`page.tsx`): duas áreas com rolagem lateral sem foco por teclado (`scrollable-region-focusable`). Ganharam `role="region"`, nome e `tabIndex=0`.
- Copiloto (`painel-copiloto.tsx`): rótulo "Copiloto" de 9,5 px com contraste 4,31. Opacidade de 60% para 75%.

## Testes velhos ajustados (a tela mudou de propósito)

- Início: o título agora é "Início" com saudação (não mais "Sexta, 30/10"); o Início do financeiro agora tem conteúdo, então o teste de "em construção" virou "nenhum início fica em construção".
- Números do mês da Isadora moraram na aba `?aba=metricas`.
- Ficha da família: rótulo "Início efetivo"; pessoas aparecem em dois lugares (seletor exato).
- Freio: o texto "Freio ativo" e "Freio em bloqueio total" aparece também no aviso (seletor exato).
- Tarefas: o seletor `rounded-3` pegava o container da lista toda (Kanban novo); agora é `article`.
- Radar: o cartão por família virou cronograma mais listas recolhíveis (`<details>`); helpers do teste abrem os grupos e acham a linha pelo nome. "Ocupação por praça" virou "Capacidade projetada".
- Contrato: mensagem do link de pagamento diz "até 4x sem juros" (Revisão 1, 0050).
- Instrumentos: no computador a pílula é de 40 px (`--toque-campo`), no celular 52 px.
- `/configuracoes` (Parâmetros): a chave do parâmetro aparece em fonte mono por desenho. O teste de "sem palavra com sublinhado" deixa essa tela de fora para essa regra.
- Marketing: canais e gerador de links ficam na aba "Canais e custos"; Copiloto usa o botão "Enviar".
- Tarefas por equipe: reescrito para Kanban, filtro por equipe e aba Lista.
- Parceiros: o relatório por médico é a tabela "Médicos parceiros, com indicações e contratos".
- Banco de talentos: candidata abre pelo funil em colunas.
- Portal da família: o teste "sem sessão" agora usa o duplo do Turnstile (sem ele o script externo impedia a página de ficar ociosa).

## O que ficou

1. Tour da Coordenação no computador, passo `detalhe:agenda:filtros`: o destaque não acende (0 elementos `[data-tour-destaque]`). Reproduz sempre; no celular passa. O alvo existe e está visível (retângulo 737 × 116 a 1024 px). Não achei a causa em `cartao-tour.tsx`; tentei trocar o `<nav>` por `div` e não resolveu (revertido). Próximo passo: depurar `medir()` neste passo no computador.
2. Tour da Enfermeira no celular, passo final: o axe acusou contraste 2,61 no cartão durante a transição do véu. Passou na primeira rodada, parece intermitente.
3. Pedido de venda: a ficha de pedido e o "Aprovar e enviar" com desconto fora da tabela não têm e2e. Abri a tela e gerei o link da ficha no navegador (funciona); a recusa do comercial e a aprovação da diretoria estão cobertas pelos testes unitários (`acoes.test.ts`, `calculo.test.ts`) e pelo pgTAP (0056), não por clique. Vale um e2e.
4. Taxa proporcional do pacote sob medida e o filtro de Tarefas por equipe em Lista: só conferidos pelo teste, não por passeio.
5. Telas de visita e evolução final em texto livre não foram passeadas no navegador; os e2e do checklist e das evoluções passaram.
6. A suíte inteira não foi rodada de novo depois das correções.

## Passeio de QA (navegador, demonstração)

Conferido: Início da coordenação (alertas, agenda de hoje); alertas clínicos com "Ligar para a supervisão" (`tel:`) e três botões; Famílias com a etiqueta "Aguardando"; pipeline com a coluna "Sessão não realizada"; proposta com Pix à vista a 5% automático (R$ 4.200 → R$ 3.990), parcelas até 4x; `/portal-familia` sem estouro a 375 e 390 px; geração do link da ficha de pedido. O botão "Ligar" tem 28 px de altura no computador (36 px de alvo mínimo do desktop).

Nenhuma mudança em `supabase/migrations`.
