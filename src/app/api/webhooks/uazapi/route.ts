import { receberWebhookUazapi } from "@/modules/isadora/webhook";

export const runtime = "nodejs";
// O processamento roda em `after()` depois da resposta e precisa caber aqui: a
// espera do agrupamento, o modelo com as ferramentas e as mensagens com
// "digitando". A trava da conversa (`agente_execucao_expira_segundos`) é maior.
export const maxDuration = 300;

/**
 * Webhook da UAZAPI do motor nativo da Isadora (PRD 11.15, D-31). Segredo no
 * cabeçalho `x-kz-uazapi-segredo` (`UAZAPI_WEBHOOK_SEGREDO`); se o provedor não
 * manda cabeçalho, ligue o caminho `/api/webhooks/uazapi/[segredo]`, que tem segredo
 * próprio (`UAZAPI_WEBHOOK_SEGREDO_CAMINHO`). Só age com
 * `parametro.agente_motor = 'nativo'`.
 */
export async function POST(requisicao: Request): Promise<Response> {
  return receberWebhookUazapi(requisicao, null);
}
