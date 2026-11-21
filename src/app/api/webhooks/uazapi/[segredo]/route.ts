import { receberWebhookUazapi } from "@/modules/isadora/webhook";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Mesma rota de `/api/webhooks/uazapi`, com o segredo no caminho, para quando o
 * provedor não consegue mandar cabeçalho. Desligada por padrão: responde 404
 * enquanto `UAZAPI_WEBHOOK_SEGREDO_CAMINHO` estiver vazia. O segredo do caminho é
 * separado do segredo do cabeçalho (`UAZAPI_WEBHOOK_SEGREDO`) porque o caminho da
 * URL fica registrado em log de acesso (hospedagem, proxy, painel do provedor):
 * trate-o como exposto e troque com frequência. Comparado em tempo constante.
 */
export async function POST(
  requisicao: Request,
  contexto: { params: Promise<{ segredo: string }> },
): Promise<Response> {
  const { segredo } = await contexto.params;
  return receberWebhookUazapi(requisicao, segredo);
}
