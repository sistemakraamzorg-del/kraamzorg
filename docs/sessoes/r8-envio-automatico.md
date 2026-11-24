# R8: envio automático de formulário, link de pagamento e cartão de nascimento (D-35)

Branch `r8-envio-automatico`, a partir de `r7-isadora-nativa` (depende da UAZAPI ligada ao app).

## O que foi feito

- PRD: D-35 e C-51 (commit separado), ajuste do 4.1, das linhas `contrato_fechado` e `pos_assinatura` do 10.1 e do C-38.
- Migration `0095_envio_automatico.sql` (escrita, **não aplicada**):
  - `parametro.envio_automatico_tarefas`: chave do texto e a automação que liga e passa pelo freio (`link_pagamento` em `pos_assinatura`, `formulario_contrato` em `contrato_fechado`).
  - `public.envio_tarefa_preparar`, `_liberado` e `_registrar` (só `service_role`), no desenho da pesquisa (0078): uma tentativa por tarefa, texto aprovado, `pode_executar`, `pode_enviar_mensagem` e o freio de novo no instante de sair. O link de pagamento só sai com o contrato assinado, porque o texto agradece a assinatura.
  - `public.envio_tarefas_link_pagamento`: tarefas abertas do link de um contrato ou de uma cobrança.
  - `api.preparar_envio_arte` e `api.registrar_envio_arte` (comercial, coordenação e diretoria com AAL2 e acesso à família).
  - `mensagem_modelo.arte_boas_vindas_legenda` em rascunho.
- Adaptador de mensageria: `imagemBase64` no pedido; a `uazapi` manda por `/send/media` com legenda, e `manual` e `cloud_api` recusam imagem.
- `src/modules/mensageria/envio-automatico.ts`: o fluxo preparar, enviar e registrar, que nunca lança.
- Ligações:
  - Webhook da Autentique: com o contrato assinado, manda os links de pagamento abertos do contrato depois da resposta (`after`). Isso inclui os que o pedido gerou antes da assinatura.
  - Tela da cobrança ("Gerar o link"): tenta enviar na hora. A frase de sucesso diz se saiu.
  - Proposta e pedido ("Gerar o link"): tentam enviar o formulário pelo WhatsApp. Se sair, a tela mostra "Enviado à família pelo WhatsApp da Kraamzorg." e some o "Enviei"; se não, fica o wa.me de sempre.
  - Arte de boas-vindas (ficha e Radar): botão "Enviar pelo WhatsApp". A imagem só passa pela memória do servidor e é conferida como PNG até 2,9 MB.

## Comportamento até a aprovação dos textos

Nada sai sozinho enquanto `link_pagamento`, `formulario_contrato` e `arte_boas_vindas_legenda` estiverem em rascunho. Hoje os três estão em rascunho no seed, e o `link_pagamento` ainda tem [confirmar texto, Revisão 1]. Enquanto isso, tudo funciona como antes: tarefa humana com wa.me e Compartilhar ou Baixar na arte.

O envio também exige a conversa iniciada pela família no número da Kraamzorg (`pode_enviar_mensagem` no canal `uazapi`). Família que nunca escreveu continua na tarefa humana.

## Decisões

- [0096] Com `agente_modo = 'teste'` os envios automáticos só saem para `agente_whitelist`: o seed da homologação tem telefones fictícios que podem ser de alguém. Em `producao` não muda nada.

- O cartão nunca sai sozinho no registro do nascimento: a coordenação confere nome e foto e toca para enviar. Uma intercorrência ou perda logo depois do parto não pode receber comemoração.
- O envio é disparado pelo app, sem pg_net: `AUTOMACAO_INTERNO_TOKEN` não está na Vercel.
- Uma tentativa automática por tarefa. Gerar o link do formulário de novo para a mesma tarefa cai no wa.me.
- O eco da mensagem enviada (`track_source: kraamzorg-app`) é ignorado pelo webhook da Isadora (`eh_eco`): não grava duas vezes. Por isso o registro do envio aplica a mesma pausa da mensagem digitada pela equipe (`agente_pausa_humano_horas`, motivo `envio_do_sistema`), e a Isadora não responde por cima do link.
- Divergência com o PRD 4.1: a "Condição de produção do agente" ainda restringe a `uazapi` a homologação e avisos internos até a API oficial. A D-31 não tirou essa linha e a D-35 também não tira. Em produção, os envios da D-35 dependem da mesma decisão do Gabriel sobre essa condição.

## O que ficou de fora

- Envio automático do aviso de pagamento confirmado e do convite do portal: basta pôr a chave do texto em `envio_automatico_tarefas` quando o Leonardo quiser.
- O formato do `file` em base64 no `/send/media` da UAZAPI precisa de prova real. Se a UAZAPI recusar base64 puro, trocar por `data:image/png;base64,...`.

## Pendências novas

- Gabriel: revisar e aplicar a 0095 na homologação (SQL Editor) e depois regenerar `src/lib/db/types.ts`.
- Leonardo: aprovar `link_pagamento`, `formulario_contrato` e `arte_boas_vindas_legenda` (C-51).

## Como testar

```bash
pnpm vitest run src/modules/mensageria/envio-automatico.test.ts src/lib/messaging
supabase test db
```

Sem Docker, no Mac: `PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) LC_ALL=C supabase/sem-docker/scripts/iniciar.sh` e `resetar.sh`. O `pg_prove` não está instalado nesta máquina, então `supabase test db` (invariantes 1 a 3) e `pnpm e2e:offline` (invariante 4) **não rodaram**; as funções novas foram conferidas à mão numa transação desfeita no fim. A conferência cobriu: texto com `@@LINK@@`, a segunda chamada como `ja_tentado`, o registro como `sistema` com a tarefa concluída, o link sem contrato assinado recusado, o freio puxado antes do envio abortando e `authenticated` sem permissão. As funções do cartão foram conferidas como diretoria com AAL2: com a legenda em rascunho a resposta é `texto_nao_aprovado`; depois de aprovada, grava a mensagem `imagem` com autor e pausa a Isadora.

Roteiro manual na homologação, depois da 0095 e com os textos aprovados:

1. Proposta de uma família de teste que escreveu para o número: "Gerar o link". O WhatsApp de teste recebe o formulário.
2. Assinar o contrato na Autentique (sandbox). O link de pagamento chega sozinho.
3. Ficha de uma família com nascimento registrado: "Gerar arte de boas-vindas" e depois "Enviar pelo WhatsApp". A imagem chega com a legenda.
