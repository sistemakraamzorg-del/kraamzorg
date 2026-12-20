# Importar clientes que já assinaram fora do sistema

Respostas da Camila, 18/12, item 4. Aprovado pelo Gabriel em 18/12.
Ampliado em 19/12 (pedido da Camila): bebê já nascido, enfermeira e chegada
sem liberação manual (migration 0164). Visitas de quem já teve alta
(migration 0168, ponto 3 da Camila): só vai ao ar com o "planilha" do Leo e o
OK do Gabriel. Venda (valor, data, pacote e pagamento): migration 0169, lote A
do plano de 20/12.

## Para quem é

Clientes que assinaram contrato antes do Kraamzorg OS. Elas entram direto na
etapa em que já estão, sem que o sistema mande nada para elas.

## Passo a passo (diretoria)

1. Abra a planilha modelo (`docs/modelo-importacao-clientes.csv`) e preencha
   uma cliente por linha: nome, telefone com DDD, data prevista do parto
   (dia/mês/ano) e a etapa em que ela está. Se precisar, preencha também
   `data_nascimento`, `data_alta` (dia/mês/ano) e `enfermeira` (nome como
   está no cadastro da equipe, ou o e-mail dela). Para quem já teve alta,
   preencha também `primeira_visita`, `dias_atendimento` e
   `periodo_visitas`, as três juntas: o sistema marca as visitas da
   enfermeira. Da venda (0169): `valor`, `data_venda`, `pacote` e
   `forma_pagamento`. Planilha antiga, só com as quatro primeiras colunas,
   continua valendo.
2. Salve como CSV.
3. No sistema, entre em **Configurações → Importar clientes** e escolha o
   arquivo. A tela pede o código do aplicativo de verificação.
4. Confira a prévia: cada linha mostra o que vai entrar (com o pacote que o
   sistema achou, dias, vigência do preço, preço de tabela, valor vendido,
   data, parcelas, etapa e alertas), e as linhas com problema dizem o que
   corrigir.
5. Clique em **Confirmar e importar**. A tela mostra o resultado de cada linha.

## Colunas

| Coluna             | Obrigatória | Formato                                                                              |
| ------------------ | ----------- | ------------------------------------------------------------------------------------ |
| `nome`             | sim         | até 120 letras                                                                       |
| `telefone`         | sim         | DDD e número                                                                         |
| `dpp`              | sim         | dia/mês/ano, de 2 meses atrás a 10 à frente (com nascimento, até 2 meses antes dele) |
| `etapa`            | sim         | nome da etapa na tela ou o código                                                    |
| `data_nascimento`  | pela etapa  | dia/mês/ano, de hoje até 3 meses atrás                                               |
| `data_alta`        | pela etapa  | dia/mês/ano, não no futuro nem antes do nascimento                                   |
| `enfermeira`       | não         | nome ou e-mail de uma enfermeira ativa                                               |
| `primeira_visita`  | não (\*)    | dia/mês/ano, da alta até 30 dias depois dela                                         |
| `dias_atendimento` | não (\*)    | dias de um pacote ativo com preço vigente (hoje 6 ou 12)                             |
| `periodo_visitas`  | não (\*)    | manhã ou tarde                                                                       |
| `valor`            | não (\*\*)  | reais, maior que zero, até 2 casas: `4.200,00`, `4200` (com vírgula, entre aspas)    |
| `data_venda`       | não (\*\*)  | dia/mês/ano, até hoje (Brasília)                                                     |
| `pacote`           | (\*\*\*)    | nome exato do pacote em Pacotes e preços (ex.: `Essencial`)                          |
| `forma_pagamento`  | não         | `pix` (à vista) ou parcelas do cartão com x, de `1x` a `12x`; vazio = não informado  |
| `data_entrevista`  | não (\*4)   | dia/mês/ano, até hoje                                                                |
| `dpp_ficha`        | não (\*4)   | dia/mês/ano, igual à `dpp` da linha                                                  |
| `maternidade`      | não (\*4)   | texto                                                                                |
| `tipo_de_parto`    | não (\*4)   | opção do DOC 1: `Vaginal` ou `Cesárea` (com ou sem acento); texto livre é recusado   |

(\*) As três vão juntas, ou nenhuma, e só valem na etapa Atendimento
liberado, com enfermeira. Ver "Visitas de quem já teve alta".

(\*\*) `valor` e `data_venda` vão juntos, ou nenhum. `forma_pagamento` só
com valor.

(\*\*\*) Planilha com a coluna `pacote`: obrigatório em toda linha (o
sistema não escolhe o mais barato). Planilha sem a coluna: como antes. Ver
"Venda (0169)".

(\*4) As quatro vão juntas, ou nenhuma. Ver "Entrevista pré-natal já feita
(0170)".

## Etapas aceitas e as datas que cada uma pede

| Etapa                                                                                                                                                 | data_nascimento                                   | data_alta   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------- |
| Assinado, Venda realizada, Nota fiscal emitida, Aguardando consulta pré-natal, Consulta pré-natal agendada, Consulta realizada, Aguardando nascimento | não pode                                          | não pode    |
| Enfermeira designada                                                                                                                                  | opcional (com ela, é a designada depois do parto) | não pode    |
| Bebê nasceu, Aguardando alta                                                                                                                          | obrigatória                                       | não pode    |
| Atendimento liberado                                                                                                                                  | obrigatória                                       | obrigatória |

As regras são as mesmas de registrar nascimento e alta pela tela: nada no
futuro (o dia de hoje é o de Brasília), alta não antes do nascimento. Data numa etapa que não combina com ela
é recusada para não gravar uma família incoerente. A coluna também aceita o
código da etapa (`aguardando_nascimento`).

## Enfermeira

O sistema procura UMA enfermeira ativa (não a coordenação) com aquele nome
(da ficha da profissional ou do usuário, sem ligar para acento e maiúscula) ou
com aquele e-mail. Não achou, ou achou mais de uma com o mesmo nome: a linha
não entra e o resultado diz o motivo (com mais de uma, use o e-mail). O
sistema nunca adivinha. Etapa "Assinado" (antes do pagamento) não aceita
enfermeira, como na tela de designação.

## Visitas de quem já teve alta (0168)

Sem visitas marcadas a enfermeira não registra a chegada. Por isso, na etapa
Atendimento liberado:

- **Com as três colunas**, a importação marca as visitas pelo mesmo caminho da
  alta registrada na tela (`privado.gerar_visitas`): uma visita por dia
  corrido, de D1 (a `primeira_visita`) até D6 ou D12, no horário do período
  (parâmetro `visita_hora_por_periodo`), com a enfermeira da planilha. O
  contrato fica no pacote com esses dias e o acompanhamento fica ativo. A
  enfermeira recebe o aviso "Um acompanhamento seu foi liberado", como na
  alta. A família **não** recebe nada: a tarefa "Avisar a família da primeira
  visita" não é criada na importação.
- **Sem as colunas**, a família entra como antes, sem visitas. A prévia avisa:
  "Entra sem visitas: ... as visitas da enfermeira NÃO serão criadas."
- **Família sem alta com as colunas**: a linha entra e as colunas são
  ignoradas (com aviso na prévia). As visitas nascem quando a alta for
  registrada pela tela.
- Se a automação "alta" estiver desligada ou pausada pelo freio, a família
  entra sem visitas e o resultado da linha diz isso, para marcar pela agenda.

Mensagens da prévia (a linha não entra):

| Situação                       | Mensagem                                                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| uma ou duas das três colunas   | As colunas primeira_visita, dias_atendimento e periodo_visitas vão juntas: preencha as três ou deixe as três vazias. |
| data que não existe            | Data da primeira visita inválida. Use dia/mês/ano.                                                                   |
| antes da alta                  | A primeira visita está antes da alta.                                                                                |
| mais de 30 dias depois da alta | A primeira visita está mais de 30 dias depois da alta. Confira a data.                                               |
| dias fora dos pacotes          | Dias de atendimento: use 6 ou 12, os dias dos pacotes ativos.                                                        |
| período errado                 | Período das visitas: use "manhã" ou "tarde".                                                                         |
| sem enfermeira                 | As visitas são da enfermeira: preencha a coluna enfermeira ou deixe as colunas das visitas vazias.                   |

O período (manhã ou tarde) entra porque o sistema não marca visita sem ele: é
dele a hora prevista.

## Venda (0169)

- **Valor**: o valor vendido, em centavos, como veio (sem recalcular
  desconto). Convertido pelos dígitos, sem conta com vírgula flutuante. Zero,
  fração de centavo e valor acima do limite do banco são recusados.
- **Data da venda**: vira a data de assinatura do contrato, ao meio-dia de
  São Paulo. É uma **convenção** da venda antiga: não comprova a hora nem a
  data da assinatura jurídica do contrato.
- **Sem valor e data**: como na 0168, valor 0 e a data da importação.
- **Pagamento**: `pix` grava pix e 1 parcela; `3x` grava cartão e 3
  parcelas; vazio grava sem forma e 1 parcela. Parcelas acima das sem juros
  da tabela ficam como histórico (a prévia avisa), sem juros e sem mudar a
  tabela. **Nenhuma cobrança ou recebível é criado.**
- **Pacote**: o nome exato (sem espaços nas pontas) de um pacote ativo que
  não seja sob medida (o pacote "teste" de 18/12 nunca entra), com os dias
  das visitas quando vierem, e com preço vigente **na data da venda** (hoje,
  sem data). Precisa achar exatamente uma versão; não achou, dias diferentes
  ou duas versões: a linha não entra. Sem a coluna `pacote` (planilha
  antiga), o sistema usa a versão vigente mais barata (como na 0168, agora sem
  o pacote sob medida) e a prévia mostra qual foi.
- **Prévia = gravação**: a prévia pergunta ao banco
  (`api.previa_pacote_legado`, só leitura) com a mesma regra da gravação e
  guarda a versão achada. Ao confirmar, a versão vai junto; se mudou no meio
  tempo (outra versão de preço entrou), a linha não entra e pede nova prévia.

Alertas da prévia (a linha entra, mas confira): venda acima ou abaixo da
tabela, parcelas acima das sem juros, pacote escolhido pelo mais barato,
sem valor.

Mensagens novas (a linha não entra):

| Situação                          | Mensagem                                                                                            |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| valor zero, texto, 3 casas        | Valor inválido. Use reais maior que zero, com até duas casas, por exemplo 4.200,00 ou 4200.         |
| data da venda inexistente/futura  | Data da venda inválida. Use dia/mês/ano, até hoje.                                                  |
| só valor ou só data               | Valor e data_venda vão juntos: preencha os dois ou deixe os dois vazios.                            |
| forma desconhecida, 0x, 2,5x, 13x | Forma de pagamento: use pix, ou o número de parcelas do cartão com x (de 1x a 12x), ou deixe vazio. |
| forma sem valor                   | Forma de pagamento sem valor: preencha valor e data_venda.                                          |
| coluna pacote vazia               | Esta planilha tem a coluna pacote: preencha o nome do pacote.                                       |
| pacote desconhecido/sob medida    | Nenhum pacote ativo com esse nome exato.                                                            |
| dias diferentes do pacote         | O pacote não tem esses dias de atendimento.                                                         |
| sem preço na data da venda        | O pacote não tinha preço vigente na data da venda.                                                  |
| duas versões na data              | Mais de uma versão do pacote vale nessa data.                                                       |
| versão mudou desde a prévia       | O pacote mudou desde a prévia. Escolha a planilha de novo e confira.                                |

Gerar a planilha das vendas antigas a partir da planilha macro:
`python3 scripts/gerar-importacao-legados.py --xlsx <planilha.xlsx>
--enfermeiras <ids-emails.csv> --nao-importar <ids> --decisoes <decisoes.csv>
--saida-csv <rascunho.csv> --saida-liberado <liberado.csv>
--saida-controle <controle.csv>` (teste com dados inventados:
`python3 scripts/test_gerar_importacao_legados.py`). O rascunho traz todas as
vendas para conferir; o liberado, só as com decisão `liberado` (arquivo
`id_venda,decisao,origem,pacote,valor`) e pacote/valor iguais aos da linha.
Faltou decisão ou o pacote diverge: o gerador recusa gerar o liberado. O
controle traz, por venda, a decisão, a origem, a conferência do pacote e as
pendências. Só o liberado vai para a tela de importação. Arquivos reais só
na pasta restrita do lote, nunca no git.

## Entrevista pré-natal já feita (0170)

Para quem já fez a entrevista pré-natal antes do sistema. Com as quatro
colunas, a importação cria, na mesma transação da família, uma consulta
pré-natal **realizada**, na versão vigente do DOC 1, com o bloco B
preenchido (data da entrevista, DPP, maternidade e tipo de parto esperado).
A data da entrevista vira `realizada_em` ao meio-dia de São Paulo
(convenção, como a data da venda). Sem as colunas, nenhuma consulta.

- Não muda a etapa, não cria tarefa e não inventa profissional: a consulta
  fica sem `conduzida_por`.
- A etapa precisa ser Consulta realizada ou posterior.
- A DPP da ficha precisa ser igual à DPP da linha; diferente, a linha não
  entra (conferir qual vale antes).
- O tipo de parto só aceita as opções do DOC 1. Observação de texto (como
  "cesárea entre 8 e 18/01") fica fora do sistema: o bloco B não tem campo de
  observação.

| Situação                          | Mensagem                                                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| só parte das quatro colunas       | As colunas data_entrevista, dpp_ficha, maternidade e tipo_de_parto vão juntas: preencha as quatro ou deixe as quatro vazias. |
| entrevista futura ou inexistente  | Data da entrevista inválida. Use dia/mês/ano, até hoje.                                                                      |
| tipo fora das opções              | Tipo de parto: use Vaginal ou Cesárea.                                                                                       |
| etapa antes de Consulta realizada | Consulta pré-natal feita, mas a etapa é "…". Use Consulta realizada ou uma etapa depois dela.                                |
| DPP da ficha diferente            | A DPP da ficha é diferente da DPP da linha. Confira qual vale antes de importar.                                             |

## O que o sistema faz com cada linha

- Cria a família, a mãe (contato principal, com o telefone) e a oportunidade
  no quadro de vendas, já na etapa informada. Na linha do tempo da família
  aparece a mudança de etapa com o motivo "importação".
- Cria o contrato com situação **assinado**, a data da importação como data
  de assinatura e a marca **assinado fora do sistema**
  (`contrato.assinado_fora_do_sistema`). Com a venda (0169), valor, data
  (meio-dia de São Paulo), pacote e pagamento da planilha; sem ela, valor 0,
  a data da importação e a versão de pacote vigente mais barata.
- Com nascimento e alta, grava as datas na família (como fato, sem disparar
  os efeitos de "nascimento registrado" e "alta registrada").
- Com enfermeira, cria o acompanhamento (aguardando) e a designação da
  titular, aceita, como a "Enfermeira designada" da tela (marcada como
  atribuição direta, motivo "importação de cliente antiga"). A enfermeira
  passa a ver a família em Minhas famílias. Sem aviso para ela.
- A chegada da enfermeira fica liberada: o contrato marcado como assinado
  fora do sistema vale como pago para a trava da chegada (0141). Ninguém
  precisa clicar em liberar.
- Desliga para a família as automações que nascem da DPP
  (`familia.automacoes_dpp_ativas = false`): régua de nutrição, alerta de 34
  semanas, check-in da DPP, DPP sem confirmação e DPP sem contato. As outras
  automações continuam valendo.

## O que o sistema NÃO faz

Não envia mensagem, não cria tarefa (nem a dos parabéns pelo nascimento, nem
a que avisa a família da primeira visita), cobrança nem nota fiscal. Visita e
aviso à enfermeira só com as colunas das visitas (0168). Sem elas, nenhuma
visita nem notificação, não abre execução de automação
e não chama o Autentique, o InfinitePay nem nenhum serviço de fora. Os testes
`supabase/tests/161_importar_cliente_legado.sql` e
`supabase/tests/164_importar_cliente_nascida_enfermeira.sql` contam as linhas
de todas as tabelas do banco antes e depois da importação (o 164 também
depois do cron de designações) e provam que só família, pessoa, oportunidade,
contrato, linha do tempo, auditoria e, com enfermeira, acompanhamento e
designação ganham linhas.

## Recusas

- Telefone que já está no sistema: a linha não entra (sem duplicar família).
- Telefone repetido na própria planilha: a segunda linha não entra.
- Telefone, data ou etapa inválidos, nome vazio: a linha não entra.
- Data de nascimento ou alta faltando para a etapa, ou sobrando: a linha não
  entra.
- Enfermeira desconhecida ou com nome repetido: a linha não entra.
- Quem não é diretoria, ou está sem o código do aplicativo: nada entra.

## Fica de fora desta versão

- **Cobrança**: a importação continua sem criar cobrança (nada de cobrança
  falsa). Desde a 0164 a chegada não precisa dela para essas famílias.
- **Bebês** (nome, peso, sexo, parto): não entram; a família só ganha a data
  do nascimento.
- **Backup**: só a titular entra.
- Recebíveis e cobrança das vendas antigas: a 0169 grava valor e parcelas
  no contrato como histórico, sem gerar parcelas a receber.

## Perguntas em aberto

- Visitas de quem já teve alta: resolvido na 0168 (colunas na planilha). A
  Camila prefere a planilha; falta o Leo confirmar. Se ele preferir família
  por família, a branch `kz/importar-visitas-alta` é descartada.
- "Enfermeira designada" sem enfermeira na planilha continua aceita (como na
  0161). Exigir a enfermeira nessa etapa?

## Técnico

- Migrations: `supabase/migrations/0161_importar_cliente_legado.sql`,
  `supabase/migrations/0164_importar_cliente_nascida_enfermeira.sql`,
  `supabase/migrations/0168_importar_visitas_alta.sql`,
  `supabase/migrations/0169_importar_vendas.sql` e
  `supabase/migrations/0170_importar_prenatal.sql` (voltas em
  `supabase/voltas/`). Aplicar só depois de revisão.
- 0168: `api.importar_cliente_legado` ganha `primeira_visita`,
  `dias_atendimento` e `periodo_visitas`; o pacote do contrato é o vigente
  mais barato com esses dias; D1 e período vão para o acompanhamento (como
  `privado.aplicar_alta`) e `privado.gerar_visitas` marca as visitas. Com
  `app.importacao_legado = on`, `gerar_visitas` não cria a tarefa da família
  (que sai pelo envio automático, 0119). Devolve `visitas` no JSON. Teste:
  `supabase/tests/168_importar_visitas_alta.sql`.
- Função: `api.importar_cliente_legado(nome, telefone_e164, dpp, etapa,
data_nascimento, data_alta, enfermeira, primeira_visita, dias_atendimento,
periodo_visitas, p_valor_centavos, p_data_venda, p_pacote, p_forma_pagamento,
p_parcelas, p_versao_esperada, p_data_entrevista, p_dpp_ficha, p_maternidade,
p_tipo_de_parto)` (da quinta em diante opcionais),
  diretoria em AAL2. Devolve `familia_id`, `oportunidade_id`, `contrato_id`,
  `acompanhamento_id`, `designacao_id`, `visitas`, `pacote_versao_id` e
  `consulta_id` (nulo sem entrevista).
- Concorrência: a importação trava o telefone
  (`pg_advisory_xact_lock(hashtextextended('importar_legado:' || telefone, 0))`)
  antes de conferir se ele já existe. Duas importações do mesmo telefone ao
  mesmo tempo: a segunda espera e recebe `telefone_ja_cadastrado` (0169,
  0170 e a volta da 0170; teste
  `supabase/tests/170_importar_concorrencia_telefone.sql`, com dblink).
- 0170: `consulta_prenatal` com `status = 'realizada'`, `conduzida_por` nulo,
  `instrumento_versao` da única versão vigente de `DOC1_ENTREVISTA` e ficha
  no formato que o app lê e grava (`{"B": {campo: valor}}`, como
  `prenatal_salvar_campo` e `respostasDaFicha`). O plano falava em
  `ficha.blocos.B`, que o app não leria. Erros 22023 novos:
  `prenatal_incompleto`, `data_entrevista_invalida`, `tipo_de_parto_invalido`,
  `etapa_sem_consulta`, `dpp_conflitante`, `doc1_sem_versao_vigente` (sem
  exatamente uma versão vigente do DOC 1 com os campos do bloco B, nenhuma
  linha com entrevista entra). Teste: `supabase/tests/170_importar_prenatal.sql`.
  Volta: `supabase/voltas/0170_volta.sql` (restaura a função da 0169;
  consultas já importadas ficam).
- 0169: `privado.resolver_pacote_legado(pacote, dias, data)` é a regra do
  pacote, usada por `api.previa_pacote_legado` (prévia, `stable`, diretoria
  AAL2) e pela gravação. Erros 22023 novos: `valor_invalido`,
  `venda_incompleta`, `data_venda_invalida`, `forma_pagamento_invalida`,
  `parcelas_invalidas`, `pagamento_incoerente`, `pagamento_sem_valor`,
  `pacote_desconhecido`, `pacote_dias_incompativeis`,
  `pacote_sem_versao_vigente`, `pacote_ambiguo`, `versao_divergente`.
  Teste: `supabase/tests/169_importar_vendas.sql`. Volta:
  `supabase/voltas/0169_volta.sql` (restaura a função da 0168; contratos já
  importados ficam).
- Datas no INSERT da família: o gatilho `enfileirar_fato_operacao` é só de
  UPDATE, então nenhum fato vai para `privado.fato_operacao` e
  `aplicar_nascimento`/`aplicar_alta` não rodam. O cron
  `processar_designacoes` passa pela família com alta, mas `gerar_visitas`
  para sem o primeiro dia e o período (testado no 164).
- Designação: `privado.garantir_acompanhamento` e insert em
  `public.designacao` (titular, aceita, direta), sem `avancar_designacao` e sem
  aviso. O gatilho dos parabéns (0107, `privado.ao_aceitar_titular`) pula
  quando a variável de transação `app.importacao_legado` está `on`, ligada só
  em volta desse insert.
- Chegada: `privado.chegada_liberada` aceita contrato `assinado` com
  `assinado_fora_do_sistema = true` no lugar da cobrança paga. A coluna não
  tem grant de insert nem update para o app; só a importação grava true. A oportunidade nasce direto na etapa, como dona da
  tabela, sem `privado.transicionar`: passar pelas transições dispararia os
  ganchos de venda (link do formulário, Autentique, cobrança). O gatilho
  `privado.proteger_estado` só deixa o dono da tabela fazer isso; o app
  continua sem conseguir.
- `privado.pode_executar` (a porta de toda automação: motor, recálculos e
  `op_iniciar_automacao`) recusa regra com `automacao.usa_dpp` em família com
  `automacoes_dpp_ativas = false`, com `motivo_aborto = 'automacoes_dpp_desligadas'`.
- Tela: aba "Importar clientes" em Configurações
  (`src/modules/configuracoes/importar-clientes/`).
