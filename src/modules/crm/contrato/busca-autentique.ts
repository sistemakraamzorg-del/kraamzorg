import "server-only";
import { createHash } from "node:crypto";
import { LIMITE_PDF_BYTES, lerPdfEnviado } from "@/lib/armazenamento";
import { exigir } from "@/lib/dados/supabase/comum";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import {
  baixarPdfAssinadoEstrito,
  buscarDocumento,
  emailDaContaConectada,
  ErroApiAutentique,
  listarDocumentos,
} from "@/lib/integracoes/autentique/cliente";
import type { DocumentoAutentique } from "@/lib/integracoes/autentique/tipos";
import { anexarPdfLegado } from "./anexar-legado";
import {
  casarLote,
  detalheCanonico,
  diaEmSaoPaulo,
  diagnosticoIndice,
  pendenciaDaContaConectada,
  pendenciasDosIncompletos,
  type DiagnosticoIndice,
  type PendenciasIncompletos,
  type ContratoDoLote,
  type ResultadoCasamento,
} from "./casar-legado";
import { LOTE_LEGADO_2012 } from "./lote-legado-2012";

/**
 * Busca dos PDFs assinados das 14 vendas antigas na Autentique (plano do
 * Analisador, 21/12). Só lê a Autentique (documents, document e GET do PDF).
 * Nada liga sozinho: prévia aponta candidatos; revisar baixa o PDF, reserva
 * (0174) e devolve o PDF para conferência humana; aplicar exige a mesma
 * sessão, a reserva no prazo, o mesmo detalhe e os mesmos bytes, e só então
 * grava. Desligada sem AUTENTIQUE_BUSCA_LEGADOS=ligada.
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

/**
 * Etapa interna onde um erro inesperado nasceu. Vai para o log da rota no
 * lugar da mensagem, do nome ou do stack da exceção (que podem ter dado de
 * pessoa ou link). A etapa mais interna vence.
 */
export type EtapaBusca = "lote" | "indice" | "casamento" | "documento" | "download" | "reserva" | "ligar" | "desfazer";
const ETAPA_DO_ERRO = new WeakMap<object, EtapaBusca>();

async function naEtapa<T>(etapa: EtapaBusca, chamada: () => T | Promise<T>): Promise<T> {
  try {
    return await chamada();
  } catch (erro) {
    if (typeof erro === "object" && erro !== null && !ETAPA_DO_ERRO.has(erro)) ETAPA_DO_ERRO.set(erro, etapa);
    throw erro;
  }
}

export function etapaDoErro(erro: unknown): EtapaBusca | "fora" {
  return (typeof erro === "object" && erro !== null && ETAPA_DO_ERRO.get(erro)) || "fora";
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
      // só falha passageira da Autentique tenta de novo; erro de código não
      const passageiro = erro instanceof ErroApiAutentique && !erro.definitivo;
      if (!passageiro || tentativa >= 2) throw erro;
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

/**
 * E-mail da conta conectada (`me`). Se a Autentique não responder, segue sem
 * ele: nada é tolerado (regra estrita) e o diagnóstico fica indeterminado.
 */
async function contaConectada(fetchImpl?: typeof fetch): Promise<string | null> {
  return naEtapa("indice", () =>
    emailDaContaConectada({ token: tokenAutentique(), fetchImpl }).catch((erro) => {
      if (erro instanceof ErroApiAutentique) return null;
      throw erro;
    }),
  );
}

export async function previaBusca(
  fetchImpl?: typeof fetch,
): Promise<{ resultados: ResultadoCasamento[]; diagnostico: DiagnosticoIndice; pendencias: PendenciasIncompletos }> {
  const lote = await naEtapa("lote", carregarLote);
  const indice = await naEtapa("indice", () => indiceCompleto(fetchImpl));
  const emailConta = await contaConectada(fetchImpl);
  return naEtapa("casamento", () => {
    const resultados = casarLote(lote, indice, emailConta);
    return {
      resultados,
      diagnostico: diagnosticoIndice(lote, indice),
      pendencias: pendenciasDosIncompletos(resultados, indice, emailConta),
    };
  });
}

interface ParConferido {
  item: ContratoDoLote;
  documento: DocumentoAutentique;
  detalheSha256: string;
  bytes: Uint8Array;
  sha256: string;
}

/**
 * Refaz tudo no servidor: a prévia inteira (o par continua candidato com o
 * mesmo documento), o detalhe do documento casado de novo contra a mãe do
 * cadastro (outra titular no detalhe recusa), o download estrito e a
 * conferência do PDF.
 */
async function conferirPar(
  venda: number,
  documentoId: string,
  fetchImpl?: typeof fetch,
): Promise<ParConferido> {
  const lote = await naEtapa("lote", carregarLote);
  const item = lote.find((k) => k.venda === venda);
  if (!item) throw new ErroBusca("venda_fora_do_lote");
  const indice = await naEtapa("indice", () => indiceCompleto(fetchImpl));
  const emailConta = await contaConectada(fetchImpl);
  const resultado = (await naEtapa("casamento", () => casarLote(lote, indice, emailConta))).find(
    (r) => r.venda === venda,
  )!;
  if (resultado.estado !== "candidato" || resultado.documentos[0] !== documentoId) {
    throw new ErroBusca("par_nao_confirmado");
  }
  const documento = await naEtapa("documento", () =>
    comTentativas(() => buscarDocumento({ token: tokenAutentique(), fetchImpl }, documentoId)),
  );
  const concluidoOuTolerado = documento.concluido || pendenciaDaContaConectada(documento, emailConta) !== null;
  if (documento.id !== documentoId || !concluidoOuTolerado || !documento.arquivoAssinadoUrl) {
    throw new ErroBusca("documento_incompleto");
  }
  const deNovo = (await naEtapa("casamento", () => casarLote([item], [documento], emailConta)))[0]!;
  if (deNovo.estado !== "candidato" || deNovo.documentos[0] !== documentoId) {
    throw new ErroBusca("detalhe_divergente");
  }
  const url = documento.arquivoAssinadoUrl;
  const pdf = await naEtapa("download", async () => {
    const baixado = await baixarPdfAssinadoEstrito(url, LIMITE_PDF_BYTES, fetchImpl);
    return lerPdfEnviado(
      new File([baixado as Uint8Array<ArrayBuffer>], "assinado.pdf", { type: "application/pdf" }),
    );
  });
  if (!pdf.ok) throw new ErroBusca("pdf_invalido");
  const detalheSha256 = await naEtapa("documento", () =>
    createHash("sha256").update(detalheCanonico(documento)).digest("hex"),
  );
  return {
    item,
    documento,
    detalheSha256,
    bytes: pdf.bytes,
    sha256: pdf.sha256,
  };
}

/**
 * Passo 1 do par: confere, reserva no banco (documento, contrato e sha256,
 * 15 min, só esta sessão) e devolve os bytes para a conferência humana da
 * titular, do contrato e do representante da Kraamzorg. Não grava PDF.
 */
export async function revisarPar(
  venda: number,
  documentoId: string,
  fetchImpl?: typeof fetch,
): Promise<{ bytes: Uint8Array; sha256: string; reservaId: string; expiraEm: string }> {
  const par = await conferirPar(venda, documentoId, fetchImpl);
  const r = await naEtapa("reserva", async () => {
    const cliente = await criarClienteServidor();
    return exigir(
      await cliente.schema("api").rpc("reservar_pdf_legado_autentique", {
        p_contrato_id: par.item.contratoId,
        p_familia_id: par.item.familiaId,
        p_documento: documentoId,
        p_sha256: par.sha256,
        p_detalhe_sha256: par.detalheSha256,
      }),
      "api.reservar_pdf_legado_autentique",
    ) as unknown as { reserva_id: string; expira_em: string };
  });
  return { bytes: par.bytes, sha256: par.sha256, reservaId: r.reserva_id, expiraEm: r.expira_em };
}

/**
 * Passo 2 do par, depois da conferência humana: refaz a conferência, exige
 * os mesmos bytes revisados, confere a reserva no banco antes do upload e
 * liga pela reserva. Não preenche autentique_doc_id nem muda status.
 */
export async function aplicarPar(
  entrada: { venda: number; documentoId: string; reservaId: string; sha256: string },
  fetchImpl?: typeof fetch,
): Promise<{ sha256: string }> {
  const par = await conferirPar(entrada.venda, entrada.documentoId, fetchImpl);
  if (par.sha256 !== entrada.sha256) throw new ErroBusca("pdf_mudou");
  const reserva = { id: entrada.reservaId, documento: entrada.documentoId, detalheSha256: par.detalheSha256 };
  await naEtapa("ligar", async () => {
    const cliente = await criarClienteServidor();
    exigir(
      await cliente.schema("api").rpc("ligar_pdf_legado_autentique", {
        p_reserva_id: reserva.id,
        p_contrato_id: par.item.contratoId,
        p_familia_id: par.item.familiaId,
        p_documento: reserva.documento,
        p_sha256: par.sha256,
        p_detalhe_sha256: reserva.detalheSha256,
        p_so_conferir: true,
      }),
      "api.ligar_pdf_legado_autentique",
    );
    await anexarPdfLegado({
      contratoId: par.item.contratoId,
      familiaId: par.item.familiaId,
      bytes: par.bytes,
      sha256: par.sha256,
      reserva,
    });
  });
  return { sha256: par.sha256 };
}

/**
 * Volta seletiva de uma ligação do manifesto: só desliga no banco. O objeto
 * privado fica (o caminho é o mesmo do anexo manual) para reconciliação.
 */
export async function desfazerPar(reservaId: string): Promise<void> {
  await naEtapa("desfazer", async () => {
    const cliente = await criarClienteServidor();
    exigir(
      await cliente.schema("api").rpc("desfazer_pdf_legado_autentique", { p_reserva_id: reservaId }),
      "api.desfazer_pdf_legado_autentique",
    );
  });
}
