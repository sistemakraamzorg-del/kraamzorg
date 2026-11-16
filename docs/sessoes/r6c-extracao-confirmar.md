# R6c: confirmar a extração na família (ações 16 e 17 da Revisão 2)

Data: 16/11/2026. Branch `r6c-extracao-confirmar`, a partir de `r6-ata-revisao2` (PRD v4.8). Migration reservada: `0087_extracao_confirmar_familia.sql`.

A ata é material de trabalho fora do repositório: nenhuma fala e nenhum nome real entram aqui. Os textos de teste e de demonstração são fictícios.

Pedido: dado dito na conversa de orientação não precisa ser perguntado de novo na entrevista pré-natal; os campos extraídos entram como sugestão e a coordenação confirma com um toque. A R6 (`docs/sessoes/r6-transcricao-extracao.md`) deixou duas lacunas: (a) a DPP confirmada entrava só no DOC 1 e não atualizava `familia.dpp`; (b) na tela da conversa de orientação só dava para descartar, e a confirmação era só na entrevista.

## O que foi feito

### (a) Entrevista: escolher também atualizar a DPP da família

- Ao confirmar a sugestão da data provável do parto, se ela difere da DPP que a família tem, o cartão da sugestão pergunta "Atualizar também a DPP da família?" mostrando a DPP atual e a nova, e o que muda (idade gestacional, alerta das 34 semanas, radar). Dois botões: "Atualizar a DPP da família" e "Manter a DPP atual". O campo da entrevista já foi preenchido na confirmação; sem a escolha, a DPP da família não muda, como antes.
- A escolha chama `api.atualizar_dpp_da_familia(sugestao_id)`: coordenação e diretoria, AAL2, papel conferido antes de olhar o argumento. Só aceita sugestão **confirmada** de campo com destino `familia_dpp`. A DPP gravada é a da sugestão confirmada, nunca um valor que a tela mande.
- Recusas com frase própria: DPP fora da faixa do parâmetro, data inválida, família com nascimento registrado, família mesclada, sugestão ainda não confirmada.
- Recálculo: é um `update public.familia set dpp`, o mesmo de todo outro caminho que muda a DPP (a ficha do pedido, o agente). O gatilho `recalcular_score_update` (0010) recalcula a pontuação do lead; o radar, a idade gestacional e o alerta das 34 semanas leem a coluna (`recalculo_alertas_dpp`, 0073, e `api.radar_nascimentos`). Nenhuma mensagem à família e nenhum estágio mudam por isso (PRD 6.10, item 3). Nada de recálculo paralelo foi criado.
- Rastro: linha `dpp_familia_atualizada` no log (campo, origem "transcricao", id da sugestão, se mudou; nunca a data), evento `dpp_atualizada` na linha do tempo da família (sem a data) e o gatilho de auditoria de `familia` (data oculta).

### (b) Tela da conversa de orientação: confirmar

- Quem conduziu, a coordenação e a diretoria confirmam cada sugestão na tela da conversa (`api.confirmar_sugestao_sessao(sugestao_id, atualizar_dpp)`, AAL2). Usa por dentro `api.decidir_sugestao_extracao`, então a regra de quem pode e o descarte das outras pendentes do mesmo campo são as da entrevista.
- **DPP**: a tela mostra a DPP atual da família e a sugerida e oferece "Confirmar e atualizar a DPP da família" ou "Confirmar só para a entrevista". O comercial que conduziu a conversa também pode (ele já tem `update (dpp)` em `familia` pela RLS; a função dá o mesmo poder por um caminho com log).
- **Sexo e nome do bebê, endereço e origem**: ficam **confirmados** e guardados. Quando a entrevista é aberta, `api.sugestoes_confirmadas_para_ficha` as entrega e a entrevista preenche, pelo caminho de quem digita (fila do aparelho, `api.prenatal_salvar_campo`), só os campos ainda vazios; resposta que alguém já deu nunca é sobrescrita. Depois, `api.marcar_sugestoes_aplicadas` as tira da fila (`sugestao_extracao.aplicada_em`). A escrita no DOC 1 continua só no cliente, nunca em SQL, para não furar a versão de conflito nem a fila do aparelho.
- A coordenação que **não** conduziu a conversa não abre a transcrição, mas vê o campo e o valor (sem o trecho) pela leitura por família que já existia e confirma. Nesse caso a sugestão some da lista quando confirmada (a leitura por família devolve só pendentes).
- Textos de tela, tour (Reuniões e Pré-natal) e frases de erro novos, sem travessão.

### Fica como estava

- Nada é gravado sem confirmação. A idade gestacional nunca é gravada. A extração continua desligada por `parametro.transcricao_extracao_ativa` até a aprovação escrita da controladora (L-06). `api.sugestoes_confirmadas_para_ficha` devolve lista vazia com a extração desligada.

## Achados da revisão (16/11)

- **Endereço e origem sem gravar direto em `familia`: mantido, é decisão do dono.** O pedido literal da ação 17 (b) era gravar os dois na família ao confirmar na tela da conversa. A entrega só grava a DPP; endereço e origem ficam confirmados e preenchem o DOC 1. Motivos (decisão 1): `endereco_atendimento` é estruturado e vai para contrato e agenda da enfermeira, e a origem é a atribuição do marketing, sem acesso para a coordenação (PRD 13), com a opção "Instagram" sem mapeamento. Cumprir o pedido exige formato do endereço e mapeamento de "como chegou" aprovados: [confirmar: Leonardo], O-24. Se ele mantiver o pedido, o caminho é uma função nova por destino em `parametro.transcricao_extracao_destinos`. O desvio é parcial e fica declarado aqui, no PRD 6.3 e no relatório da R6c.
- **Matriz do PRD 13 e ADR 0002 seção 11:** a linha "Ficha comercial" agora anota a exceção da coordenação (só a DPP, pela via `security definer`) e a seção 11 diz que a coordenação ganha essa escrita só por aí.
- **Teste da ligação da entrevista:** `componentes/entrevista.test.tsx` cobre abrir com confirmadas (campo vazio grava sem marca e marca aplicada; fila do aparelho rejeita: não marca e não aparece preenchida; campo já respondido não é sobrescrito e a sugestão sai da lista).
- **Chave fixa e limite no código:** a pergunta da DPP não lê mais `"B.data_provavel_do_parto"`; a página passa `familia.dpp` (`dppDaFamilia`) e quem decide se há pergunta é o destino `familia_dpp` da sugestão. Saiu o `.max(50)` de `esquemaAplicadas`.
- Segue sem outro caminho na tela para mudar a DPP depois de "só para a entrevista" (lacuna de produto, em `[confirmar]`).

## Cuidados da entrevista ao preencher sozinha

- O preenchimento ao abrir grava pela fila do aparelho com `salvarSemMarca`, método novo e só aditivo de `persistencia-prenatal.ts`: o campo preenchido **não** vira o ponto de retomada, porque a pessoa ainda não passou por ele.
- A confirmada só sai da lista (`aplicada_em`) depois de a fila do aparelho aceitar a gravação. Se o aparelho não conseguir gravar, a sugestão volta na próxima abertura e o valor não aparece na tela como se estivesse salvo.
- Abrir uma entrevista com confirmadas esperando já grava campos, então a consulta passa a constar como iniciada (`iniciada_em` é carimbada no primeiro campo salvo).
- A pergunta da DPP da família vale enquanto está na tela: trocar de etapa antes de responder vale como "Manter a DPP atual" (a sugestão já está confirmada e o campo preenchido).
- Os botões longos ("Confirmar e atualizar a DPP da família", "Atualizar a DPP da família") usam largura total e quebram de linha, para caber em 390 px.

## Não verificado

- Nenhuma tela foi aberta em navegador nem em 390 px nesta sessão (só testes de componente em jsdom). Fazer o roteiro manual abaixo antes de aceitar.
- O recálculo depois de mudar a DPP (pontuação, radar, alerta das 34 semanas) está provado só por leitura das migrations e pelo gatilho `recalcular_score_update`; nenhum assert confere o efeito sobre o radar.

## Decisões

1. **Só a DPP grava direto na família.** O pedido listava DPP, endereço e origem. Endereço e origem **não** gravam em `familia`:
   - `familia.endereco_atendimento` é um objeto estruturado (CEP, logradouro, número, bairro). Entra no contrato (PDF), no portal e na agenda da enfermeira, e nenhum caminho de equipe o digita hoje (só o formulário da família). A sugestão é texto livre: gravar texto num campo estruturado de contrato seria arriscado.
   - `familia.origem` é a atribuição do marketing (meta_ads, instagram_organico...) e o PRD 13 deixa "Lead e origem" **sem acesso** para a coordenação. A opção "Instagram" do DOC 1 ainda não diz se foi orgânico ou anúncio. Sobrescrever apagaria atribuição de anúncio.
   - Os dois ficam confirmados e preenchem o DOC 1 (que tem esses campos), então a coordenação não pergunta de novo. Registrado no PRD (6.3) e como `[confirmar]` O-24.
2. **O destino de cada campo mora em parâmetro** (`transcricao_extracao_destinos`, hoje só `B.data_provavel_do_parto` para `familia_dpp`), e a faixa aceita para a DPP em `dpp_confirmada_faixa_dias` (60 antes e 300 depois, os mesmos da ficha do pedido, 0051, que os tem escritos no SQL). Nenhum limite no código.
3. **A função da entrevista não recebe a data.** Recebe só o id da sugestão confirmada; a data é a que a pessoa viu e confirmou. Sugestão corrigida ou descartada não grava.
4. **Família com nascimento registrado não muda de DPP**: depois do nascimento a data que vale é a do nascimento.
5. **Duas funções finas sobre um interno** (`privado.extracao_aplicar_dpp`): a entrevista (coordenação e diretoria) e a tela da conversa (mais quem conduziu). Mesma validação, mesmo log.
6. **A 0077 não foi editada.** `privado.extracao_campos` e `api.sugestoes_extracao` foram recriadas na 0087 com a mesma assinatura (a primeira ganha `destino`; a segunda ganha `sessao_venda_id`, `aplicada_em` e `familia_atualizada_em` em cada sugestão). A leitura por família continua devolvendo só pendentes: as confirmadas que esperam o DOC 1 têm função própria, para não mudar o contrato que o pgTAP 077 prova.
7. **Sem `types.ts` regenerado**: a migration não está aplicada em ambiente nenhum; `rpcPendente` segue (decisão da R6).

## O que ficou de fora

- Gravar endereço e origem direto na família (decisão 1).
- Segunda chance de atualizar a DPP da família depois de "só para a entrevista" (tela da conversa) ou "Manter a DPP atual" (entrevista): **não há outro caminho na tela**. Nenhuma tela da equipe edita `familia.dpp` depois da criação do lead (só a ficha do pedido, preenchida pela família, e o agente gravam essa coluna). Se a equipe precisar corrigir a DPP depois, é pedido novo de tela [confirmar: Edilaine e Leonardo].
- Ingestão automática do Drive ou do Gemini (PRD fase 2) e a simulação de entrevista (ação 18, da cliente).

## Pendências

Do Gabriel:

- Revisar e aplicar `0087_extracao_confirmar_familia.sql` **depois** da 0077 (a 0087 recria funções dela). Rodar `supabase/tests/087_extracao_confirmar_familia.sql` junto com 003, 004, 007, 025, 053, 066 e 077 (rodados aqui, verdes).
- Depois de aplicar, `pnpm db:types:local` e trocar os `rpcPendente` de `src/lib/dados/supabase/transcricao.ts`.
- Arquivos compartilhados tocados, cada um em bloco próprio: `src/lib/dados/demonstracao/parametros.json`, `src/lib/sync/persistencia-prenatal.ts` (método novo `salvarSemMarca`), `src/modules/crm/sessao-venda/dados.ts`, `src/lib/dados/demonstracao/venda-fixtures.ts` (duas falas a mais na transcrição fictícia da Gruta), `src/modules/crm/sessao-venda/mensagens.ts`, `src/modules/crm/sessao-venda/estado-acoes.ts`, `src/modules/tour/passos.ts`, `src/app/(app)/prenatal/[familiaId]/page.tsx` (passa `dppDaFamilia`), `src/app/(app)/sessoes-venda/[id]/page.tsx`, `supabase/tests/007_permissoes.sql` (lista de funções da seção 6), `docs/adr/0002-permissoes.md` (seção 11 nova e uma frase da seção 10) e `PRD.md` (commit separado "R6c: PRD").
- Se a outra frente mexer em `sessoes-venda/[id]/page.tsx` ou em `painel-sugestoes.tsx`, juntar à mão: aqui o ramo "fechada" da gravação virou um fragmento com o painel da coordenação e o painel do condutor ganhou `dppDaFamilia`.

Da cliente e do jurídico (todas em `[confirmar]` no PRD, O-24):

- [confirmar: Edilaine e Leonardo] a DPP confirmada deve atualizar a DPP da família? Hoje é por escolha de quem confirma, nunca automático.
- [confirmar: Leonardo] endereço e origem devem gravar direto na família? Com que formato (endereço estruturado) e qual mapeamento de "como chegou" para a origem do lead?
- [confirmar: Leonardo] o comercial que conduziu a conversa pode atualizar a DPP da família pela tela da conversa (no banco ele já tem `update (dpp)` em `familia` pela RLS, mas nenhuma tela dele edita a DPP hoje: esta seria a única).
- [confirmar: Edilaine] quem decide quando a DPP da família muda depois de um alerta já disparado: `automacao_execucao` registra uma vez por família, então mudar a DPP não dispara o alerta de novo (é assim em todo outro caminho que muda a DPP).
- L-06 segue aberto: a aprovação escrita da controladora para ligar `transcricao_extracao_ativa`.

## Como testar

```bash
pnpm vitest run src/lib/dados/demonstracao/transcricao.test.ts src/lib/dados/supabase/transcricao.test.ts \
  src/modules/crm/sessao-venda src/modules/operacao/prenatal src/modules/tour
pnpm typecheck && pnpm lint
# banco local sem Docker (porta própria):
# supabase/sem-docker/scripts/resetar.sh e pg_prove em 000_harness, 003, 004, 007, 025, 053, 066, 077 e 087
```

Roteiro manual em demonstração (`pnpm dev:demo`), no celular (390 px) e no computador:

1. Diretoria, com o código: em Configurações, ligar `transcricao_extracao_ativa`.
2. Coordenação: Reuniões, abrir a conversa da Família Teste Gruta (quem conduziu). Em "Dados para a entrevista pré-natal" há duas sugestões: a DPP mostra a atual e a sugerida, com "Confirmar e atualizar a DPP da família" e "Confirmar só para a entrevista"; o sexo do bebê só confirma para a entrevista. Confirmar a DPP e abrir a ficha da família: a DPP mudou.
3. Pré-natal, Família Teste Jasmim, entrevista aberta: o campo "Como chegou" já vem preenchido (confirmado na conversa). Confirmar a data provável do parto sugerida: aparece "Atualizar também a DPP da família?" com a atual e a nova.
4. Comercial que não conduziu a conversa: não confirma (a tela não abre a transcrição e o banco recusa).

## Migrations

| Arquivo                               | O que faz                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0087_extracao_confirmar_familia.sql` | Colunas `aplicada_em` e `familia_atualizada_em` em `sugestao_extracao`; parâmetros `transcricao_extracao_destinos` e `dpp_confirmada_faixa_dias`; `privado.extracao_destino`, `privado.extracao_aplicar_dpp`; `api.atualizar_dpp_da_familia`, `api.confirmar_sugestao_sessao`, `api.marcar_sugestoes_aplicadas`, `api.sugestoes_confirmadas_para_ficha`; recria `privado.extracao_campos` (com `destino`) e `api.sugestoes_extracao` (mais campos por sugestão). Escrita, não aplicada em ambiente remoto; pgTAP 087 verde no banco local. |
