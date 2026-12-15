/**
 * [0116, D-42] Anúncio de clique para o WhatsApp: a primeira mensagem de quem
 * tocou no anúncio traz, no contexto da mensagem, os dados do anúncio
 * (`contextInfo.externalAdReply` com `sourceType` "ad", `sourceId`, `sourceUrl`
 * e `ctwaClid`; `conversionSource` ou `entryPointConversionSource` como
 * "FB_Ads" ou "ctwa_ad").
 *
 * A forma exata em que a UAZAPI entrega esses campos ainda não foi conferida
 * com uma mensagem real (PRD C-58). Por isso a leitura é defensiva: procura as
 * chaves em qualquer nível do corpo, sem diferenciar caixa nem `_`, e nunca
 * falha. Só sai daqui o que identifica o anúncio. O texto da conversa nunca.
 */

export interface DadosAnuncio {
  anuncio_id?: string;
  anuncio_url?: string;
  anuncio_titulo?: string;
  anuncio_fonte?: string;
  ctwa_clid?: string;
}

// ponytail: teto de profundidade e de nós para um corpo malformado não prender
// a rota. Uma mensagem de anúncio real fica muito abaixo disso.
const PROFUNDIDADE_MAX = 10;
const NOS_MAX = 3000;

const chave = (nome: string) => nome.toLowerCase().replace(/_/g, "");

function texto(valor: unknown, max: number): string | undefined {
  // Id numérico grande demais já perdeu dígitos ao virar número: melhor sem id do que id errado.
  if (typeof valor === "number") return Number.isSafeInteger(valor) ? String(valor) : undefined;
  if (typeof valor !== "string") return undefined;
  const limpo = valor.trim().slice(0, max);
  return limpo || undefined;
}

function objetoDe(valor: unknown): Record<string, unknown> | null {
  if (valor && typeof valor === "object" && !Array.isArray(valor)) return valor as Record<string, unknown>;
  // Alguns provedores entregam o conteúdo da mensagem como texto JSON.
  if (typeof valor === "string" && valor.length < 20_000 && valor.trimStart().startsWith("{")) {
    try {
      const lido: unknown = JSON.parse(valor);
      return lido && typeof lido === "object" && !Array.isArray(lido) ? (lido as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Origem de conversão que indica anúncio: "FB_Ads", "ctwa_ad", "ad". */
function fonteDeAnuncio(valor: string | undefined): boolean {
  return Boolean(valor && /(^|[^a-z])ads?([^a-z]|$)|ctwa/i.test(valor));
}

/** Dados do anúncio de uma mensagem do webhook, ou nulo se ela não veio de anúncio. */
export function detectarAnuncio(corpo: unknown): DadosAnuncio | null {
  const achados = new Map<string, unknown>();
  let adReply: Record<string, unknown> | null = null;
  let nos = 0;

  const andar = (valor: unknown, nivel: number): void => {
    if (nivel > PROFUNDIDADE_MAX || nos > NOS_MAX) return;
    if (Array.isArray(valor)) {
      for (const item of valor) andar(item, nivel + 1);
      return;
    }
    const obj = objetoDe(valor);
    if (!obj) return;
    for (const [nome, filho] of Object.entries(obj)) {
      nos += 1;
      const k = chave(nome);
      // A mensagem citada é outra mensagem: o anúncio dela não é desta.
      if (k === "quotedmessage" || k === "quoted") continue;
      if (k === "externaladreply" && !adReply) adReply = objetoDe(filho);
      if (
        ["ctwaclid", "conversionsource", "entrypointconversionsource", "sourcetype", "sourceid", "sourceurl"].includes(k) &&
        !achados.has(k) &&
        (typeof filho === "string" || typeof filho === "number")
      ) {
        achados.set(k, filho);
      }
      if (filho && (typeof filho === "object" || k === "content")) andar(filho, nivel + 1);
    }
  };
  try {
    andar(corpo, 0);
  } catch {
    return null;
  }

  const clid = texto(achados.get("ctwaclid"), 400);
  const tipo = texto(achados.get("sourcetype"), 40);
  const fonte = [achados.get("conversionsource"), achados.get("entrypointconversionsource")]
    .map((v) => texto(v, 40))
    .find(fonteDeAnuncio);
  // Prévia de link também usa externalAdReply: sem tipo "ad", identificador de
  // clique ou origem de conversão de anúncio, não é anúncio.
  if (!clid && tipo?.toLowerCase() !== "ad" && !fonte) return null;

  const titulo = Object.entries((adReply ?? {}) as Record<string, unknown>).find(([nome]) => chave(nome) === "title")?.[1];
  // Id, link e identificador de clique vão inteiros: o banco (privado.captacao_anuncio)
  // descarta o que passar do tamanho, em vez de guardar um valor cortado.
  const dados: DadosAnuncio = {
    anuncio_id: texto(achados.get("sourceid"), 100),
    anuncio_url: texto(achados.get("sourceurl"), 400),
    anuncio_titulo: texto(titulo, 80),
    anuncio_fonte: fonte ?? (tipo?.toLowerCase() === "ad" ? "ad" : undefined),
    ctwa_clid: clid,
  };
  return Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== undefined)) as DadosAnuncio;
}
