# R6, frente Pipeline (branch `r6-pipeline`)

Data: 16/11/2026. Revisão 2 da interface (reunião de 10/11/2026), ações 7, 8, 9, 10 e 24 do plano de ação. Regra: PRD 7.2 e 6.8 [v4.8], decisões D-24 e D-25, pendência O-20.

Base: `r6-ata-revisao2` em f0a940e (PRD v4.8). O worktree nasceu de um commit antigo (d8bdaa2), que divergia da linha de homologação em doze arquivos fora desta frente. O merge foi resolvido ficando com a árvore do `r6-ata-revisao2` inteira, como a frente Isadora e agenda fez: os cinco commits antigos já existem nessa linha com as migrations renumeradas (0046 virou 0047).

## O que foi feito, por ação

### Ação 7: idade gestacional no lugar da nota, do fechamento em diante

- De "Venda realizada" até "Atendimento liberado" o cartão não mostra a nota do lead. No lugar dela entra a idade gestacional, em destaque (etiqueta lavanda, o tom de tempo e agenda), calculada na hora por `ig(dpp, hoje)` e nunca gravada.
- A idade gestacional aparece uma vez só no cartão: quando vai para o destaque, sai da linha de baixo do nome.
- Depois do nascimento registrado o destaque sai e a linha de baixo do nome diz "Nasceu em dd/mm", como antes.
- Família com freio de perda ou intercorrência continua sem semana e sem nota, em qualquer estágio.
- Antes do fechamento e nos desvios (intercorrência, perdido, cancelado, distrato) o cartão fica como estava.
- O painel de detalhes segue a mesma regra: do fechamento em diante a linha "Pontuação" some.
- Regra em `src/modules/crm/pipeline/colunas.ts` (`depoisDoFechamento`), usada em `cartao-oportunidade.tsx`, `detalhe-oportunidade.tsx` e `visoes.ts`.
- Lista e Tabela seguem a mesma regra: do fechamento em diante a coluna "Etiqueta" não mostra Quente, Morno ou Frio (correção da revisão).
- O selo de idade gestacional só recebe texto em semanas. Passadas 42 semanas sem nascimento registrado, o texto "DPP passou há N dias" fica na linha de baixo do nome, sem o prefixo "Idade gestacional" (correção da revisão).

### Ação 8: coluna única "Aguardando assinatura e pagamento" com etiquetas

- O quadro "Venda e pré-atendimento" passou a ter colunas de exibição, que podem juntar estágios. O enum, a máquina de estado e `privado.transicionar` não mudaram.
- A coluna "Aguardando assinatura e pagamento" junta `contrato_gerado`, `aguardando_assinatura`, `assinado` e `cobranca_gerada`.
- O cartão dessa coluna leva duas etiquetas: "Contrato assinado" ou "Assinatura pendente", e "Pagamento confirmado" ou "Pagamento pendente". Elas vêm de `contrato.status` e `cobranca.status`, nunca do estágio, porque a cobrança pode ser paga antes da assinatura (0051).
- A leitura é `api.pipeline_pendencias(uuid[])` (0071b): devolve só os dois booleanos por família, sem valor nem link. Comercial, financeiro e diretoria, com MFA. Vale o contrato mais recente que não foi cancelado.
- Quem não lê contrato e cobrança (coordenação, e comercial sem o código de verificação) não vê as etiquetas dos fatos, nem uma etiqueta deduzida do estágio. No lugar, o cartão mostra o nome do próprio estágio ("Contrato gerado", "Aguardando assinatura", "Assinado", "Cobrança gerada"), que esse papel já lia no painel de detalhes: `etapaDentroDaColuna` em `colunas.ts`. O mesmo vale para a coluna "Etiqueta" da Lista e da Tabela (correção da revisão).
- A regra é geral para coluna que junta estágios: o cartão cujo estágio não dá nome à coluna mostra o estágio ("Aguardando nascimento" dentro de "Consulta realizada", "Aguardando alta" dentro de "Enfermeira designada").
- Para esses papéis o app nem chama `api.pipeline_pendencias`: a checagem de papel e de AAL2 acontece antes, nas duas camadas de dados (antes o banco recusava a cada carga do quadro).
- Soltar um cartão numa coluna agrupada leva ao primeiro estágio dela para onde o cartão pode ir (`decidirSoltarNaColuna`). Soltar na própria coluna não faz nada.
- Voltar de intercorrência arrastando (correção da revisão): o banco só aceita a volta ao estágio anterior (0006). O quadro lê esse estágio da linha do tempo, com a mesma regra de `privado.transicionar` (`estagioAntesDaPausa`, pela leitura `linhaDoTempo` que já existia nas duas camadas), e o arraste só vale na coluna que contém esse estágio, mandando ele e não o primeiro da coluna. O menu "Mover para" deixa de oferecer as outras voltas. Sem linha do tempo (família que já nasceu em intercorrência no seed), coluna agrupada recusa o arraste e avisa para usar "Mover para". A demonstração passou a gravar `de` e `para` no evento de estágio, como o banco.
- Lista e Tabela usam as mesmas colunas, na mesma ordem do Kanban, e a coluna "Etiqueta" mostra assinatura e pagamento.
- Uma nota no pé do quadro 2 explica a coluna e a idade gestacional.

### Ação 9: coluna "Aguardando consulta pré-natal"

- Estágio novo `aguardando_consulta_prenatal` no enum `estagio_p2`, logo depois de `nota_fiscal_emitida` (0071a, sozinho no arquivo).
- Transições novas (0071b): entra de `pagamento_confirmado` e de `nota_fiscal_emitida`; sai para `consulta_prenatal_agendada`, `bebe_nasceu`, `distrato` e `intercorrencia`; a volta de intercorrência é da coordenação.
- A entrada é movimentação da equipe, com papel de coordenação (a diretoria cobre). A família não sai da espera sozinha ao completar 34 semanas: o alerta avisa a coordenação e o estágio muda quando ela agenda a consulta.
- O cartão dessa coluna mostra a idade gestacional (ação 7).
- No banco, a espera conta como "pago, antes do pré-natal": `privado.op_posicao_p2` devolve 1. Com isso agendar a consulta, registrar nascimento e registrar alta funcionam para quem está na espera.
- As funções que listam à mão os estágios de quem já pagou ganharam o estágio novo. Sem isso a família em espera ficaria sem o alerta das 34 semanas, fora do radar e do resumo da coordenação, e a Isadora deixaria de tratá-la como cliente. São elas: `privado.recalculo_alerta_34s`, `privado.recalculo_alertas_dpp`, `privado.resumo_coordenacao`, `api.radar_nascimentos` e `privado.agente_estado_conversa`.

### Ação 24: ordem consulta realizada, bebê nasceu, enfermeira designada

- Ordem dos estágios na tela: consulta realizada, aguardando nascimento, bebê nasceu, enfermeira designada, aguardando alta.
- Transições novas: `consulta_realizada` para `aguardando_nascimento`, `bebe_nasceu` para `enfermeira_designada` e `enfermeira_designada` para `aguardando_alta`. Nenhuma transição antiga foi apagada.
- A tela deixou de oferecer `consulta_realizada` para `enfermeira_designada`. A linha continua no banco para as famílias do caminho antigo.
- `privado.op_avancar_p2` foi reescrita: de `consulta_realizada` segue direto para `aguardando_nascimento`; o alvo `enfermeira_designada` só anda a partir de `bebe_nasceu`, com nascimento registrado; `enfermeira_designada` com nascimento registrado conta como depois do parto e segue para a alta, sem voltar. Quem desempata é o fato `familia.data_nascimento`, nunca a DPP.
- `privado.avancar_designacao` ganhou um ramo: titular designada depois do nascimento leva o P2 de `bebe_nasceu` a `enfermeira_designada`.
- `api.prenatal_concluir` leva o P2 até `aguardando_nascimento` com ou sem titular (correção da revisão). Antes esse passo esperava a titular, e pela D-25 não há titular antes do nascimento: a família nova parava em `consulta_realizada` e o indicador "Aguardando nascimento" do Início zerava. O P2 passa por `consulta_realizada` no caminho (os dois passos ficam na linha do tempo). Remendo de uma linha no corpo vivo da função; espelhado em `demonstracao/operacao.ts`. A tarefa `designar_profissional` continua nascendo ali quando não há titular: tirar isso é da frente Operação.
- O radar passou a listar, entre quem já nasceu, as famílias em `enfermeira_designada`.
- Colunas padrão: "Consulta realizada" junta `consulta_realizada` e `aguardando_nascimento`; "Enfermeira designada" junta `enfermeira_designada` e `aguardando_alta` (encaixe do PRD 7.2, a confirmar em O-20).

### Ação 10: ordem das colunas ajustável pela diretoria

- Parâmetro `pipeline_colunas` (0071b): lista ordenada de colunas, cada uma com os estágios que agrupa, o rótulo e se aparece. O padrão é a tabela do PRD 7.2.
- Aba nova "Colunas de vendas" em Configurações, só para a diretoria: subir, descer, esconder, e "Voltar ao padrão". Nada vale antes de "Salvar a ordem".
- O valor passa por `normalizarColunasP2` na leitura e na gravação: estágio desconhecido sai, repetido fica na primeira coluna, e o que faltar volta para junto dos vizinhos do padrão. A tela nunca cria estágio e nunca deixa estágio sem coluna.
- Coluna escondida só some do quadro enquanto estiver vazia. Com família nela, continua aparecendo.
- A tabela `parametro` é lida só pela diretoria, então o quadro lê por `api.pipeline_colunas()`, liberada a quem lê oportunidade (comercial, coordenação, financeiro e diretoria). Sem parâmetro, ou com valor estragado, vale o padrão.
- Reagrupar estágios ou trocar rótulo não tem tela própria: faz-se pelo valor do parâmetro na aba Parâmetros, e o conserto acima protege contra erro.

## O que ficou de fora e por quê

- **Etiquetas para a coordenação.** O PRD 13 diz que a coordenação não lê contrato nem cobrança. A regra não foi afrouxada: ela vê a coluna única sem as etiquetas. Ver pendências.
- **Ordem ajustável do pipeline 1.** O PRD 7.2 e o 6.8 falam do pipeline de vendas da proposta em diante. O quadro 1 continua com a ordem fixa.
- **Criar ou remover etapa pela tela.** O PRD diz que isso continua pedindo valor de enum, transição e migration. A tela só reordena e esconde.
- **Cron de designação.** `privado.processar_designacoes` não foi alterado: ele só olha `consulta_realizada` e a alta, nunca `bebe_nasceu`. Família que já tinha titular antes do parto fica em "Bebê nasceu" depois do nascimento, até a alta ou até alguém mover. A designação feita pela coordenação depois do nascimento leva o cartão a "Enfermeira designada" na hora. O aceite da enfermeira pelo app não tem papel para andar o estágio e dependeria do cron: se `designacao_oferta_app_ativa` voltar a verdadeiro, incluir no cron a condição `o.estagio_p2 = 'bebe_nasceu' and f.data_nascimento is not null`. Não foi feito na revisão porque o 021 roda o cron várias vezes depois de nascimentos e o pgTAP não pôde ser rodado aqui.
- **Família de demonstração na coluna nova (ação 9).** Continua de fora depois da revisão. O quadro da demonstração lê as doze famílias de `demonstracao/fixtures.ts`, que espelham o `seed.sql` (o teste `fabrica.test.ts` confere as doze). A única depois do fechamento e antes do pré-natal é a Família Teste Íris, com DPP em poucos dias, e os roteiros de nota fiscal e de contrato dependem dela em "Venda realizada". Pôr uma família na coluna nova pede uma décima terceira família fictícia no seed e na demonstração juntos, com pessoa, contrato e cobrança, o que mexe no seed que outras frentes e o pgTAP usam. Na demonstração a coluna abre vazia; a coordenação arrasta o cartão de "Venda realizada" para vê-la em uso.
- **Criar ou remover etapa, reagrupar e renomear pela tela (ação 10).** Recusado na revisão pelo mesmo motivo: o PRD 7.2 e o 6.8 [v4.8] limitam a tela a reordenar e esconder; reagrupar e renomear continuam pelo valor do parâmetro. Mudar isso pede editar o PRD antes.
- **Etiquetas dos fatos para a coordenação (ação 8).** Recusado na revisão sem decisão escrita: é mudança da matriz do PRD 13. A parte permitida foi feita (o nome do estágio no cartão).
- **Selo "Sem enfermeira".** O cartão não carrega a designação; o que entrou foi o nome do estágio ("Aguardando alta") no cartão que está na coluna "Enfermeira designada" sem ter passado pela designação.
- **Famílias já paradas em `consulta_realizada`.** A correção vale para a consulta concluída daqui em diante. Não há migração de dado: quem já está em `consulta_realizada` sem nascimento segue para "Aguardando nascimento" pelo menu "Mover para" (transição da coordenação), ou sai sozinha no nascimento.

## Decisões

1. **Remendo no corpo vivo das funções, em vez de colar cinco corpos inteiros.** A 0071b lê a definição atual de cada função (`pg_get_functiondef`), troca só o trecho da lista de estágios e executa. Pula a função que já tem o estágio novo e recusa, com erro, se a âncora tiver sumido. Motivo: outras frentes mexem nas mesmas funções ao mesmo tempo, e colar o corpo da 0053 ou da 0060 regravaria uma versão antiga por cima da mudança delas.
2. **Guarda no pgTAP.** O teste 071 falha se qualquer função de `api`, `privado`, `agente`, `assistencial` ou `public` listar os estágios pagos sem `aguardando_consulta_prenatal`. Pega a regressão se uma migration posterior recriar uma dessas funções a partir do corpo antigo.
3. **`privado.op_posicao_p2` manteve os números antigos.** Quem compara com 1, com 3 ou com a posição de `bebe_nasceu` continua valendo. A ordem nova mora dentro de `op_avancar_p2`.
4. **Função própria para ler as colunas**, em vez de acrescentar a chave à lista fechada de `api.parametros_da_tela`: evita redefinir uma função que outras frentes também podem redefinir.
5. **A coluna é identificada pelo primeiro estágio.** O id do título continua `titulo-<estagio>`, e a cor do ponto do cabeçalho é a do primeiro estágio.
6. **Etiquetas pelo estágio do cartão, não pela coluna.** Se a diretoria reagrupar as colunas, as etiquetas continuam nos quatro estágios certos.
7. **Rótulo de "perdido" fora do parâmetro.** A coluna de `perdido` não leva rótulo no padrão, para continuar usando o nome que ainda espera confirmação (`rotulos-a-confirmar`).

## Arquivos compartilhados que esta frente tocou

Mudança mínima, em bloco próprio. Conferir na junção dos branches:

- `src/lib/db/types.ts`: valor novo em `estagio_p2` (dois lugares) e as funções `pipeline_colunas` e `pipeline_pendencias` no schema `api`.
- `src/lib/dados/demonstracao/transicoes.json`: dez linhas novas no fim.
- `src/lib/dados/demonstracao/parametros.json`: só o bloco novo de `pipeline_colunas` (a reformatação de duas listas alheias foi desfeita na revisão).
- `src/lib/dados/demonstracao/operacao.ts`: estágio novo em `ESTAGIOS_ANTES_DO_PARTO` e `POSICAO`, `LINHA` sem `enfermeira_designada`, `avancarP2` e `avancarDesignacao` espelhando a 0071b, e o radar de quem já nasceu.
- `src/lib/dados/demonstracao/index.ts`: estágio novo em `ESTAGIOS_COM_CONTRATO`.
- `src/modules/inicio/derivados.ts`: estágio novo em `GRUPO_DO_ESTAGIO`.
- `src/modules/tour/passos.ts`: textos de Vendas e de Configurações.
- `src/app/(app)/configuracoes/page.tsx`: aba "Colunas de vendas".
- `src/modules/crm/pipeline/estagios.ts`: ordem, rótulo e transições. As linhas de origem do lead não foram tocadas.
- `supabase/tests/006_maquinas_estado.sql` e `021_prenatal_nascimento.sql`: três expectativas que a 0071b muda de propósito.
- `PRD.md` e `supabase/seed.sql`: não foram tocados.

Funções do banco que a 0071b redefine ou remenda. Se outra frente recriar alguma delas a partir de um corpo antigo, o ajuste some sem conflito no git (o pgTAP 071 acusa):

- `privado.op_posicao_p2`, `privado.op_avancar_p2`, `privado.avancar_designacao` (corpo inteiro, `create or replace`);
- `privado.recalculo_alerta_34s`, `privado.recalculo_alertas_dpp`, `privado.resumo_coordenacao`, `api.radar_nascimentos`, `privado.agente_estado_conversa` (remendo da lista de estágios);
- `api.prenatal_concluir` (remendo de uma linha: o alvo do avanço).

## Pendências novas

- **Aplicar a 0071a e depois a 0071b** em homologação, depois da revisão humana do SQL (CLAUDE.md). A 0071b só pode rodar depois de todas as migrations que recriam as cinco funções remendadas; se alguma delas for aplicada depois, rodar a 0071b de novo (ela é idempotente).
- **Rodar o pgTAP**: `071_pipeline_revisao2.sql` foi escrito e não rodado (35 asserções depois da revisão); `006` e `021` foram ajustados e não rodados. No `021`, quatro expectativas mudaram e uma entrou (274 asserções) com a correção da revisão: concluir a consulta sem titular já devolve `aguardando_nascimento`, e o cron deixa de ser quem anda esse passo.
- **[confirmar: Leonardo e Edilaine] Etiquetas para a coordenação.** Quem pediu para ver o que falta é a coordenação, e o PRD 13 nega a ela contrato e cobrança. Para liberar, basta incluir `coordenacao` em `api.pipeline_pendencias`, mas é mudança da matriz do PRD 13 e precisa de decisão escrita.
- **[confirmar: Leonardo] Etiquetas pedem MFA do comercial.** Como em `api.status_cobranca`, a leitura exige AAL2. Comercial que entra sem o código de verificação vê o nome do estágio no cartão, sem as etiquetas dos fatos.
- **[confirmar: Leonardo, O-20] Quem move para a espera.** Hoje só coordenação e diretoria movem para "Aguardando consulta pré-natal". Se o comercial ou o financeiro também devem mover, ou se a entrada deve ser automática depois da nota, muda a linha em `transicao_permitida`.
- **[confirmar: Leonardo, O-20] Encaixe das colunas.** `contrato_gerado` na coluna única, `aguardando_nascimento` junto de "Consulta realizada" e `aguardando_alta` junto de "Enfermeira designada" são o padrão do PRD; mudam pelo parâmetro. Efeito a levar na conversa: nascimento registrado já com previsão de alta leva o P2 direto a `aguardando_alta` (`privado.aplicar_nascimento`, 0021), então o cartão pula "Bebê nasceu" e aparece em "Enfermeira designada" antes de alguém designar. O cartão mostra "Aguardando alta" para não parecer designado, mas a coluna continua dizendo "Enfermeira designada"; se incomodar, `aguardando_alta` ganha coluna própria pelo parâmetro.
- **Junção com a frente Operação (0073).** A 0073 do branch `r6-operacao` recria `api.prenatal_concluir` com o corpo antigo (avanço para `aguardando_nascimento` só com titular). Se ela for aplicada depois da 0071b, a correção some sem conflito no git: rodar a 0071b de novo (o remendo acha a mesma linha no corpo da 0073) ou levar a linha para a 0073 na junção. O pgTAP 071 acusa.
- **Frente de operação (designação).** Conferir na junção se a designação depois do nascimento chama `privado.avancar_designacao` ou `privado.op_avancar_p2(..., 'enfermeira_designada')`; se a tela nova gravar a designação por outro caminho, o cartão não anda sozinho para "Enfermeira designada".
- **Início.** `GRUPO_DO_ESTAGIO` (módulo `inicio`) ainda conta `enfermeira_designada` como "contratada". Com a ordem nova esse estágio vem depois do nascimento; o agrupamento do Início precisa olhar o nascimento para acertar a contagem.
- **Famílias do caminho antigo.** Família que já está em `enfermeira_designada` antes do parto aparece na coluna "Enfermeira designada", que agora vem depois de "Bebê nasceu", e o menu oferece "Aguardando alta" para ela. Conferir antes da virada se existe alguma família real nessa situação.
- **Venda realizada com pagamento antes da assinatura.** A tela mostra as etiquetas pelos fatos. Vale um teste de ponta a ponta em homologação pagando antes de assinar, para ver o cartão sair sozinho para "Venda realizada" quando os dois fatos se completam.
- **Quem emite a nota e arrasta o cartão.** A passagem para "Nota fiscal emitida" pede papel de financeiro. Conferir com a frente de permissões se quem emite a nota tem o papel e vê o quadro.

## Revisão de 16/11 (commit "R6: corrige achados da revisão (pipeline)")

Corrigido: `aguardando_nascimento` voltou a ser alcançável (ação 24); arraste saindo de intercorrência para coluna agrupada (ação 8); Lista e Tabela sem a nota depois do fechamento (ação 7); etapa no cartão para quem não lê contrato e cobrança (ação 8, parte permitida); chamada recusada de `pipeline_pendencias`; selo de idade gestacional com DPP passada; reformatação do `parametros.json`.

Recusado, com o motivo em "O que ficou de fora": família fictícia na coluna nova (ação 9), etiquetas dos fatos para a coordenação (PRD 13), criar, remover, reagrupar e renomear etapa pela tela (PRD 7.2 e 6.8), selo "Sem enfermeira", condição nova no cron de designação (registrada como limitação enquanto a oferta pelo app está desligada).

## Comandos para testar

```bash
pnpm vitest run src/modules/crm/pipeline src/modules/tour src/lib/dados/demonstracao/operacao.test.ts
pnpm typecheck && pnpm lint
supabase/sem-docker/scripts/testar.sh     # pgTAP, inclui 071_pipeline_revisao2.sql (não rodado nesta sessão)
```

Roteiro manual, em modo demonstração (`pnpm dev:demo`), no celular (390 px) e no computador:

1. Entrar como diretoria, abrir Vendas, quadro 2. A coluna "Aguardando assinatura e pagamento" aparece uma vez só, e a Família Teste Horizonte está nela com "Contrato assinado" e "Pagamento pendente".
2. Cartões de "Venda realizada" em diante mostram a idade gestacional no lugar da nota; cartões de "Proposta enviada" e "Negociação" continuam com a nota.
3. Arrastar um cartão de "Venda realizada" para "Aguardando consulta pré-natal"; ele fica com a idade gestacional. Arrastar dali para "Consulta pré-natal agendada".
4. Conferir a ordem do fim: Consulta realizada, Bebê nasceu, Enfermeira designada.
5. Trocar para Lista e para Tabela: as etapas e a ordem são as mesmas do Kanban.
6. Configurações, aba "Colunas de vendas": descer "Bebê nasceu", salvar, voltar a Vendas e ver a ordem nova. Esconder uma coluna vazia e ver que ela some; esconder uma coluna com família e ver que continua. "Voltar ao padrão" e salvar.
7. Entrar como coordenação: a coluna única aparece sem as etiquetas dos fatos, e cada cartão mostra a etapa em que está ("Assinado", "Cobrança gerada").
8. Como coordenação, mover uma família de "Aguardando assinatura e pagamento" (por exemplo em "Assinado") para "Intercorrência" pelo menu. Arrastar o cartão de volta para a coluna única e informar o motivo: ele volta para "Assinado". Arrastar para outra coluna: o quadro recusa e diz para qual etapa ela volta.
9. Como coordenação, concluir a consulta pré-natal de uma família sem enfermeira: o cartão vai para a coluna "Consulta realizada" mostrando "Aguardando nascimento", e o Início conta a família em "Aguardando nascimento".

## Migrations

| Arquivo | O que faz |
| :-- | :-- |
| `0071a_estagio_aguardando_consulta_prenatal.sql` | `alter type public.estagio_p2 add value if not exists 'aguardando_consulta_prenatal' after 'nota_fiscal_emitida'`. Sozinho no arquivo; roda antes do 0071b. |
| `0071b_pipeline_revisao2.sql` | Dez transições novas do P2 (`on conflict do nothing`); `privado.op_posicao_p2`, `privado.op_avancar_p2` e `privado.avancar_designacao` (`create or replace`); `api.prenatal_concluir` levando o P2 a `aguardando_nascimento` sem depender de titular (remendo idempotente); estágio novo nas cinco funções que listam quem já pagou e `enfermeira_designada` no radar de quem nasceu (remendo idempotente); parâmetro `pipeline_colunas` (`on conflict do nothing`); `api.pipeline_colunas()` e `api.pipeline_pendencias(uuid[])`, `security definer`, `search_path` vazio, `execute` só para `authenticated` e papel conferido dentro. Nenhuma tabela nova. |

Nenhuma das duas foi aplicada em ambiente nenhum.
