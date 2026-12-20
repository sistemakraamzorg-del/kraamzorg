import { NextResponse } from "next/server";
import { z } from "zod";
import {
  caminhoAnexoFamilia,
  gravarPdfEVincular,
  obterArmazenamento,
} from "@/lib/armazenamento";
import { exigir } from "@/lib/dados/supabase/comum";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import {
  lerPdfDoFormulario,
  listarAnexosFamilia,
  recusarSemDiretoria,
  respostaErroAnexo,
} from "@/modules/crm/ficha/anexos";

export const runtime = "nodejs";

/**
 * `POST /api/familias/[id]/anexos` (0171): a diretoria anexa um PDF à família.
 * Rota e não Server Action porque a ação corta o corpo em 1 MB. Ordem:
 * sessão e papel, PDF pelo conteúdo e tamanho, o banco autoriza (lista da
 * família), grava em familias/<família>/<anexo>.pdf sem sobrescrever e só
 * então registra; se o registro falha, confere se o anexo ficou (resposta
 * perdida) e só apaga o objeto novo quando tem certeza de que não ficou.
 */
export async function POST(
  request: Request,
  contexto: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await contexto.params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ erro: "Família inválida." }, { status: 404 });
  }
  const recusa = await recusarSemDiretoria(request);
  if (recusa) return recusa;

  let formulario: FormData;
  try {
    formulario = await request.formData();
  } catch {
    return NextResponse.json(
      { erro: "O arquivo não chegou inteiro. Tente de novo." },
      { status: 400 },
    );
  }
  const pdf = await lerPdfDoFormulario(formulario);
  if (!pdf.ok) return pdf.resposta;

  const cliente = await criarClienteServidor();
  const anexoId = crypto.randomUUID();
  try {
    await listarAnexosFamilia(cliente, id);
    await gravarPdfEVincular({
      armazenamento: obterArmazenamento(),
      caminho: caminhoAnexoFamilia(id, anexoId),
      caminhoExclusivo: true,
      bytes: pdf.bytes,
      sha256: pdf.sha256,
      vincular: async () =>
        exigir(
          await cliente.schema("api").rpc("registrar_familia_anexo", {
            familia_id: id,
            anexo_id: anexoId,
            bytes: pdf.bytes.length,
            sha256: pdf.sha256,
          }),
          "api.registrar_familia_anexo",
        ),
      // o anexo com este id e este sha256 já está na família?
      confirmarVinculo: async () =>
        (await listarAnexosFamilia(cliente, id)).some(
          (a) => a.id === anexoId && a.sha256 === pdf.sha256,
        ),
    });
  } catch (erro) {
    return respostaErroAnexo(erro);
  }
  return NextResponse.json({ sucesso: "PDF anexado à família." });
}
