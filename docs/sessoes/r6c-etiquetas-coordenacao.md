# R6c, ação 8: etiquetas de assinatura e pagamento para a coordenação (branch `r6c-etiquetas-coordenacao`)

Data: 16/11/2026. Revisão 2 da interface (reunião de 10/11/2026), ação 8 do plano. Base: `r6-ata-revisao2` em ae082d5. PRD v4.8 [R6c]: 7.2, 13 e O-24. Migration 0084.

## O problema

A coluna única "Aguardando assinatura e pagamento" mostra no cartão "Contrato assinado" ou "Assinatura pendente" e "Pagamento confirmado" ou "Pagamento pendente". A frente Pipeline da R6 entregou as etiquetas, mas `api.pipeline_pendencias` (0071b) recusava a coordenação, porque o PRD 13 nega a ela contrato e cobrança. A coordenação, que foi quem pediu a discriminação do que falta, via a coluna sem etiqueta.

## O que mudou

Caminho conservador: a coordenação recebe só o estado. Dois sim ou não por família (assinado, pago), lidos de `contrato.status` e `cobranca.status`. Nada de valor, forma de pagamento, parcelas, link, documento ou data.

- `0084_etiquetas_coordenacao.sql`: recria `api.pipeline_pendencias(uuid[])` com o papel `coordenacao` a mais. Mesma forma de devolução (três colunas), AAL2 mantido (a coordenação já trabalha só com MFA), `security definer`, `search_path` vazio, grants explícitos, `create or replace` (idempotente). Nenhuma tabela nova, nenhuma função nova.
- `src/modules/crm/pipeline/dados.ts`: `PAPEIS_VEEM_PENDENCIAS` ganha `coordenacao`. A checagem de papel e de AAL2 continua acontecendo antes de chamar o banco, nas duas camadas (Supabase e demonstração), então a demonstração já se comporta como o banco.
- Tela: sem mudança de componente. O cartão, o painel de detalhes e a coluna "Etiqueta" da Lista e da Tabela já desenham o que `pendencias` traz, em qualquer papel e em 390 px e no computador. Quem continua sem o estado (sem MFA, ou papel de fora) vê o nome do estágio no cartão, como antes.
- Tour: o texto "As colunas das etapas" de Vendas diz o que as etiquetas da coluna única mostram.
- PRD: 7.2 (parágrafo "Etiquetas para a coordenação"), 13 (regra de implementação) e 22.4 (O-24, [confirmar: Leonardo e Edilaine]). Linha 15 no quadro de mudanças da v4.8.
- ADR 0002: seção 6 ganha a linha da 0084 (nenhuma função nova; a função passa a aceitar a coordenação).

## Testes

- `src/modules/crm/pipeline/dados.test.ts`: a coordenação em AAL2 recebe o estado e só as duas chaves; em AAL1 nem comercial nem coordenação recebem.
- `supabase/tests/084_etiquetas_coordenacao.sql` (novo, 11 asserções): estado pelos fatos para a coordenação em AAL2, recusa em AAL1, devolução de exatamente três colunas, coordenação sem leitura direta de contrato e cobrança nem de `api.status_cobranca`, enfermeira e marketing recusados, comercial e financeiro mantidos.
- `supabase/tests/071_pipeline_revisao2.sql`: a asserção "coordenação não lê" virou "coordenação em AAL2 recebe o estado" (mesmo plano de 35).

## Decisões e pendências

- **[confirmar: Leonardo e Edilaine] O-24.** A ata não disse se o estado basta. Foi adotado o mínimo que cumpre o pedido; a matriz do capítulo 13 continua negando contrato e cobrança à coordenação.
- Aplicar a 0084 em homologação depois da revisão humana do SQL (CLAUDE.md). Nada foi aplicado em ambiente remoto.
- **Armadilha do 0071b.** O doc da frente Pipeline manda rodar a 0071b de novo depois de outras migrations. Isso recria `api.pipeline_pendencias` sem a coordenação: depois de qualquer reaplicação da 0071b, reaplicar a 0084.
- A matriz do capítulo 13 ganhou a anotação "só o estado" nas células da coordenação em Contrato e em Cobrança e NFS-e, para não contradizer a regra nova.
- Na demonstração o financeiro não recebe cartões do quadro 2 (nenhum Horizonte na leitura dele), por isso o teste usa a diretoria como terceiro papel; o banco real foi coberto pelo pgTAP 084.
- Sem verificação visual em 390 px e no computador: nenhum componente mudou, só o papel que recebe o estado.
- Se outra frente recriar `api.pipeline_pendencias` a partir do corpo da 0071b depois da 0084, a coordenação volta a ser recusada. O pgTAP 084 acusa.

## Revisão

O revisor não achou defeito. Conferido de novo: a 0084 difere do corpo da 0071b só pelo papel `coordenacao`; typecheck e lint limpos; vitest da frente (16 arquivos, 202 testes) e suíte inteira (3978 passaram, 80 puladas); pgTAP 000, 003, 004, 007, 025, 053 (as duas), 066, 071 e 084 verdes. As frentes antigas em `r6-pipeline.md` que diziam "coordenação sem etiquetas" foram atualizadas para apontar para este doc. Os commits levam `Claude Sonnet 5.5` na atribuição, como manda o ambiente da sessão.
