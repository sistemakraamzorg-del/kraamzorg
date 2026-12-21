import { NextResponse } from "next/server";
import { z } from "zod";
import { buscaLigada, revisarPar } from "@/modules/crm/contrato/busca-autentique";
import { recusarSemDiretoria } from "@/modules/crm/ficha/anexos";
import { respostaErroBusca, SEM_CACHE } from "../resposta";

export const runtime = "nodejs";
export const maxDuration = 60;

const Corpo = z.object({
  venda: z.number().int().positive(),
  documentoId: z.uuid().or(z.string().regex(/^[0-9a-f]{64}$/)),
});

/**
 * `POST /api/contratos/legados/autentique/revisar`: confere um candidato,
 * reserva (15 min, esta sessão) e devolve o PDF para a conferência humana.
 * Cabeçalhos: x-reserva-id, x-pdf-sha256, x-reserva-expira. Não grava PDF.
 */
export async function POST(request: Request): Promise<Response> {
  if (!buscaLigada()) return new NextResponse(null, { status: 404 });
  const recusa = await recusarSemDiretoria(request);
  if (recusa) return recusa;
  let corpo: z.infer<typeof Corpo>;
  try {
    corpo = Corpo.parse(await request.json());
  } catch {
    return NextResponse.json({ erro: "Pedido inválido." }, { status: 400, headers: SEM_CACHE });
  }
  try {
    const r = await revisarPar(corpo.venda, corpo.documentoId);
    return new Response(r.bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        ...SEM_CACHE,
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "x-reserva-id": r.reservaId,
        "x-pdf-sha256": r.sha256,
        "x-reserva-expira": r.expiraEm,
      },
    });
  } catch (erro) {
    return respostaErroBusca(erro);
  }
}
