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
 *
 * Com `reserva` (busca na Autentique, 0174): liga pela reserva conferida
 * (api.ligar_pdf_legado_autentique). A reserva já segura o contrato, então
 * o caminho é exclusivo e uma recusa respondida apaga o objeto que este
 * envio criou (sem órfão).
 */
export async function anexarPdfLegado(entrada: {
  contratoId: string;
  familiaId: string;
  bytes: Uint8Array;
  sha256: string;
  reserva?: { id: string; documento: string; detalheSha256: string };
}): Promise<void> {
  const { contratoId, familiaId, bytes, sha256, reserva } = entrada;
  const cliente = await criarClienteServidor();
  const vincular = async () =>
    reserva
      ? exigir(
          await cliente.schema("api").rpc("ligar_pdf_legado_autentique", {
            p_reserva_id: reserva.id,
            p_contrato_id: contratoId,
            p_familia_id: familiaId,
            p_documento: reserva.documento,
            p_sha256: sha256,
            p_detalhe_sha256: reserva.detalheSha256,
            p_so_conferir: false,
          }),
          "api.ligar_pdf_legado_autentique",
        )
      : exigir(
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
    caminhoExclusivo: reserva !== undefined,
    bytes,
    sha256,
    vincular,
    confirmarVinculo,
  });
}
