import { NextResponse } from "next/server";
import { buscaLigada, previaBusca } from "@/modules/crm/contrato/busca-autentique";
import { recusarSemDiretoria } from "@/modules/crm/ficha/anexos";
import { respostaErroBusca, SEM_CACHE } from "../resposta";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * `POST /api/contratos/legados/autentique/previa`: só lê. Diretoria em AAL2,
 * mesma origem. Devolve as 14 vendas com estado e motivo (e o id da família,
 * para abrir a ficha na conferência), sem nome, contato, link ou PDF. Desligada por padrão.
 */
export async function POST(request: Request): Promise<Response> {
  if (!buscaLigada()) return new NextResponse(null, { status: 404 });
  const recusa = await recusarSemDiretoria(request);
  if (recusa) return recusa;
  try {
    const { resultados, diagnostico, pendencias } = await previaBusca();
    return NextResponse.json(
      {
        total: resultados.length,
        resultados: resultados.map((r) => ({
          venda: r.venda,
          familiaId: r.familiaId,
          estado: r.estado,
          motivo: r.motivo,
          candidatos: r.documentos.length,
          documento: r.documentos.length === 1 ? r.documentos[0] : null,
          assinaturaMae: r.assinaturaMae,
        })),
        // só contagens (8ª rodada): nenhum nome, e-mail ou id
        diagnostico,
        // 10ª rodada: quem falta assinar nos incompletos, só números
        pendencias,
      },
      { headers: SEM_CACHE },
    );
  } catch (erro) {
    return respostaErroBusca(erro);
  }
}
