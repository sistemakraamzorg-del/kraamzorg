# Importar clientes que já assinaram fora do sistema

Respostas da Camila, 18/12, item 4. Aprovado pelo Gabriel em 18/12.

## Para quem é

Clientes que assinaram contrato antes do Kraamzorg OS. Elas entram direto na
etapa em que já estão, sem que o sistema mande nada para elas.

## Passo a passo (diretoria)

1. Abra a planilha modelo (`docs/modelo-importacao-clientes.csv`) e preencha
   uma cliente por linha: nome, telefone com DDD, data prevista do parto
   (dia/mês/ano) e a etapa em que ela está.
2. Salve como CSV.
3. No sistema, entre em **Configurações → Importar clientes** e escolha o
   arquivo. A tela pede o código do aplicativo de verificação.
4. Confira a prévia: cada linha mostra o que vai entrar, e as linhas com
   problema dizem o que corrigir.
5. Clique em **Confirmar e importar**. A tela mostra o resultado de cada linha.

## Etapas aceitas

Assinado, Venda realizada, Nota fiscal emitida, Aguardando consulta pré-natal,
Consulta pré-natal agendada, Consulta realizada, Enfermeira designada,
Aguardando nascimento. A coluna também aceita o código da etapa
(`aguardando_nascimento`). Etapas depois do nascimento ficam de fora, porque
pedem a data do nascimento e da alta, que a planilha não traz.

## O que o sistema faz com cada linha

- Cria a família, a mãe (contato principal, com o telefone) e a oportunidade
  no quadro de vendas, já na etapa informada. Na linha do tempo da família
  aparece a mudança de etapa com o motivo "importação".
- Cria o contrato com situação **assinado**, a data da importação como data
  de assinatura e a marca **assinado fora do sistema**
  (`contrato.assinado_fora_do_sistema`). Valor 0 e a versão de pacote vigente
  mais barata, porque a planilha não traz o pacote nem o valor.
- Desliga para a família as automações que nascem da DPP
  (`familia.automacoes_dpp_ativas = false`): régua de nutrição, alerta de 34
  semanas, check-in da DPP, DPP sem confirmação e DPP sem contato. As outras
  automações continuam valendo.

## O que o sistema NÃO faz

Não envia mensagem, não cria tarefa, cobrança, nota fiscal nem notificação,
não abre execução de automação e não chama o Autentique, o InfinitePay nem
nenhum serviço de fora. O teste `supabase/tests/161_importar_cliente_legado.sql`
conta as linhas de todas as tabelas do banco antes e depois da importação e
prova que só família, pessoa, oportunidade, contrato, linha do tempo e
auditoria ganham linhas.

## Recusas

- Telefone que já está no sistema: a linha não entra (sem duplicar família).
- Telefone repetido na própria planilha: a segunda linha não entra.
- Telefone, data ou etapa inválidos, nome vazio: a linha não entra.
- Quem não é diretoria, ou está sem o código do aplicativo: nada entra.

## Fica de fora desta versão

- **Cobrança já paga**: a importação não cria cobrança. Consequência: a
  chegada da enfermeira (0141) pede contrato assinado **e** cobrança paga, então
  para essas famílias a coordenação ou a diretoria libera a chegada à mão
  (botão de liberação manual, com justificativa).
- Pacote e valor reais do contrato: entram como 0 e a versão vigente mais
  barata. Ajustar depois, se o relatório de vendas precisar.

## Técnico

- Migration: `supabase/migrations/0161_importar_cliente_legado.sql`
  (volta: `supabase/voltas/0161_volta.sql`). Aplicar só depois de revisão.
- Função: `api.importar_cliente_legado(nome, telefone_e164, dpp, etapa)`,
  diretoria em AAL2. A oportunidade nasce direto na etapa, como dona da
  tabela, sem `privado.transicionar`: passar pelas transições dispararia os
  ganchos de venda (link do formulário, Autentique, cobrança). O gatilho
  `privado.proteger_estado` só deixa o dono da tabela fazer isso; o app
  continua sem conseguir.
- `privado.pode_executar` (a porta de toda automação: motor, recálculos e
  `op_iniciar_automacao`) recusa regra com `automacao.usa_dpp` em família com
  `automacoes_dpp_ativas = false`, com `motivo_aborto = 'automacoes_dpp_desligadas'`.
- Tela: aba "Importar clientes" em Configurações
  (`src/modules/configuracoes/importar-clientes/`).
