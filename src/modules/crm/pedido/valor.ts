/**
 * Campo em reais do pedido para centavos. Vazio vira null (quem chama
 * decide: taxa vazia é zero, desconto vazio é o da regra); zero vale.
 * "invalido" quando não é valor em reais com até duas casas.
 */
export function centavosDoCampo(texto: string): number | null | "invalido" {
  const limpo = texto.trim().replace(/^R\$\s*/i, "");
  if (limpo === "") return null;
  const normalizado = limpo.includes(",")
    ? limpo.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(limpo)
      ? limpo.replace(/\./g, "")
      : limpo;
  if (!/^\d+(\.\d{1,2})?$/.test(normalizado)) return "invalido";
  const [reais, centavos = ""] = normalizado.split(".");
  const total = Number(reais) * 100 + Number(centavos.padEnd(2, "0"));
  return Number.isSafeInteger(total) ? total : "invalido";
}
