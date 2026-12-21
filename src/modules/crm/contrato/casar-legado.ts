import type { DocumentoAutentique } from "@/lib/integracoes/autentique/tipos";

/**
 * Casa cada contrato do lote de vendas antigas (importadas em 20/12) com o
 * documento assinado na Autentique. Função pura: recebe o lote inteiro e o
 * índice completo da conta e devolve um resultado por venda, com motivo.
 *
 * Nada liga sozinho (revisão do Analisador, 21/12): sem e-mail das mães, nome
 * e dia só apontam um "candidato", que ainda passa pela conferência humana
 * do PDF (titular, contrato e representante da Kraamzorg). Candidato só quando:
 *   - o título não é distrato, proposta, teste ou cancelamento;
 *   - toda assinatura tem ação conhecida e a da mãe é SIGN explícito;
 *   - uma única signatária (ação de assinar) com o nome completo da mãe,
 *     igual depois de tirar acentos, caixa e espaços extras (sobrenomes,
 *     partículas, ordem e hífens contam; nada de primeiro nome ou aproximação);
 *   - esse documento é o único candidato da venda e não é candidato de outra;
 *   - todas as assinaturas concluídas, nenhuma recusa, com outra parte
 *     assinando (SIGN) além da mãe;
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
  | "candidato"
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

/**
 * Diagnóstico da busca (8ª rodada, autorizada por Gabriel): só números, para
 * separar "a lista vem sem nome" de "o nome vem em outro campo". Conta as
 * assinaturas SIGN por campo preenchido e as coincidências exatas com o lote
 * (mesma normalização do casamento). Não muda o critério de casamento.
 */
export interface DiagnosticoIndice {
  documentos: number;
  documentosSemAssinatura: number;
  assinaturasSign: number;
  signComNome: number;
  signSoNomeUsuario: number;
  signSemNome: number;
  signComEmail: number;
  coincidemNome: number;
  coincidemNomeUsuario: number;
  coincidemEmail: number;
  vendasPorNome: number;
  vendasPorNomeUsuario: number;
  vendasPorEmail: number;
}

export function diagnosticoIndice(lote: ContratoDoLote[], documentos: DocumentoAutentique[]): DiagnosticoIndice {
  const nomes = new Map(lote.map((k) => [normalizarNome(k.nomeMae), k.venda]));
  const emails = new Map(
    lote.filter((k) => k.emailMae).map((k) => [k.emailMae!.trim().toLowerCase(), k.venda]),
  );
  const porNome = new Set<number>();
  const porUsuario = new Set<number>();
  const porEmail = new Set<number>();
  const d: DiagnosticoIndice = {
    documentos: documentos.length,
    documentosSemAssinatura: documentos.filter((x) => x.signatarios.length === 0).length,
    assinaturasSign: 0,
    signComNome: 0,
    signSoNomeUsuario: 0,
    signSemNome: 0,
    signComEmail: 0,
    coincidemNome: 0,
    coincidemNomeUsuario: 0,
    coincidemEmail: 0,
    vendasPorNome: 0,
    vendasPorNomeUsuario: 0,
    vendasPorEmail: 0,
  };
  for (const s of documentos.flatMap((x) => x.signatarios)) {
    if (s.acao !== "SIGN") continue;
    d.assinaturasSign++;
    const nome = normalizarNome(s.nome);
    const usuario = normalizarNome(s.nomeUsuario ?? "");
    const email = s.email?.trim().toLowerCase() ?? "";
    if (nome) d.signComNome++;
    else if (usuario) d.signSoNomeUsuario++;
    else d.signSemNome++;
    if (email) d.signComEmail++;
    if (nome && nomes.has(nome)) (d.coincidemNome++, porNome.add(nomes.get(nome)!));
    if (usuario && nomes.has(usuario)) (d.coincidemNomeUsuario++, porUsuario.add(nomes.get(usuario)!));
    if (email && emails.has(email)) (d.coincidemEmail++, porEmail.add(emails.get(email)!));
  }
  d.vendasPorNome = porNome.size;
  d.vendasPorNomeUsuario = porUsuario.size;
  d.vendasPorEmail = porEmail.size;
  return d;
}

/**
 * Pendências dos incompletos (10ª e 11ª rodadas, autorizadas por Gabriel):
 * por venda com um único documento incompleto, quem falta assinar, só em
 * números. Parte é só ação SIGN, testemunha só SIGN_AS_A_WITNESS; ação
 * ausente ou desconhecida conta à parte. A "conta conectada" é o usuário do
 * token (`me`), não prova quem representa a empresa; sem ela, a contagem por
 * conta fica null (indeterminada), nunca zero.
 */
export interface PendenciasIncompletos {
  documentosConcluidos: number;
  contaConectadaConhecida: number;
  vendas: Array<{
    venda: number;
    assinaturas: number;
    assinadas: number;
    pendentesParte: number;
    pendentesTestemunha: number;
    pendentesAcaoIndefinida: number;
    pendentesContaConectada: number | null;
    pendentesSemNome: number;
    recusadas: number;
  }>;
}

export function pendenciasDosIncompletos(
  resultados: ResultadoCasamento[],
  documentos: DocumentoAutentique[],
  emailConta: string | null,
): PendenciasIncompletos {
  const porId = new Map(documentos.map((d) => [d.id, d]));
  const vendas = resultados
    .filter((r) => r.estado === "incompleto" && r.documentos.length === 1)
    .map((r) => {
      const ss = porId.get(r.documentos[0]!)?.signatarios ?? [];
      const pendentes = ss.filter((s) => !s.assinadoEm && !s.recusadoEm);
      return {
        venda: r.venda,
        assinaturas: ss.length,
        assinadas: ss.filter((s) => s.assinadoEm).length,
        pendentesParte: pendentes.filter((s) => s.acao === "SIGN").length,
        pendentesTestemunha: pendentes.filter((s) => s.acao === "SIGN_AS_A_WITNESS").length,
        pendentesAcaoIndefinida: pendentes.filter((s) => !ACOES_CONHECIDAS.has(s.acao ?? "")).length,
        pendentesContaConectada: emailConta
          ? pendentes.filter((s) => s.email?.trim().toLowerCase() === emailConta).length
          : null,
        pendentesSemNome: pendentes.filter((s) => !nomeDaAssinatura(s).trim()).length,
        recusadas: ss.filter((s) => s.recusadoEm).length,
      };
    });
  return {
    documentosConcluidos: documentos.filter((d) => d.concluido).length,
    contaConectadaConhecida: emailConta ? 1 : 0,
    vendas,
  };
}

export function diaEmSaoPaulo(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

const TITULO_EXCLUIDO = /distrato|proposta|teste|cancel/i;
const ACOES_CONHECIDAS = new Set(["SIGN", "SIGN_AS_A_WITNESS"]);

/**
 * Nome de quem assina (9ª rodada, autorizada por Gabriel): a conta real manda
 * o nome só em `signatures.user.name`. Vale o da assinatura quando vier; o do
 * usuário só entra quando o da assinatura está vazio.
 */
function nomeDaAssinatura(s: DocumentoAutentique["signatarios"][number]): string {
  return s.nome.trim() ? s.nome : (s.nomeUsuario ?? "");
}

/** Texto estável do detalhe do documento (sem o link do PDF, que muda). */
export function detalheCanonico(doc: DocumentoAutentique): string {
  return JSON.stringify({
    id: doc.id,
    nome: doc.nome,
    assinaturas: [...doc.signatarios]
      .sort((a, b) => (a.publicId < b.publicId ? -1 : a.publicId > b.publicId ? 1 : 0))
      .map((x) => [x.publicId, x.nome, x.nomeUsuario ?? null, x.email ?? null, x.acao ?? null, x.assinadoEm, x.recusadoEm]),
  });
}

/**
 * 12ª rodada (autorizada por Gabriel): na conta real, todo documento lista o
 * usuário conectado como assinatura sem ação, que nunca assina. É a única
 * pendência tolerada: exatamente uma, sem ação, não assinada nem recusada, do
 * e-mail da conta conectada. Sem esse e-mail, nada é tolerado. Isso não
 * comprova quem representa a empresa (a conferência humana segue).
 */
export function pendenciaDaContaConectada(
  doc: DocumentoAutentique,
  emailConta: string | null,
): DocumentoAutentique["signatarios"][number] | null {
  if (!emailConta || doc.concluido) return null;
  const pendentes = doc.signatarios.filter((s) => !s.assinadoEm && !s.recusadoEm);
  const p = pendentes.length === 1 ? pendentes[0]! : null;
  return p && !p.acao && p.email?.trim().toLowerCase() === emailConta.trim().toLowerCase() ? p : null;
}

function assinaturasDaMae(doc: DocumentoAutentique, nome: string) {
  return doc.signatarios.filter(
    (s) => s.papel === "assinar" && normalizarNome(nomeDaAssinatura(s)) === nome,
  );
}

export function casarLote(
  lote: ContratoDoLote[],
  documentos: DocumentoAutentique[],
  emailConta: string | null = null,
): ResultadoCasamento[] {
  const nomes = lote.map((k) => normalizarNome(k.nomeMae));
  // mãe homônima dentro do lote: ninguém com esse nome casa sozinho
  const homonimos = new Set(nomes.filter((n, i) => nomes.indexOf(n) !== i));
  const comNome = lote.map((_, i) =>
    documentos.filter((d) => assinaturasDaMae(d, nomes[i]!).length > 0),
  );
  const candidatos = comNome.map((l) => l.filter((d) => !TITULO_EXCLUIDO.test(d.nome)));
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
      const excluidos = comNome[i]!.length;
      return r(
        "nao_encontrado",
        excluidos > 0
          ? `Só ${excluidos} documento(s) com título excluído (distrato, proposta, teste ou cancelamento).`
          : "Nenhum documento com o nome completo da mãe como signatária.",
      );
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
    const tolerada = pendenciaDaContaConectada(doc, emailConta);
    if (!doc.concluido && !tolerada) return r("incompleto", "Falta assinatura no documento.");
    const partes = doc.signatarios.filter((x) => x !== tolerada);
    if (partes.some((x) => !x.acao || !ACOES_CONHECIDAS.has(x.acao))) {
      return r("conferir", "Assinatura com ação desconhecida.");
    }
    if (s.acao !== "SIGN") return r("conferir", "A mãe não assina como parte (SIGN).");
    if (!partes.some((x) => x !== s && x.acao === "SIGN")) {
      return r("conferir", "Só a mãe assina; falta a parte da Kraamzorg.");
    }
    if (k.emailMae && s.email?.trim().toLowerCase() !== k.emailMae.trim().toLowerCase()) {
      return r("conferir", "O e-mail da signatária não é o do cadastro.");
    }
    if (base.assinaturaMae !== k.dataVenda) {
      return r("conferir", "A mãe não assinou no dia da venda.");
    }
    return r(
      "candidato",
      "Nome completo único, assinado no dia da venda; falta conferir o PDF (titular, contrato e representante)." +
        (tolerada ? " Só a assinatura sem ação da conta conectada ficou pendente." : ""),
    );
  });
}
