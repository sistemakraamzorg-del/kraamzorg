/**
 * PDF sintético e válido para os testes (nenhum dado de pessoa): xref com os
 * offsets certos, trailer, startxref e %%EOF. Conferido com o pdfinfo.
 * `marca` muda o conteúdo (e o sha256); `paginas: 0` gera a árvore vazia.
 * Só ASCII: o offset em caracteres é o offset em bytes.
 */
export function textoPdfSintetico(
  marca = "sintetico",
  { paginas = 1 }: { paginas?: 0 | 1 } = {},
): string {
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    paginas
      ? "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"
      : "<< /Type /Pages /Kids [] /Count 0 >>",
    ...(paginas
      ? ["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>"]
      : []),
  ];
  let texto = `%PDF-1.4\n% ${marca}\n`;
  const offsets = objetos.map((corpo, i) => {
    const offset = texto.length;
    texto += `${i + 1} 0 obj\n${corpo}\nendobj\n`;
    return offset;
  });
  const xref = texto.length;
  texto +=
    `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Root 1 0 R /Size ${objetos.length + 1} >>\n` +
    `startxref\n${xref}\n%%EOF\n`;
  return texto;
}

export function pdfSintetico(marca?: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(textoPdfSintetico(marca));
}
