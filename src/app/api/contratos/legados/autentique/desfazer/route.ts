import { NextResponse } from "next/server";
import { z } from "zod";
import { buscaLigada, desfazerPar } from "@/modules/crm/contrato/busca-autentique";
import { recusarSemDiretoria } from "@/modules/crm/ficha/anexos";
import { respostaErroBusca, SEM_CACHE } from "../resposta";

export const runtime = "nodejs";

const Corpo = z.object({ reservaId: z.uuid() });

/**
 * `POST /api/contratos/legados/autentique/desfazer`: volta seletiva de UMA
 * ligação do manifesto (0174). Só desliga no banco; o objeto privado fica.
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
    await desfazerPar(corpo.reservaId);
    return NextResponse.json({ sucesso: "Ligação desfeita." }, { headers: SEM_CACHE });
  } catch (erro) {
    return respostaErroBusca(erro);
  }
}
