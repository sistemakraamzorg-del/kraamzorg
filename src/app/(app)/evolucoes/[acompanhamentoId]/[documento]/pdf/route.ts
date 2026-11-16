import { abrirPdfEvolucao } from "@/modules/assistencial/evolucao/pdf-rota";

export const runtime = "nodejs";

/** PDF da evolução (P41): só da versão aprovada (R6, ação 37); o já compartilhado sai por URL assinada curta. */
export async function GET(
  request: Request,
  context: { params: Promise<{ acompanhamentoId: string; documento: string }> },
): Promise<Response> {
  const { acompanhamentoId, documento } = await context.params;
  const previa = new URL(request.url).searchParams.get("previa") === "1";
  return abrirPdfEvolucao(acompanhamentoId, documento, previa);
}
