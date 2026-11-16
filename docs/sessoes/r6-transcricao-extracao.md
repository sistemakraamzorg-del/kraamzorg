# R6, frente F7: transcrição das reuniões e extração de dados

Data: 16/11/2026. Branch `r6-transcricao-extracao`, a partir de `r6-ata-revisao2` (PRD v4.8). Ações 15, 16 e 17 da ata da Revisão 2 da interface (10/11/2026). Regra no PRD: D-30, 6.3, 6.5, 6.8, 13, 21.3 e L-06.

A ata e a triagem são material de trabalho fora do repositório. Nada delas foi copiado para cá: nenhuma fala, nenhum nome real. Os textos de teste e de demonstração são fictícios.

## O que foi feito, por ação

### Ação 15: tela de transcrição em cada reunião

- **Sessão de orientação** (`/sessoes-venda/[id]`): o bloco passou a se chamar "Transcrição e resumo". A transcrição continua em `sessao_venda_gravacao`, com o consentimento, colada ou em arquivo de texto (.txt ou .vtt). Não há áudio. Na agenda (`/sessoes-venda`), o cartão mostra "transcrição guardada" para quem conduziu e para a diretoria.
- **Consulta pré-natal** (`/prenatal/[familiaId]`): seção nova "Transcrição da consulta", no fim da entrevista, aberta ou concluída. Guarda em `consulta_prenatal_transcricao` (tabela nova). Esvaziar o campo e guardar apaga a transcrição. Na lista (`/prenatal`), cada consulta com data tem o atalho "Transcrição".
- É dado sensível: as duas tabelas não têm `grant` nem política. A leitura é só por função de `api`, em AAL2, com a leitura gravada no log antes de devolver, e o texto entra oculto no log de auditoria.

### Ação 16: extração automática de dados

- `src/modules/crm/sessao-venda/ia.ts` ganhou `extrairDadosIa`, que reaproveita o mesmo cliente da OpenAI do resumo (a chamada virou a função interna `pedirJson`). A saída é estruturada (`response_format` `json_schema`, `strict`) e depois validada por zod em `extracao.ts`.
- Os campos que a extração pode sugerir vêm de `parametro.transcricao_extracao_campos` cruzado com o DOC 1 vigente: rótulo, tipo e opções saem do instrumento aprovado, nunca do código. Padrão: sexo do bebê, nome do bebê, data provável do parto, endereço e como chegou até a Kraamzorg.
- **Idade gestacional nunca**: o banco só aceita campos de texto, texto longo, data e opção única (a idade gestacional é campo automático), o validador do app a recusa pelo nome e o texto do pedido à IA a proíbe.
- Cada valor precisa de um trecho copiado da transcrição, e o trecho precisa estar lá de fato. Data só em AAAA-MM-DD e existente; opção só entre as do instrumento; uma sugestão por campo.
- **Envio a terceiro desligado por padrão**: `parametro.transcricao_extracao_ativa` nasce `false` (L-06). A ação confere o parâmetro no banco antes de ler a transcrição; desligado, nada é enviado, mesmo com a chave presente. O banco recusa de novo ao guardar. Cada envio fica no log com o modelo, sem texto.
- **Chave e modelo só por variável de ambiente**: `OPENAI_API_KEY` e `OPENAI_MODELO_EXTRACAO` (novo, em `.env.example`). Sem um dos dois, a tela diz que falta configurar a IA e a transcrição segue funcionando.
- Texto do pedido à IA em `src/modules/crm/prompts/extracao-transcricao.md`.

### Ação 17: campos extraídos como sugestão a confirmar

- A IA só grava em `sugestao_extracao`, com status `pendente`. Nenhuma função da migration escreve em `consulta_prenatal`, `familia` ou `bebe`.
- Na tela de transcrição da reunião, o painel lista as sugestões em destaque, com o trecho e o estado (a confirmar, confirmada, corrigida, descartada), e deixa descartar.
- Na **entrevista pré-natal**, cada sugestão pendente aparece em destaque logo acima do campo, com um toque para **Confirmar**, **Corrigir** ou **Descartar**. Confirmar registra a decisão no banco e só então preenche o campo pelo mesmo caminho de quem digita (salvamento por campo, fila do aparelho, `api.prenatal_salvar_campo`). Se o registro falhar, nada é preenchido. Corrigir marca a sugestão como corrigida e a pessoa escreve o valor certo no campo.
- A decisão fica no log com a origem "transcricao" e o campo, sem o valor.
- Transcrição apagada (consentimento retirado, texto esvaziado, eliminação do titular) apaga as sugestões dela. Transcrição trocada apaga as pendentes.

## Decisões

1. **A confirmação acontece na entrevista pré-natal, não na tela da sessão.** Os cinco campos pedidos existem no DOC 1, e o pedido da reunião foi não perguntar de novo na entrevista. Confirmar ali usa exatamente o caminho de quem digita, sem escrita paralela no banco e sem conflito de versão com o aparelho.
2. **`sugestao_extracao.campo` é o endereço "bloco.campo" do DOC 1.** Assim a lista do parâmetro, a sugestão e o campo da tela são a mesma chave.
3. **A DPP confirmada entra no DOC 1, como quando é digitada.** Hoje a DPP do DOC 1 não altera `familia.dpp`, e a equipe não tem função para editar a DPP da família. Não criei esse caminho (ver pendências).
4. **Modelo próprio para a extração** (`OPENAI_MODELO_EXTRACAO`), separado do modelo do resumo, porque precisa aceitar saída estruturada.
5. **`rpcPendente` no lugar de regenerar `src/lib/db/types.ts`**: a migration não está aplicada. Sem a 0077 no banco, as telas seguem iguais e a seção de transcrição da consulta não aparece.
6. **`api.eliminar_titular` apaga as tabelas novas** depois de chamar `privado.eliminar_titular`, em vez de copiar a função privada inteira. Está anotado na migration.
7. A base do worktree era um ramo antigo que divergia de `r6-ata-revisao2`; o merge pedido dava conflito em arquivos de outras frentes. O branch foi criado direto sobre `r6-ata-revisao2`, que já contém aqueles commits.

## O que ficou de fora e por quê

- **Ingestão automática do Drive ou do Gemini**: fora do pedido. O texto entra colado ou por arquivo.
- **Confirmar na tela da sessão de orientação**: ver decisão 1. A tela lista, deixa descartar e aponta para a entrevista.
- **Extração útil para a consulta pré-natal já concluída**: com a entrevista concluída a busca não é oferecida (as respostas ficam só para leitura). A transcrição continua disponível.
- **Tipos gerados do banco** (`src/lib/db/types.ts`): não regenerados, a migration não foi aplicada.
- **Tour**: só as dicas de "Reuniões" e "Pré-natal" ganharam uma frase sobre a transcrição.

## Pendências

Do Gabriel:

- Revisar e aplicar `0077_transcricao_extracao.sql`, depois rodar `supabase/tests/077_transcricao_extracao.sql` e `007_permissoes.sql` (**escritos, não rodados**).
- Depois de aplicar: `pnpm db:types:local` e trocar os `rpcPendente` de `src/lib/dados/supabase/transcricao.ts` por chamadas tipadas.
- Definir `OPENAI_MODELO_EXTRACAO` em homologação e produção (modelo que aceite `json_schema`).
- Arquivos compartilhados tocados, em bloco próprio: `src/lib/dados/repositorios.ts`, `src/lib/dados/supabase/index.ts`, `src/lib/dados/demonstracao/index.ts`, `src/lib/dados/demonstracao/parametros.json`, `supabase/tests/007_permissoes.sql`, `docs/adr/0002-permissoes.md`, `src/modules/tour/passos.ts`, `.env.example`, `src/app/(app)/prenatal/[familiaId]/page.tsx`.

- Na junção dos branches: a 0077 redefine `api.eliminar_titular` (o wrapper da 0014). Se outra frente também redefinir essa função, juntar os dois corpos à mão.
- A lista de campos da extração sai sempre do DOC 1 vigente. Uma entrevista já respondida numa versão anterior do DOC 1 continua na versão dela: se um campo mudar de endereço entre versões, a sugestão não encontra o campo e fica só na lista da reunião. Hoje só existe uma versão aprovada.

Retomada de 16/11 (segundo agente): o worktree estava limpo e completo. Conferido de novo contra a ata, o PRD v4.8 e o código: os cinco endereços do parâmetro existem no DOC 1 da 0045 com tipo aceito, os valores de `status_consulta` e os códigos de recusa batem com as frases da tela, e os seis commits têm a linha de coautoria. Nenhuma mudança de código.

Testes nesta retomada: `pnpm typecheck` limpo; `pnpm lint` sem erro (dois avisos em arquivos de outras frentes); arquivos da frente, 17 arquivos e 112 testes verdes. A suíte inteira rodou com o Mac sob carga das outras frentes (carga média acima de 300): 17 falhas na primeira vez e 30 na segunda, todas por tempo esgotado de 5 s, em arquivos fora desta frente e diferentes a cada vez. Os arquivos que falharam passam sozinhos (os três últimos, só com tempo limite maior). Vale rodar a suíte de novo com a máquina livre.

Da cliente e do jurídico:

- **L-06**: aprovação escrita da controladora para ligar `transcricao_extracao_ativa`, e contrato de tratamento com o provedor de IA para a transcrição da consulta pré-natal.
- [confirmar: Edilaine] a lista de campos de `transcricao_extracao_campos`.
- [confirmar: Edilaine e Leonardo] se a DPP confirmada na entrevista deve também atualizar a DPP da família. Hoje não atualiza, nem quando é digitada.
- [confirmar: jurídico] se a transcrição da consulta pré-natal pede termo de consentimento próprio, como a da sessão de orientação.
- [confirmar: Leonardo] quem conduz sessão sendo do comercial vê as sugestões na tela da sessão e pode descartar; confirmar e corrigir ficam na entrevista, que é da coordenação e da diretoria.
- [confirmar: Leonardo] na entrevista, a coordenação vê o campo e o valor sugeridos a partir de uma sessão de orientação que outra pessoa conduziu, e decide. O trecho da transcrição dessa sessão não aparece para ela (ver "Revisão de 16/11").
- [confirmar: jurídico, L-05] a eliminação a pedido do titular apaga a transcrição da consulta pré-natal, como já apaga a da sessão de orientação. O PRD 21.3 diz que essa transcrição segue o registro assistencial no acesso, mas não diz se ela é retida na eliminação. Se for para reter, sai um `delete` de `api.eliminar_titular` na 0077 e o último teste do pgTAP 077.
- Ação 14 (ativar a transcrição do Gemini na conta Google) e ação 18 (simular uma entrevista) são da cliente.

## Revisão de 16/11: achados corrigidos

Um revisor apontou dois problemas importantes e três menores. Todos procediam e foram corrigidos na causa, no banco (0077, ainda não aplicada, editada no lugar) e na demonstração.

1. **Sessão conduzida por outra pessoa (ação 17).** Antes, a sugestão vinda da sessão de orientação só chegava à entrevista quando a própria coordenadora tinha conduzido a sessão. O PRD 6.3 diz que confirma "a coordenadora (ou quem conduziu a reunião)". Agora, na entrevista (`api.sugestoes_extracao` com `familia_id`), coordenação e diretoria recebem todas as pendentes da família, e `api.decidir_sugestao_extracao` aceita coordenação, diretoria e quem conduziu a sessão de origem, sempre em AAL2. O que **não** mudou: o trecho é texto da transcrição da sessão e só vai para quem conduziu e para a diretoria (PRD 13, sessão gravada); para as outras pessoas vem nulo e o cartão mostra "Veio da conversa de orientação com a família". Ler a lista pela sessão e buscar dados na transcrição seguem só de quem conduziu e da diretoria (`privado.extracao_pode` intocada).
2. **Mesclagem de famílias.** `sugestao_extracao.familia_id` é cópia da hora da busca, e `api.mesclar_familias` move a sessão sem conhecer a sugestão. A leitura da entrevista, a decisão e o log passaram a usar a família da reunião de origem (`sessao_venda.familia_id` ou `consulta_prenatal.familia_id`). `api.mesclar_familias` não foi redefinida. A eliminação do titular apaga pela cópia e também pela reunião de origem. A mesclagem recusa família com consulta pré-natal saindo, então só a sessão muda de família.
3. **Duas origens no mesmo campo.** Confirmar ou corrigir uma sugestão marca como descartadas as outras pendentes do mesmo campo e da mesma família, com linha no log (`motivo: outra_sugestao_decidida`). Descartar não mexe nas outras. Quem não é coordenação nem diretoria só alcança as de sessão que conduziu.
4. **Log de leitura.** `api.sugestoes_extracao` só grava leitura quando devolve sugestão (extração desligada ou lista vazia não geram linha; a checagem de papel e de AAL2 continua antes). A entrevista de consulta ainda sem data não lê mais a transcrição nem as sugestões da reunião, só as pendentes da família, que podem ter vindo da sessão de orientação.
5. **Frase de erro** da busca sem IA configurada: sem nome de variável de ambiente, igual à do painel.

Recusado, com motivo:

- **Confirmar e corrigir na tela da sessão de orientação.** Os campos são do DOC 1, que vive na consulta pré-natal; na hora da sessão a consulta normalmente não existe, então não há por onde gravar pelo caminho de quem digita. Uma linha marcada como confirmada ali sairia das pendentes da entrevista sem o valor ter entrado na ficha. Com o item 1, o pedido da reunião (não perguntar de novo na entrevista) é atendido na entrevista.
- **DPP confirmada atualizando a DPP da família.** O PRD 6.3 manda a confirmação passar pelo mesmo caminho de quem digita, e a DPP digitada no DOC 1 hoje não altera `familia.dpp`. Mudar isso muda o alerta das 34 semanas e o radar para todo mundo, não só para a extração: segue como [confirmar] acima.
- **Ingestão automática do Drive ou do Gemini.** O PRD põe na fase 2.

Testes desta revisão (16/11, Mac com carga média acima de 90 por causa das outras frentes):

- `pnpm typecheck` limpo; `pnpm lint` sem erro (os mesmos dois avisos em arquivos de outras frentes).
- Arquivos da frente: 17 arquivos, 115 testes verdes (rodados sozinhos; sob carga, um teste de tela estourou os 5 s uma vez e passou com tempo limite maior).
- Suíte inteira, uma vez, `pnpm test -- --maxWorkers=2`: 252 arquivos verdes e 12 com falha, 3635 testes verdes, 38 com falha e 80 pulados. As falhas são tempo esgotado de 5 s (e buscas de tela que dependem dele), em 12 arquivos que esta frente não toca. Esses 12 arquivos rodados de novo, um trabalhador e tempo limite de 60 s: 104 de 106 verdes; os dois que sobraram (`portal-offline.test.tsx` e `folha-perda.test.tsx`) passaram quando rodados sozinhos. **A suíte inteira não ficou verde numa execução só nesta máquina**: vale rodar de novo com ela livre.
- pgTAP `077_transcricao_extracao.sql` passou de 43 para 56 afirmações, **escrito e não rodado**. A 0077 foi conferida só por leitura.

## Como testar

```bash
pnpm vitest run src/modules/crm/sessao-venda src/modules/operacao/prenatal \
  src/lib/dados/demonstracao/transcricao.test.ts src/lib/dados/supabase/transcricao.test.ts
pnpm typecheck && pnpm lint
# banco (outra etapa): supabase/tests/077_transcricao_extracao.sql e 007_permissoes.sql
```

Roteiro manual em demonstração (`pnpm dev:demo`), no celular (390 px) e no computador:

1. Coordenação, com o código de verificação. Em Pré-natal, abrir a Família Teste Jasmim e descer até "Transcrição da consulta": o texto fictício está guardado e a faixa diz que a busca está desligada.
2. Diretoria: em Configurações, ligar `transcricao_extracao_ativa`.
3. Coordenação: reabrir a entrevista da Jasmim. Sexo do bebê, nome do bebê e endereço aparecem em destaque acima dos campos. Confirmar um, corrigir outro, descartar o terceiro.
4. Sem `OPENAI_API_KEY` e `OPENAI_MODELO_EXTRACAO`, a seção avisa que falta configurar a IA. Com os dois, "Buscar dados na transcrição" chama a IA.
5. Reuniões: abrir uma conversa com transcrição guardada (Família Teste Gruta) como quem conduziu. O bloco "Dados para a entrevista pré-natal" aparece abaixo do resumo.

## Migrations

| Arquivo                         | O que faz                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0077_transcricao_extracao.sql` | Enum `status_sugestao`; tabelas `consulta_prenatal_transcricao` e `sugestao_extracao` (RLS ligada, sem política, sem `grant`, gatilho de auditoria, colunas ocultas no log); parâmetros `transcricao_extracao_ativa` (falso) e `transcricao_extracao_campos`; funções `api.prenatal_transcricao`, `api.registrar_transcricao_prenatal`, `api.sugestoes_extracao`, `api.registrar_sugestoes_extracao` e `api.decidir_sugestao_extracao`; internas `privado.extracao_ativa`, `extracao_campos`, `extracao_pode` e o gatilho `extracao_limpar`; `api.eliminar_titular` passa a apagar as duas tabelas. Escrita, não aplicada. |
