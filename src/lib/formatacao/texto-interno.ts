/**
 * Tira de um texto de configuração os códigos de trabalho da equipe técnica
 * ("PRD 6.10", "C-04", "P36", "[confirmar: ...]", "migration 0010", "[v4.2]",
 * "decisão do Gabriel em 21/10"). O banco guarda o texto inteiro; a tela
 * mostra só o que a cliente entende (auditoria 2, G-02).
 */
const CODIGO =
  String.raw`(?:PRD\s*\d+(?:\.\d+)*|ADR\s*\d+|migrations?\s*\d+|\b[CDK]-\d+|\bP\d{2}\b)`;

export function textoLimpoDeCodigos(texto: string): string {
  return texto
    .replace(/\[[^\]]*\]/g, "")
    .replace(/decis[ãa]o d[oa] \w+ em \d{1,2}\/\d{1,2}(?:\/\d{2,4})?/gi, "")
    .replace(new RegExp(String.raw`\([^()]*${CODIGO}[^()]*\)`, "g"), "")
    .replace(new RegExp(String.raw`\b(?:conforme|segundo|ver|cf\.?)\s+${CODIGO}`, "gi"), "")
    .replace(new RegExp(CODIGO, "g"), "")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/([,;:])(?=\s*[,.;:])/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,.;:]+/, "")
    .trim();
}
