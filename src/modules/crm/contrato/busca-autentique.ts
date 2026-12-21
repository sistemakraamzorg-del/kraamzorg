import "server-only";
import { LIMITE_PDF_BYTES, lerPdfEnviado } from "@/lib/armazenamento";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import {
  baixarPdfAssinadoEstrito,
  buscarDocumento,
  ErroApiAutentique,
  listarDocumentos,
} from "@/lib/integracoes/autentique/cliente";
import type { DocumentoAutentique } from "@/lib/integracoes/autentique/tipos";
import { anexarPdfLegado } from "./anexar-legado";
import {
  casarLote,
  diaEmSaoPaulo,
  type ContratoDoLote,
  type ResultadoCasamento,
} from "./casar-legado";
import { LOTE_LEGADO_2012 } from "./lote-legado-2012";

/**
 * Busca dos PDFs assinados das 14 vendas antigas na Autentique (plano do
 * Analisador, 21/12). Só lê a Autentique (documents, document e GET do PDF)
 * e só grava pelo mesmo caminho do anexo manual (0172), um contrato por vez.
 * Desligada sem AUTENTIQUE_BUSCA_LEGADOS=ligada.
 */

export class ErroBusca extends Error {
  constructor(readonly codigo: string) {
    super(codigo);
    this.name = "ErroBusca";
  }
}

export function buscaLigada(): boolean {
  return process.env.AUTENTIQUE_BUSCA_LEGADOS === "ligada";
}

function tokenAutentique(): string {
  const token = process.env.AUTENTIQUE_API_TOKEN?.trim();
  if (!token) throw new ErroBusca("autentique_sem_token");
  return token;
}

/** Lê do banco (sessão da diretoria) e confere o lote inteiro antes de tudo. */
export async function carregarLote(): Promise<ContratoDoLote[]> {
  const cliente = await criarClienteServidor();
  const ids = LOTE_LEGADO_2012.map((x) => x.contratoId);
  const { data: contratos, error } = await cliente
    .from("contrato")
    .select(
      "id, familia_id, status, assinado_fora_do_sistema, autentique_doc_id, pdf_path, pdf_assinado_sha256, assinado_em",
    )
    .in("id", ids);
  if (error) throw new ErroBusca("leitura_contratos");
  const familias = LOTE_LEGADO_2012.map((x) => x.familiaId);
  const { data: maes, error: erroMaes } = await cliente
    .from("pessoa")
    .select("familia_id, nome, email")
    .eq("papel", "mae")
    .in("familia_id", familias);
  if (erroMaes) throw new ErroBusca("leitura_maes");

  if (new Set(ids).size !== 14 || (contratos ?? []).length !== 14) {
    throw new ErroBusca("lote_divergente");
  }
  return LOTE_LEGADO_2012.map((item) => {
    const k = contratos!.find((c) => c.id === item.contratoId);
    const daFamilia = (maes ?? []).filter((m) => m.familia_id === item.familiaId);
    if (
      !k ||
      k.familia_id !== item.familiaId ||
      k.status !== "assinado" ||
      !k.assinado_fora_do_sistema ||
      k.autentique_doc_id !== null ||
      !k.assinado_em ||
      daFamilia.length !== 1
    ) {
      throw new ErroBusca("lote_divergente");
    }
    return {
      venda: item.venda,
      contratoId: item.contratoId,
      familiaId: item.familiaId,
      nomeMae: daFamilia[0]!.nome,
      emailMae: daFamilia[0]!.email ?? null,
      dataVenda: diaEmSaoPaulo(k.assinado_em),
      jaTemPdf: k.pdf_path !== null || k.pdf_assinado_sha256 !== null,
    };
  });
}

const POR_PAGINA = 60;
const MAX_PAGINAS = 50; // ponytail: até 3.000 documentos; acima disso, recusa

async function comTentativas<T>(chamada: () => Promise<T>): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await chamada();
    } catch (erro) {
      const definitivo = erro instanceof ErroApiAutentique && erro.definitivo;
      if (definitivo || tentativa >= 2) throw erro;
      await new Promise((r) => setTimeout(r, 2000 * (tentativa + 1)));
    }
  }
}

/**
 * Índice completo da conta (sem sandbox). Página repetida, parcial, total que
 * muda no meio ou ids repetidos impedem seguir.
 */
export async function indiceCompleto(
  fetchImpl?: typeof fetch,
): Promise<DocumentoAutentique[]> {
  const opcoes = { token: tokenAutentique(), fetchImpl };
  const primeira = await comTentativas(() => listarDocumentos(opcoes, 1, POR_PAGINA));
  const total = primeira.total;
  const paginas = Math.ceil(total / POR_PAGINA);
  if (paginas > MAX_PAGINAS) throw new ErroBusca("indice_grande_demais");
  const todos = [...primeira.documentos];
  for (let p = 2; p <= paginas; p++) {
    const pagina = await comTentativas(() => listarDocumentos(opcoes, p, POR_PAGINA));
    if (pagina.total !== total) throw new ErroBusca("indice_instavel");
    todos.push(...pagina.documentos);
  }
  const ids = new Set(todos.map((d) => d.id));
  const conferencia = await comTentativas(() => listarDocumentos(opcoes, 1, POR_PAGINA));
  if (ids.size !== todos.length || ids.size !== total || conferencia.total !== total) {
    throw new ErroBusca("indice_instavel");
  }
  return todos;
}

export async function previaBusca(fetchImpl?: typeof fetch): Promise<ResultadoCasamento[]> {
  const lote = await carregarLote();
  return casarLote(lote, await indiceCompleto(fetchImpl));
}

/**
 * Liga um par confirmado. Refaz a prévia inteira no servidor: o par tem de
 * continuar "pronto" com o mesmo documento. Relê o documento, baixa o PDF
 * assinado com o download estrito, confere o PDF e grava pelo caminho do
 * anexo manual. Não preenche autentique_doc_id nem muda status ou etapa.
 */
export async function aplicarPar(
  venda: number,
  documentoId: string,
  fetchImpl?: typeof fetch,
): Promise<{ sha256: string }> {
  const resultado = (await previaBusca(fetchImpl)).find((r) => r.venda === venda);
  if (!resultado) throw new ErroBusca("venda_fora_do_lote");
  if (resultado.estado !== "pronto" || resultado.documentos[0] !== documentoId) {
    throw new ErroBusca("par_nao_confirmado");
  }
  const doc = await comTentativas(() =>
    buscarDocumento({ token: tokenAutentique(), fetchImpl }, documentoId),
  );
  if (doc.id !== documentoId || !doc.concluido || !doc.arquivoAssinadoUrl) {
    throw new ErroBusca("documento_incompleto");
  }
  const bytes = await baixarPdfAssinadoEstrito(
    doc.arquivoAssinadoUrl,
    LIMITE_PDF_BYTES,
    fetchImpl,
  );
  const pdf = await lerPdfEnviado(
    new File([bytes as Uint8Array<ArrayBuffer>], "assinado.pdf", {
      type: "application/pdf",
    }),
  );
  if (!pdf.ok) throw new ErroBusca("pdf_invalido");
  await anexarPdfLegado({
    contratoId: resultado.contratoId,
    familiaId: resultado.familiaId,
    bytes: pdf.bytes,
    sha256: pdf.sha256,
  });
  return { sha256: pdf.sha256 };
}
