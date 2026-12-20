import { NextResponse } from "next/server";
import { z } from "zod";
import {
  caminhoContrato,
  ErroPdfExistente,
  gravarPdfEVincular,
  obterArmazenamento,
} from "@/lib/armazenamento";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { exigir } from "@/lib/dados/supabase/comum";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import {
  lerPdfDoFormulario,
  recusarSemDiretoria,
  respostaErroAnexo,
} from "@/modules/crm/ficha/anexos";

export const runtime = "nodejs";

/**
 * `POST /api/contratos/[id]/assinado` (0172, caminho manual): a diretoria
 * anexa o PDF assinado do contrato da venda legada (assinado fora do
 * sistema). Multipart com `familiaId`, `arquivo` e `conferido=sim` (quem
 * envia conferiu as assinaturas e a titular no PDF). Antes de gravar, o
 * contrato tem de ser o da família e estar assinado. Grava em
 * contratos/<id>-assinado.pdf sem sobrescrever; o banco
 * (`api.anexar_pdf_contrato_legado`) trava o contrato e confere o resto.
 * Se ele falha, confere se o vínculo ficou (resposta perdida) e só apaga o
 * objeto novo com certeza de que não ficou. Se o objeto já existia, só liga
 * quando é o mesmo arquivo (mesmo sha256); nunca troca. Não fala com
 * a Autentique e não muda o webhook.
 */
export async function POST(
  request: Request,
  contexto: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await contexto.params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ erro: "Contrato inválido." }, { status: 404 });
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
  const familiaId = z.uuid().safeParse(formulario.get("familiaId"));
  if (!familiaId.success) {
    return NextResponse.json(
      { erro: "Atualize a tela e tente de novo." },
      { status: 400 },
    );
  }
  if (formulario.get("conferido") !== "sim") {
    return NextResponse.json(
      {
        erro: "Confirme que conferiu no PDF as assinaturas e o nome da gestante.",
      },
      { status: 400 },
    );
  }
  const pdf = await lerPdfDoFormulario(formulario);
  if (!pdf.ok) return pdf.resposta;

  try {
    const { contratos } = await obterRepositorios();
    const situacao = await contratos.obterSituacao(familiaId.data);
    if (situacao.contrato?.id !== id) {
      return NextResponse.json(
        { erro: "Este contrato não é desta família. Nada foi guardado." },
        { status: 409 },
      );
    }
    if (situacao.contrato.status !== "assinado") {
      return NextResponse.json(
        { erro: "O contrato ainda não está assinado. Nada foi guardado." },
        { status: 409 },
      );
    }
  } catch (erro) {
    return respostaErroAnexo(erro);
  }

  const cliente = await criarClienteServidor();
  const vincular = async () =>
    exigir(
      await cliente.schema("api").rpc("anexar_pdf_contrato_legado", {
        p_contrato_id: id,
        p_familia_id: familiaId.data,
        p_sha256: pdf.sha256,
      }),
      "api.anexar_pdf_contrato_legado",
    );
  // o contrato já aponta para este caminho com este sha256? (leitura com RLS)
  const confirmarVinculo = async () => {
    const { data: k, error } = await cliente
      .from("contrato")
      .select("pdf_path, pdf_assinado_sha256")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error("contrato: leitura falhou");
    return (
      k?.pdf_path === caminhoContrato(id, true) &&
      k.pdf_assinado_sha256 === pdf.sha256
    );
  };
  try {
    await gravarPdfEVincular({
      armazenamento: obterArmazenamento(),
      caminho: caminhoContrato(id, true),
      bytes: pdf.bytes,
      sha256: pdf.sha256,
      vincular,
      confirmarVinculo,
    });
  } catch (erro) {
    if (erro instanceof ErroPdfExistente) {
      return NextResponse.json(
        {
          erro: "Já existe outro PDF guardado para este contrato. Nada foi trocado; peça a revisão à equipe técnica.",
        },
        { status: 409 },
      );
    }
    return respostaErroAnexo(erro);
  }
  return NextResponse.json({ sucesso: "PDF assinado guardado no contrato." });
}
