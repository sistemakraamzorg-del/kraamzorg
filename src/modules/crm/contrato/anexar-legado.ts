import "server-only";
import {
  caminhoContrato,
  gravarPdfEVincular,
  obterArmazenamento,
} from "@/lib/armazenamento";
import { exigir } from "@/lib/dados/supabase/comum";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";

/**
 * Grava o PDF assinado da venda antiga em contratos/<id>-assinado.pdf, sem
 * sobrescrever, e liga pelo banco (api.anexar_pdf_contrato_legado, 0172),
 * com a sessão de quem pediu. Comum ao anexo manual e à busca na
 * Autentique. Se o banco falha, confere se o vínculo ficou (resposta
 * perdida) e só apaga o objeto novo com certeza; objeto que já existia só
 * liga se for o mesmo arquivo. Lança ErroPdfExistente quando há outro PDF.
 */
export async function anexarPdfLegado(entrada: {
  contratoId: string;
  familiaId: string;
  bytes: Uint8Array;
  sha256: string;
}): Promise<void> {
  const { contratoId, familiaId, bytes, sha256 } = entrada;
  const cliente = await criarClienteServidor();
  const vincular = async () =>
    exigir(
      await cliente.schema("api").rpc("anexar_pdf_contrato_legado", {
        p_contrato_id: contratoId,
        p_familia_id: familiaId,
        p_sha256: sha256,
      }),
      "api.anexar_pdf_contrato_legado",
    );
  // o contrato já aponta para este caminho com este sha256? (leitura com RLS)
  const confirmarVinculo = async () => {
    const { data: k, error } = await cliente
      .from("contrato")
      .select("pdf_path, pdf_assinado_sha256")
      .eq("id", contratoId)
      .maybeSingle();
    if (error) throw new Error("contrato: leitura falhou");
    return (
      k?.pdf_path === caminhoContrato(contratoId, true) &&
      k.pdf_assinado_sha256 === sha256
    );
  };
  await gravarPdfEVincular({
    armazenamento: obterArmazenamento(),
    caminho: caminhoContrato(contratoId, true),
    bytes,
    sha256,
    vincular,
    confirmarVinculo,
  });
}
