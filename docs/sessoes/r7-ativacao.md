# R7: como ligar a Isadora nativa (homologação primeiro)

Roteiro único para tirar a Isadora do n8n e rodar dentro do app (UAZAPI + API da Anthropic). Junta o que está espalhado em `r7-nucleo.md`, `r7-agenda.md`, `r7-proativos.md` e `r7-prompt-roteiro.md`. Cada passo diz quem faz. Nada disso foi feito ainda em ambiente nenhum.

Enquanto `parametro.agente_motor` for `n8n`, aplicar o SQL e subir o código não muda nada para as famílias: o webhook do app responde sem agir e os jobs novos do `pg_cron` não chamam rota nenhuma.

## 1. Banco (Gabriel, SQL Editor da homologação)

Pré-requisito: R6 parte 4 (0090 e 0091) aplicada. O código do R7 chama `agente.gravar_transcricao_google` e `agente.reunioes_sem_transcricao`, que nascem na 0091.

Antes da parte 2, um backup: snapshot ou ponto de restauração (PITR) do Supabase da homologação.

Pacote em `~/Downloads/migrations-hml/r7` (fora do repositório), testado sobre um banco em 0091 com o seed da homologação:

1. `R7-parte1-enum.sql` sozinho (valor novo de enum `mesmo_dia`).
2. `R7-parte2-0092-0093b-0094.sql` numa execução (já vem com `begin` e `commit`; se der erro, nada fica gravado).

Depois, regenerar `src/lib/db/types.ts` contra a homologação.

## 2. Configuração no banco (Gabriel, como `postgres`, valores do cofre, nunca no repositório)

```sql
-- grupo de WhatsApp que recebe o aviso de reserva quando o registro de um alerta de saúde falha
update public.parametro
   set valor = jsonb_set(valor, '{grupo_reserva_jid}', to_jsonb('<jid do grupo>@g.us'::text))
 where chave = 'agente_textos_motor';

-- WhatsApp da coordenação (se ainda vazio desde o R6)
update public.parametro set valor = to_jsonb('<+55...>'::text) where chave = 'coordenacao_clinica_telefone';

-- rotas chamadas pelo pg_cron e o segredo delas (mesmo valor de CRON_SECRET na Vercel)
update public.parametro set valor = to_jsonb('https://<app-hml>/api/agente/proativos'::text) where chave = 'agente_rota_proativos';
update public.parametro set valor = to_jsonb('https://<app-hml>/api/agente/varredura'::text) where chave = 'agente_rota_varredura';
select vault.create_secret('<CRON_SECRET>', 'agente_rotas_segredo');

-- depoimentos autorizados para o D+3 (opcional; vazio, o D+3 usa o outro motivo)
update public.parametro set valor = '["<texto 1>", "<texto 2>"]' where chave = 'agente_depoimentos_aprovados';
```

Sem `grupo_reserva_jid`, um alerta de saúde cujo registro falhar só deixa log de erro. Não virar o motor sem ele.

## 3. Variáveis na Vercel (Gabriel, ambiente de homologação)

| Variável | De onde vem |
| :-- | :-- |
| `ANTHROPIC_API_KEY` | Console da Anthropic, conta da Kraamzorg (L-07 precisa estar decidida) |
| `AGENTE_DATABASE_URL` | Pooler do Supabase com o usuário `n8n_agente` e a senha do cofre, `?sslmode=require` |
| `UAZAPI_BASE_URL`, `UAZAPI_TOKEN` | Endereço da UAZAPI e token da instância da Isadora. O webhook confere cada entrega por esse token, que a UAZAPI manda no corpo (ela não manda cabeçalho próprio) |
| `UAZAPI_INSTANCIA` | Nome da instância no painel da UAZAPI |
| `UAZAPI_WEBHOOK_SEGREDO`, `UAZAPI_WEBHOOK_SEGREDO_CAMINHO` | Não precisa. Só para quem chamar a rota com cabeçalho ou com segredo no caminho |
| `AGENTE_URL_PUBLICA_MARKETING` | URL pública do bucket de marketing, sem barra final |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID` | Passo a passo em `r7-agenda.md`, seção "Como gerar o refresh token" |
| `CRON_SECRET` | Já existe; o mesmo valor vai no Vault (passo 2) |

Para testar sem família de verdade: `UAZAPI_ENVIO_SIMULADO=true`, `UAZAPI_URL_CAPTURA` e `GOOGLE_AGENDA_SIMULADA=1` (só valem com `NEXT_PUBLIC_APP_ENV=homologacao`).

## 4. Deploy, conexão e prova (Gabriel autoriza; custa chamadas reais da Anthropic)

1. Deploy do branch `r7-isadora-nativa` na homologação.
2. Em Configurações, aba "WhatsApp da Isadora" (diretoria com MFA): "Gerar QR code" e ler com o celular do número da Isadora (WhatsApp, Aparelhos conectados, Conectar um aparelho). A tela vira "Conectado" sozinha. Depois, "Receber as mensagens aqui" aponta o webhook da instância para este app (só o evento `messages`). Pela homologação ou produção: no computador local a UAZAPI não alcança o app.
3. Primeira chamada real: conferir que a API aceita os esquemas de `atualizar_ficha` e `transferir_para_equipe` (`propertyNames` do zod v4). Se recusar, trocar por `z.object({}).passthrough()`.
4. Rodar os 38 testes do roteiro: `ANTHROPIC_API_KEY=... RODAR_ISADORA_REAL=1 pnpm vitest run tests/agente-nativo`.

## 5. Virada (homologação, depois produção com o aceite)

Com `agente_motor = 'n8n'` o webhook do app responde sem gravar nada. Por isso a virada do motor e a troca do webhook acontecem juntas, nesta ordem:

1. Desligar no n8n os agendamentos de follow-up e de agenda (senão os dois motores mandam proativos). O fluxo 3 continua ligado por enquanto.
2. Marcar como processado o que o n8n já gravou (idempotente):
   ```sql
   insert into agente.entrada_processada (mensagem_id, conversa_id, estado)
   select m.id, m.conversa_id, 'processada' from public.mensagem m where m.direcao = 'entrada'
   on conflict (mensagem_id) do nothing;
   ```
3. `update public.parametro set valor = '"nativo"' where chave = 'agente_motor';`
4. Logo em seguida, na aba "WhatsApp da Isadora", tocar em "Receber as mensagens aqui" (aponta o webhook da instância para `https://<app>/api/webhooks/uazapi`).
5. Desligar o fluxo 3 no n8n.

Entre os passos 3 e 4 a mensagem que chegar ainda vai ao n8n, que grava e responde. A varredura do app só pega conversa sem resposta, então não responde de novo o que o n8n já respondeu. Fazer os passos 2 a 5 em poucos minutos, fora do horário de pico.

## 6. Voltar atrás

`update public.parametro set valor = '"n8n"' where chave = 'agente_motor';`, webhook da UAZAPI de volta para o n8n e fluxo 3 religado. O app para de responder e os jobs do `pg_cron` param de chamar as rotas na hora. Nenhuma migration precisa ser desfeita.

## 7. Monitorar nas primeiras semanas

- Logs de nível erro do motor (`console.error` na Vercel), em especial alerta de saúde sem aviso à equipe: depois de 3 tentativas a repetição para e só o log fica.
- Tarefas `envio_sem_registro` e `devolutiva_envio_sem_registro` (mensagem proativa que pode ter saído sem registro).
- Transferências com o resumo do teto de execuções (conversa com volume fora do comum).
- Gasto na console da Anthropic.

## Decisões que ainda esperam a Kraamzorg

| Item | Quem |
| :-- | :-- |
| L-07: Anthropic como processadora das conversas comerciais | Kraamzorg (jurídico) |
| Textos do D+7 (`cadencia_a_d7`, `cadencia_a_d7_sem_dpp`); depois disso, `update public.parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';` | Leonardo |
| Teto de execuções (20 por hora, 60 por dia) e o texto do resumo | Leonardo |
| Parcelas sem juros em 4 (hoje 3) | Leonardo |
| C-47: título do evento sem o nome da família | Leonardo e Edilaine |
| Nome da família no aviso de pedido para o mesmo dia | Edilaine |
| Textos novos em rascunho (`mensagem_modelo`) e o prompt v5 | Leonardo, Edilaine no clínico |
