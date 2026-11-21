import { receberWebhookUazapi } from "@/modules/isadora/webhook";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Mesma rota de `/api/webhooks/uazapi`, com o segredo no caminho, para quando o
 * provedor não consegue mandar cabeçalho. O segredo é o de `UAZAPI_WEBHOOK_SEGREDO`,
 * comparado em tempo constante.
 */
export async function POST(
  requisicao: Request,
  contexto: { params: Promise<{ segredo: string }> },
): Promise<Response> {
  const { segredo } = await contexto.params;
  return receberWebhookUazapi(requisicao, segredo);
}
