import type { DocumentoAutentique } from "@/lib/integracoes/autentique/tipos";

/**
 * Casa cada contrato do lote de vendas antigas (importadas em 20/12) com o
 * documento assinado na Autentique. Função pura: recebe o lote inteiro e o
 * índice completo da conta e devolve um resultado por venda, com motivo.
 *
 * "pronto" só quando não há dúvida:
 *   - uma única signatária (ação de assinar) com o nome completo da mãe,
 *     igual depois de tirar acentos, caixa e espaços extras (sobrenomes,
 *     partículas, ordem e hífens contam; nada de primeiro nome ou aproximação);
 *   - esse documento é o único candidato da venda e não é candidato de outra;
 *   - todas as assinaturas concluídas, nenhuma recusa, com outra parte
 *     assinando além da mãe (a Kraamzorg);
 *   - a mãe assinou no mesmo dia (America/Sao_Paulo) da venda;
 *   - se a mãe tem e-mail no cadastro, o da signatária é o mesmo.
 * Qualquer outra coisa vai para conferência humana. Nunca usa telefone,
 * parceiro, representante ou o título do documento como prova.
 */

export interface ContratoDoLote {
  venda: number;
  contratoId: string;
  familiaId: string;
  nomeMae: string;
  emailMae: string | null;
  /** Data local (AAAA-MM-DD) da venda. */
  dataVenda: string;
  jaTemPdf: boolean;
}

export type EstadoCasamento =
  | "ja_anexado"
  | "pronto"
  | "conferir"
  | "nao_encontrado"
  | "incompleto";

export interface ResultadoCasamento {
  venda: number;
  contratoId: string;
  familiaId: string;
  estado: EstadoCasamento;
  motivo: string;
  /** Ids dos documentos candidatos (nunca link nem PDF). */
  documentos: string[];
  /** Dia local em que a mãe assinou no candidato único, quando houver. */
  assinaturaMae: string | null;
}

export function normalizarNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function diaEmSaoPaulo(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function assinaturasDaMae(doc: DocumentoAutentique, nome: string) {
  return doc.signatarios.filter(
    (s) => s.papel === "assinar" && normalizarNome(s.nome) === nome,
  );
}

export function casarLote(
  lote: ContratoDoLote[],
  documentos: DocumentoAutentique[],
): ResultadoCasamento[] {
  const nomes = lote.map((k) => normalizarNome(k.nomeMae));
  // mãe homônima dentro do lote: ninguém com esse nome casa sozinho
  const homonimos = new Set(nomes.filter((n, i) => nomes.indexOf(n) !== i));
  const candidatos = lote.map((_, i) =>
    documentos.filter((d) => assinaturasDaMae(d, nomes[i]!).length > 0),
  );
  const vendasPorDoc = new Map<string, number>();
  for (const lista of candidatos) {
    for (const d of lista) vendasPorDoc.set(d.id, (vendasPorDoc.get(d.id) ?? 0) + 1);
  }

  return lote.map((k, i): ResultadoCasamento => {
    const lista = candidatos[i]!;
    const base = {
      venda: k.venda,
      contratoId: k.contratoId,
      familiaId: k.familiaId,
      documentos: lista.map((d) => d.id),
      assinaturaMae: null as string | null,
    };
    const r = (estado: EstadoCasamento, motivo: string) => ({ ...base, estado, motivo });
    if (k.jaTemPdf) return r("ja_anexado", "O contrato já tem PDF; nada muda.");
    if (lista.length === 0) {
      return r("nao_encontrado", "Nenhum documento com o nome completo da mãe como signatária.");
    }
    if (homonimos.has(nomes[i]!)) return r("conferir", "Mãe com o mesmo nome em outra venda do lote.");
    if (lista.length > 1) return r("conferir", `${lista.length} documentos com o nome da mãe.`);
    const doc = lista[0]!;
    if ((vendasPorDoc.get(doc.id) ?? 0) > 1) {
      return r("conferir", "O mesmo documento serve para mais de uma venda.");
    }
    const mae = assinaturasDaMae(doc, nomes[i]!);
    if (mae.length > 1) return r("conferir", "A mãe aparece duas vezes no documento.");
    const s = mae[0]!;
    base.assinaturaMae = s.assinadoEm ? diaEmSaoPaulo(s.assinadoEm) : null;
    if (doc.signatarios.some((x) => x.recusadoEm !== null)) {
      return r("incompleto", "Alguém recusou a assinatura.");
    }
    if (!doc.concluido) return r("incompleto", "Falta assinatura no documento.");
    if (!doc.signatarios.some((x) => x !== s && x.papel === "assinar")) {
      return r("conferir", "Só a mãe assina; falta a parte da Kraamzorg.");
    }
    if (k.emailMae && s.email?.trim().toLowerCase() !== k.emailMae.trim().toLowerCase()) {
      return r("conferir", "O e-mail da signatária não é o do cadastro.");
    }
    if (base.assinaturaMae !== k.dataVenda) {
      return r("conferir", "A mãe não assinou no dia da venda.");
    }
    return r("pronto", "Nome completo único, assinado no dia da venda, todas as assinaturas.");
  });
}
