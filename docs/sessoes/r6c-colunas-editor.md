# R6c, ação 10: editor de colunas dos quadros de vendas (branch `r6c-colunas-editor`)

Data: 16/11/2026. Ata da Revisão 2 (reunião de 10/11/2026), ação 10: "ordem das colunas customizável, para a Kraamzorg acrescentar e remover etapas sem depender de desenvolvimento". Regra: PRD 6.8 e 7.2 [v4.8, R6c], pendência O-R6c-10. Base: `r6-ata-revisao2` (ae082d5). Migration reservada: 0085, escrita e não aplicada.

## O que foi feito

- **Editor na tela** (Configurações, aba "Colunas de vendas", só diretoria, 390 px e computador). Dois quadros, escolhidos por abas em pílula: "1 · Entrada e qualificação" e "2 · Venda e pré-atendimento". O mesmo componente serve aos dois (`componentes/editor-colunas.tsx`), parametrizado por `UniversoColunas` (chave do parâmetro, ordem do enum e padrão). Por coluna: nome editável, subir, descer, esconder, remover. Por etapa: um seletor "Etapa X, na coluna" que junta a etapa a outra coluna ou a separa ("Uma coluna só dela"). Painel "Nova coluna": nome e as etapas que ela junta (cada uma diz onde está hoje). "Voltar ao padrão". Nada vale antes de "Salvar as colunas".
- **Regra única, em funções puras** (`colunas.ts`): `criarColuna`, `moverEstagio`, `separarEstagio`, `removerColuna`, `renomearColuna`, `moverColuna`, `aparaNomes`, `validarColunas`, `normalizarColunas`. O valor é sempre uma partição do enum do quadro: cada etapa em exatamente uma coluna, na ordem do funil dentro da coluna. Remover uma coluna devolve cada etapa dela numa coluna própria, no mesmo lugar (não "deixa o normalizador consertar", que reconstruiria o grupo padrão). A coluna solta leva o nome do padrão só se aquela coluna do padrão era dela sozinha ("Pedido de venda"); etapa que saiu de um grupo fica sem nome e mostra o nome da etapa ("Contrato gerado"), nunca o nome do grupo. Coluna que perde a última etapa some. Os campos do valor saem sempre na mesma ordem (`estagios`, `rotulo`, `visivel`), porque a tela compara o que vai salvar com o que veio do banco por texto: renomear e escrever o nome de volta não conta como mudança.
- **Banco** (`0085_colunas_editor.sql`, não aplicada): `privado.validar_pipeline_colunas` (partição do `enum_range`, nome em texto sem travessão e até `pipeline_colunas_rotulo_max`), `api.salvar_pipeline_colunas(pipeline, colunas)` (`autorizar` diretoria com AAL2 antes de ler o valor, valida e grava em `parametro`), gatilho em `parametro` que aplica o mesmo validador a quem grava `pipeline_colunas` ou `pipeline_colunas_p1` por outro caminho (a aba Parâmetros, por exemplo), `api.pipeline_colunas_p1()` para o quadro de entrada ler. `api.pipeline_colunas()` da 0071b não mudou. Parâmetro novo `pipeline_colunas_rotulo_max` = 40 (nenhum limite no código); a descrição de `pipeline_colunas` foi atualizada.
- **Duas camadas**: `gravarColunasPipeline` (em `dados.ts`) valida na tela com `validarColunas` e, no Supabase, chama `api.salvar_pipeline_colunas`; na demonstração grava o parâmetro com o histórico dele (`atualizarParametro`, ou `criarParametro` para `pipeline_colunas_p1`, que não tem linha até a primeira gravação). `lerColunasPipeline(pipeline)` lê os dois quadros nas duas camadas. `parametros.json` ganhou `pipeline_colunas_rotulo_max` e a descrição nova.
- **Pipeline 1 no mesmo componente**: o quadro, a Lista e a Tabela do quadro de entrada passam a usar as colunas (ordem, nome, grupo). A coluna virtual "Sessão não realizada" segue a coluna que contém "Sessão agendada", seja qual for a posição dela no grupo. Num grupo do quadro 1 a etiqueta diz a etapa e mantém a nota ("Qualificado · Quente").
- **Quadro**: "Atendimento liberado" só recolhe quando é a única etapa da coluna (antes, juntá-la a outra esconderia os cartões da outra). O cartão mostra a etapa dentro de qualquer coluna que junta etapas, nos dois quadros.
- Tour: `ondeFica` de /pipeline e `serve` de /configuracoes.

## O que ficou de fora

- **Etapa nova de verdade** (valor de enum, `transicao_permitida`, regras de passagem): continua sendo migration. A coluna é de exibição.
- **Nomes de coluna em outras telas**: ficha, Início, avisos e gráficos seguem com o nome do estágio. Só o quadro, a Lista e a Tabela usam o nome da coluna (PRD 7.2 [v4.8, R6c]).
- Sem arrastar coluna com o mouse: subir e descer por botão (toque, teclado e leitor de tela).
- **A tela não foi vista em 390 px nem no computador**: `next dev` e Playwright estavam fora do combinado. O que cobre o editor são os testes em jsdom (`editor-colunas.test.tsx`, `quadro-colunas.test.tsx`) e o roteiro manual abaixo.
- Botão de remover desligado na coluna de uma etapa só e sem nome próprio (remover não mudaria nada).

## Decisões tomadas (conservadoras; pendente de [confirmar: Leonardo] em O-R6c-10)

1. Coluna é só exibição; todo estágio em uma coluna; nenhum cartão some.
2. Remover coluna devolve as etapas sozinhas, uma por coluna.
3. Nome de coluna com até 40 caracteres, sem travessão nem meia-risca, em `parametro`.
4. Os dois quadros usam o mesmo editor. O quadro de entrada nasce como estava (uma etapa por coluna).
5. Estágio novo do enum aparece sozinho (a leitura o devolve ao lugar do padrão), então uma migration futura de estágio não quebra o quadro.

## Como testar

```bash
pnpm vitest run src/modules/crm/pipeline src/modules/tour
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-54362 PGPORT=54362 LC_ALL=C
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
P=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0
PERL5LIB=$P/blib/lib $P/blib/script/pg_prove --host 127.0.0.1 --port 54362 --dbname kraamzorg --username postgres \
  supabase/tests/000_harness.sql supabase/tests/003_*.sql supabase/tests/004_*.sql supabase/tests/007_*.sql \
  supabase/tests/025_*.sql supabase/tests/053_*.sql supabase/tests/066_*.sql supabase/tests/071_*.sql supabase/tests/085_*.sql
```

Roteiro manual (demonstração, como diretoria): Configurações, "Colunas de vendas". (1) No quadro 2, escolher a etapa "Negociação" e passá-la para a coluna 1; abrir Vendas e ver "Proposta enviada" com as duas etapas e a etapa dentro do cartão. (2) Em "Nova coluna", chamar de "Fim" e juntar "Cancelado" e "Distrato"; salvar; ver a coluna no quadro, na Lista e na Tabela. (3) Remover a coluna "Aguardando assinatura e pagamento": as quatro etapas voltam, uma por coluna. (4) No quadro 1, juntar "Qualificado" e "Sessão agendada" numa coluna: a coluna "Sessão não realizada" continua logo depois dela. (5) Tentar um nome com travessão ou acima de 40 caracteres: o botão trava e a faixa diz o motivo. (6) "Voltar ao padrão" e salvar. (7) Em 390 px, conferir que cada coluna cabe sem rolagem lateral.

## Pendências

- **Sem a 0085 aplicada, salvar colunas falha** ("ação ainda não disponível"), inclusive o quadro 2, que antes gravava direto em `parametro`: a gravação agora passa só por `api.salvar_pipeline_colunas`. A leitura continua caindo no padrão.
- As notas no pé dos quadros ("Coluna Nutrição", assinatura e pagamento) seguem com os nomes padrão se a diretoria renomear ou reagrupar.

- Aplicar a 0085 em homologação (revisão humana, nada foi aplicado).
- Arquivos compartilhados mexidos, cada um em bloco próprio: `src/lib/db/types.ts` (duas funções), `supabase/tests/007_permissoes.sql` (duas linhas na lista de `authenticated`), `docs/adr/0002-permissoes.md` (um item), `src/modules/tour/passos.ts` (duas frases), `src/lib/dados/demonstracao/parametros.json` (um parâmetro novo e uma descrição), `PRD.md` (6.8, 7.2 e O-R6c-10 no capítulo 22, no commit "R6c: PRD"). A numeração "O-R6c-10" evita colidir com outras frentes; renumerar ao juntar.
- A suíte de 007 depende da lista exata de funções de `authenticated`: se outro workflow também acrescentar linhas ali, resolver o conflito mantendo todas.
- Se outra migration trocar o valor de `pipeline_colunas` por `update` direto deixando estágio de fora, o gatilho da 0085 recusa; migration que acrescenta estágio ao enum deve também acrescentá-lo ao valor gravado ou deixar a leitura da tela fazê-lo (o que já acontece).
- Revisão: o validador do banco recusava só etapa fora do enum; etapa nula (`null` dentro de `estagios`) passava e deixava estágio fora de toda coluna. Agora recusa com 22023 (testes 22 e 23 da 085). Na demonstração, `atualizarParametro` e `criarParametro` rodam `validarColunas` para as duas chaves de colunas, como o gatilho do banco, também pela aba Parâmetros.
