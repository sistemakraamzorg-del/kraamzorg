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
  reservaId: z.uuid(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  conferencia: z.object({
    titular: z.literal("sim"),
    contrato: z.literal("sim"),
    representante: z.literal("sim"),
  }),
});

/**
 * `POST /api/contratos/legados/autentique/aplicar`: liga UM par já revisado.
 * JSON { venda, documentoId, reservaId, sha256, conferencia: { titular,
 * contrato, representante: "sim" } }. O servidor refaz tudo e só grava com a
 * reserva desta sessão no prazo, o mesmo detalhe e os mesmos bytes.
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
    const { sha256 } = await aplicarPar(corpo);
    return NextResponse.json(
      { sucesso: "PDF assinado ligado ao contrato.", venda: corpo.venda, sha256 },
      { headers: SEM_CACHE },
    );
  } catch (erro) {
    return respostaErroBusca(erro);
  }
}
