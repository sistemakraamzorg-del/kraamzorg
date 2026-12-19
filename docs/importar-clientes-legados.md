# Importar clientes que já assinaram fora do sistema

Respostas da Camila, 18/12, item 4. Aprovado pelo Gabriel em 18/12.
Ampliado em 19/12 (pedido da Camila): bebê já nascido, enfermeira e chegada
sem liberação manual (migration 0164).

## Para quem é

Clientes que assinaram contrato antes do Kraamzorg OS. Elas entram direto na
etapa em que já estão, sem que o sistema mande nada para elas.

## Passo a passo (diretoria)

1. Abra a planilha modelo (`docs/modelo-importacao-clientes.csv`) e preencha
   uma cliente por linha: nome, telefone com DDD, data prevista do parto
   (dia/mês/ano) e a etapa em que ela está. Se precisar, preencha também
   `data_nascimento`, `data_alta` (dia/mês/ano) e `enfermeira` (nome como
   está no cadastro da equipe, ou o e-mail dela). Planilha antiga, só com as
   quatro primeiras colunas, continua valendo.
2. Salve como CSV.
3. No sistema, entre em **Configurações → Importar clientes** e escolha o
   arquivo. A tela pede o código do aplicativo de verificação.
4. Confira a prévia: cada linha mostra o que vai entrar, e as linhas com
   problema dizem o que corrigir.
5. Clique em **Confirmar e importar**. A tela mostra o resultado de cada linha.

## Colunas

| Coluna            | Obrigatória | Formato                                                                              |
| ----------------- | ----------- | ------------------------------------------------------------------------------------ |
| `nome`            | sim         | até 120 letras                                                                       |
| `telefone`        | sim         | DDD e número                                                                         |
| `dpp`             | sim         | dia/mês/ano, de 2 meses atrás a 10 à frente (com nascimento, até 2 meses antes dele) |
| `etapa`           | sim         | nome da etapa na tela ou o código                                                    |
| `data_nascimento` | pela etapa  | dia/mês/ano, de hoje até 3 meses atrás                                               |
| `data_alta`       | pela etapa  | dia/mês/ano, não no futuro nem antes do nascimento                                   |
| `enfermeira`      | não         | nome ou e-mail de uma enfermeira ativa                                               |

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

## O que o sistema faz com cada linha

- Cria a família, a mãe (contato principal, com o telefone) e a oportunidade
  no quadro de vendas, já na etapa informada. Na linha do tempo da família
  aparece a mudança de etapa com o motivo "importação".
- Cria o contrato com situação **assinado**, a data da importação como data
  de assinatura e a marca **assinado fora do sistema**
  (`contrato.assinado_fora_do_sistema`). Valor 0 e a versão de pacote vigente
  mais barata, porque a planilha não traz o pacote nem o valor.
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

Não envia mensagem, não cria tarefa (nem a dos parabéns pelo nascimento),
cobrança, nota fiscal, visita nem notificação, não abre execução de automação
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
- **Visitas**: a importação não marca as visitas (D1 a D6/D12). Para quem já
  teve alta, falta o primeiro dia e o período, que a planilha não traz. Ver
  "Perguntas em aberto".
- **Bebês** (nome, peso, sexo, parto): não entram; a família só ganha a data
  do nascimento.
- **Backup**: só a titular entra.
- Pacote e valor reais do contrato: entram como 0 e a versão vigente mais
  barata. Ajustar depois, se o relatório de vendas precisar.

## Perguntas em aberto

- Famílias já com alta (Atendimento liberado): as visitas não existem e a
  enfermeira só registra chegada em visita marcada. Registrar a alta de novo
  pela tela não gera as visitas, porque a data já está gravada. Precisa de
  colunas `primeira_visita` e `periodo` na planilha (e a importação marcar as
  visitas), ou de um ajuste em `api.registrar_alta`. Decidir com a Camila.
- "Enfermeira designada" sem enfermeira na planilha continua aceita (como na
  0161). Exigir a enfermeira nessa etapa?

## Técnico

- Migrations: `supabase/migrations/0161_importar_cliente_legado.sql` e
  `supabase/migrations/0164_importar_cliente_nascida_enfermeira.sql` (voltas
  em `supabase/voltas/`). Aplicar só depois de revisão.
- Função: `api.importar_cliente_legado(nome, telefone_e164, dpp, etapa,
data_nascimento, data_alta, enfermeira)` (as três últimas opcionais),
  diretoria em AAL2.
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
