import { NextResponse } from "next/server";
import { z } from "zod";
import { aplicarPar, buscaLigada } from "@/modules/crm/contrato/busca-autentique";
import { recusarSemDiretoria } from "@/modules/crm/ficha/anexos";
import { respostaErroBusca, SEM_CACHE } from "../resposta";

export const runtime = "nodejs";
export const maxDuration = 60;

const Corpo = z.object({
  venda: z.number().int().positive(),
  documentoId: z.uuid().or(z.string().regex(/^[0-9a-f]{64}$/)),
  conferido: z.literal("sim"),
});

/**
 * `POST /api/contratos/legados/autentique/aplicar`: liga UM par que a prévia
 * deu como pronto. JSON { venda, documentoId, conferido: "sim" }. O servidor
 * refaz a prévia e só grava se o par continua pronto com o mesmo documento.
 */
export async function POST(request: Request): Promise<Response> {
  if (!buscaLigada()) return new NextResponse(null, { status: 404 });
  const recusa = await recusarSemDiretoria(request);
  if (recusa) return recusa;
  let corpo: z.infer<typeof Corpo>;
  try {
    corpo = Corpo.parse(await request.json());
  } catch {
    return NextResponse.json(
      { erro: "Pedido inválido. Confirme a conferência do par." },
      { status: 400, headers: SEM_CACHE },
    );
  }
  try {
    const { sha256 } = await aplicarPar(corpo.venda, corpo.documentoId);
    return NextResponse.json(
      { sucesso: "PDF assinado ligado ao contrato.", venda: corpo.venda, sha256 },
      { headers: SEM_CACHE },
    );
  } catch (erro) {
    return respostaErroBusca(erro);
  }
}
