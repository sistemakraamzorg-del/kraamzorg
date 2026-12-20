/**
 * PDFs sintéticos para os testes (nenhum dado de pessoa): uma página, com
 * xref, startxref e %%EOF. `marca` muda o conteúdo (e o sha256).
 */
export function textoPdfSintetico(marca = "sintetico"): string {
  return [
    "%PDF-1.4",
    `% ${marca}`,
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj",
    "xref\n0 4\n0000000000 65535 f \ntrailer\n<< /Root 1 0 R /Size 4 >>",
    "startxref\n9\n%%EOF\n",
  ].join("\n");
}

export function pdfSintetico(marca?: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(textoPdfSintetico(marca));
}
