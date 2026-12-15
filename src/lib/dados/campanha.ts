/**
 * [0116, D-42] Campanha ou anúncio de onde a família veio, para a etiqueta de
 * origem: o `utm_campaign` do link ou do formulário; sem ele, o título do
 * anúncio de clique para o WhatsApp. Nulo quando não há nenhum dos dois.
 */
export function campanhaDaOrigem(utm: unknown): string | null {
  if (!utm || typeof utm !== "object" || Array.isArray(utm)) return null;
  const u = utm as Record<string, unknown>;
  for (const chave of ["utm_campaign", "anuncio_titulo"]) {
    const valor = u[chave];
    if (typeof valor === "string" && valor.trim()) return valor.trim();
  }
  return null;
}
