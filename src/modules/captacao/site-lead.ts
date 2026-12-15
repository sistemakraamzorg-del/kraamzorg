/**
 * [0100, D-37] Campos do formulário do site, com os nomes mais comuns das
 * ferramentas de formulário, no formato que public.site_lead_receber espera.
 */

/** "on", "true", "1", "sim", true: verdadeiro; o resto, falso. */
export function booleano(valor: unknown): boolean {
  if (valor === true) return true;
  return typeof valor === "string" && ["on", "true", "1", "sim", "yes"].includes(valor.trim().toLowerCase());
}

/** DPP em AAAA-MM-DD; aceita também DD/MM/AAAA. Outro formato: nulo. */
export function dataIso(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const v = valor.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : null;
}

function primeiro(campos: Record<string, unknown>, ...nomes: string[]): unknown {
  for (const n of nomes) {
    const v = campos[n];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

export function textoOuNulo(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

/** Normaliza os nomes de campo mais comuns das ferramentas de formulário. */
export function normalizarCampos(campos: Record<string, unknown>) {
  return {
    nome: textoOuNulo(primeiro(campos, "nome", "name"), 80),
    whatsapp: textoOuNulo(primeiro(campos, "whatsapp", "telefone", "phone", "celular"), 40),
    cidade: textoOuNulo(primeiro(campos, "cidade", "city"), 80),
    bairro: textoOuNulo(primeiro(campos, "bairro"), 80),
    dpp: dataIso(primeiro(campos, "dpp", "data_prevista_parto", "data_prevista")),
    origem: textoOuNulo(primeiro(campos, "origem", "como_conheceu"), 40),
    quer_reuniao: booleano(primeiro(campos, "quer_reuniao", "reuniao")),
    aceita_conteudo: booleano(primeiro(campos, "aceita_conteudo", "conteudos")),
    utm: utmDoFormulario(campos),
    clique: cliqueDoFormulario(campos),
  };
}

const CHAVES_UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

/**
 * [0109, D-39] UTM que o site manda junto com o formulário. Aqui só junta as
 * cinco chaves; quem limpa (caracteres e tamanho) e tira a origem é o banco
 * (privado.captacao_utm e parametro.site_lead.utm_origem).
 */
export function utmDoFormulario(campos: Record<string, unknown>): Record<string, string> {
  return juntar(campos, CHAVES_UTM, 200);
}

const CHAVES_CLIQUE = ["fbclid", "gclid", "gbraid", "wbraid"] as const;
// Campos em que os formulários costumam mandar o endereço da página (ou de onde a pessoa veio).
const CAMPOS_DE_ENDERECO = ["pagina", "pagina_url", "url", "page_url", "page", "landing_page", "href", "referrer", "referer"];

/**
 * [0116, D-42] Identificador de clique do anúncio (fbclid da Meta; gclid, gbraid
 * e wbraid do Google), quando o site manda. Quem limpa e tira a origem é o banco
 * (privado.captacao_clique e parametro.site_lead.clique_origem).
 */
export function cliqueDoFormulario(campos: Record<string, unknown>): Record<string, string> {
  return juntar(campos, CHAVES_CLIQUE, 400);
}

/** Parâmetros do endereço da página, se o formulário mandou um endereço que dê para ler. */
function parametrosDoEndereco(campos: Record<string, unknown>): URLSearchParams[] {
  const saida: URLSearchParams[] = [];
  for (const nome of CAMPOS_DE_ENDERECO) {
    const valor = campos[nome];
    if (typeof valor !== "string" || !valor.includes("?")) continue;
    try {
      saida.push(new URL(valor.trim(), "https://site.invalid").searchParams);
    } catch {
      // endereço que não dá para ler: fica sem
    }
  }
  return saida;
}

/** Cada chave: primeiro o campo próprio do formulário; sem ele, o parâmetro do endereço da página. */
function juntar(campos: Record<string, unknown>, chaves: readonly string[], max: number): Record<string, string> {
  const enderecos = parametrosDoEndereco(campos);
  const saida: Record<string, string> = {};
  for (const chave of chaves) {
    const valor =
      textoOuNulo(campos[chave], max) ??
      enderecos.map((p) => textoOuNulo(p.get(chave), max)).find((v) => v !== null);
    if (valor) saida[chave] = valor;
  }
  return saida;
}

/**
 * [0101] Nome de formulário público vai para a primeira mensagem da Isadora:
 * recusa o que tem cara de link, e-mail ou número.
 */
export function nomeAceitavel(nome: string): boolean {
  return !/[/:@\d]|www\.|\.[a-z]{2,}(\b|$)/i.test(nome);
}

/**
 * [0102] Todas as respostas do formulário, para a linha do tempo da família:
 * até 40 campos, nome do campo até 60 caracteres, valor em texto até 500.
 * Lista vira texto separado por vírgula; objeto e campo vazio ficam de fora.
 */
export function todasAsRespostas(campos: Record<string, unknown>, ignorar: string[]): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(campos)) {
    if (Object.keys(saida).length >= 40) break;
    if (ignorar.includes(chave)) continue;
    const texto = Array.isArray(valor)
      ? valor.filter((v) => typeof v !== "object").join(", ")
      : typeof valor === "object" || valor === null || valor === undefined
        ? ""
        : String(valor);
    if (texto.trim()) saida[chave.slice(0, 60)] = texto.trim().slice(0, 500);
  }
  return saida;
}
