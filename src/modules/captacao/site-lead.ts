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
  };
}

const CHAVES_UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

/**
 * [0109, D-39] UTM que o site manda junto com o formulário. Aqui só junta as
 * cinco chaves; quem limpa (caracteres e tamanho) e tira a origem é o banco
 * (privado.captacao_utm e parametro.site_lead.utm_origem).
 */
export function utmDoFormulario(campos: Record<string, unknown>): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const chave of CHAVES_UTM) {
    const valor = textoOuNulo(campos[chave], 200);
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
