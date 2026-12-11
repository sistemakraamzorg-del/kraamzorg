# Diagnóstico da trava da conversa de teste da Edilaine (v5, item 7.7)

Conversa `11e77035-b8f4-490d-bb62-7c9b5819e705`. Evidências dos logs da Vercel, copiadas em 11/12 antes de expirarem. Só ids, horários e códigos de evento; nenhum texto.

## O que os logs mostram

| Quando (Brasília) | Evento | Detalhe |
| :-- | :-- | :-- |
| 01/12 14:26:37 | resposta_enviada | 3 mensagens e o PDF |
| 01/12 14:28:11 | ia_fora_do_ar | `silencio_sem_motivo` (o modelo devolveu `[SILENCIO]` para "Para mim") |
| 02/12 19:15:52 | ia_fora_do_ar | `silencio_sem_motivo` (de novo, para "Oi?", depois de "Devolver à Isadora") |
| 06/12 10:39:01, :07, :13 | parada | `humano_digitou`: três mensagens saíram do celular da Kraamzorg em 12 segundos |
| 07/12 10:16:24 | parada | `humano_digitou` |

Nos últimos dias não houve nenhum outro "IA fora do ar" fora dessa conversa.

## Causas

1. **01/12 e 02/12: silêncio sem motivo.** O modelo respondeu `[SILENCIO]` sem alerta de saúde e sem transferência. O motor trata isso como falha: abre "IA fora do ar" e pausa por 48 horas. A transferência ficava aberta depois de "Devolver à Isadora", e a ficha mostrava "Transferência aberta: sim" para a Isadora. Hipótese mais provável para o segundo silêncio: ela entendeu que a equipe estava cuidando e se calou.
2. **Por que continuou depois de 03/12.** As correções de 03/12 ficaram no código e não foram publicadas até 11/12: a segunda chance antes do silêncio, a 0103 (devolver fecha a transferência da falha e a ficha deixa de dizer "transferência aberta") e o erro de "Marcar como resolvida". Produção seguiu com o deploy de 01/12.
3. **06/12 e 07/12: pausa por mensagem do celular da Kraamzorg.** Três mensagens em 12 segundos, na primeira conversa da manhã. Isso parece resposta automática do WhatsApp Business com um texto que o sistema não reconhece como automático (hoje reconhece só a saudação e a ausência de 25/11). A consulta 2 de `diagnostico-edilaine.sql` confirma pelo texto.

## Troca de nome cria conversa nova?

Não. A Isadora atualiza o nome da mesma pessoa (`atualizar_ficha`). O rótulo "[TESTE arquivado]" não existe no sistema: alguém renomeou à mão os cadastros de 25/11 e 26/11, de antes do reset de conversa de teste. A consulta 1 de `diagnostico-edilaine.sql` mostra as conversas do mesmo telefone e de onde veio cada uma.

## O que foi corrigido

- Publicação das correções de 03/12.
- Refresh (0104): ao devolver, a Isadora responde na hora a última fala da família que ficou sem resposta.
- Falta, com o resultado da consulta 2: incluir o texto automático do WhatsApp Business na lista do `webhook.ts`.
