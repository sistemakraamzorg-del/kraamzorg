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
  };
}

/**
 * [0101] Nome de formulário público vai para a primeira mensagem da Isadora:
 * recusa o que tem cara de link, e-mail ou número.
 */
export function nomeAceitavel(nome: string): boolean {
  return !/[/:@\d]|www\.|\.[a-z]{2,}(\b|$)/i.test(nome);
}
