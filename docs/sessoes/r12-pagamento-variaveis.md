# R12: aviso de pagamento confirmado e variáveis do envio automático

Migrations 0118, 0119 e 0120 (nenhuma aplicada em banco remoto). A 0120 corrige as duas anteriores depois da revisão, sem editá-las.

## O que sai sozinho, e quando

- `pagamento_confirmado` e `pagamento_confirmado_34s`: depois da baixa (InfinitePay) ou da assinatura com pagamento anterior (Autentique), pela automação `pagamento_confirmado`. O gatilho é o pagamento, nunca a DPP.
- Os dois textos seguem em rascunho: nada sai até o Leonardo aprovar. `alta_boas_vindas` também.
- Recusas que deixam a tarefa humana aberta e não gastam a tentativa: `texto_nao_aprovado`, `variavel_sem_valor`, `bebe_ja_nasceu`, `sem_telefone`, `fora_da_lista_de_teste`, `contrato_nao_assinado`.

## Travas da 0120

- Variável sem valor: a lista vem dos `{marcadores}` do texto, não da coluna `variaveis`.
- `{semanas}` só com DPP de hoje em diante e sem nascimento lançado.
- Bebê já nascido: o aviso de pagamento não sai sozinho.
- A busca das tarefas do aviso só devolve as criadas há menos de `parametro.envio_automatico_tarefa_idade_horas` (72, palpite).

## Limites conhecidos

- `envio_tarefa_registrar` recalcula as variáveis ao gravar a conversa. Se a semana virar ou a visita for remarcada entre o envio e o registro, a conversa mostra outro número ou data. Guardar o texto exigiria guardar a idade gestacional.
- `alta_boas_vindas` está no parâmetro, mas nenhum código chama o envio da tarefa `enviar_guia`: é inerte até alguém chamar.
- A regra "só conversa iniciada pela família" vale no canal `uazapi`. Em `cloud_api`, `privado.pode_enviar_mensagem` (0009, travada) não a exige.
- DPP vencida sem nascimento lançado: o texto `pagamento_confirmado` (sem `{semanas}`) ainda pode sair.
- `src/lib/db/types.ts` não lista essas funções (o envio chama por RPC sem tipo): nada a atualizar.

## [confirmar] para o capítulo 22 do PRD (não editado nesta sessão)

1. Leonardo: aprovar `pagamento_confirmado`, `pagamento_confirmado_34s` e `alta_boas_vindas` (o último diz "Te mandei o guia"; o envio manda só texto).
2. Leonardo: o valor de `envio_automatico_tarefa_idade_horas` (72 é palpite).
3. Leonardo: se o aviso com DPP vencida e bebê não lançado também fica com a pessoa.
4. Leonardo: ligar ou não `cloud_api` com modelo da Meta para esse aviso, sabendo que a regra da conversa iniciada pela família não vale nesse canal.
