/**
 * [R11, D-41] Foto de celular costuma passar do limite de envio. Reduz no
 * próprio aparelho (lado maior até 1600 px, JPEG), o que também tira os
 * metadados da foto (local, aparelho). Se o navegador não conseguir, devolve
 * o arquivo como veio e a conferência de tamanho explica o limite.
 */
export async function reduzirImagem(arquivo: Blob): Promise<Blob> {
  try {
    const imagem = await createImageBitmap(arquivo);
    const escala = Math.min(1, 1600 / Math.max(imagem.width, imagem.height));
    const tela = document.createElement("canvas");
    tela.width = Math.round(imagem.width * escala);
    tela.height = Math.round(imagem.height * escala);
    tela.getContext("2d")!.drawImage(imagem, 0, 0, tela.width, tela.height);
    imagem.close();
    const reduzida = await new Promise<Blob | null>((resolver) =>
      tela.toBlob(resolver, "image/jpeg", 0.85),
    );
    return reduzida ?? arquivo;
  } catch {
    return arquivo;
  }
}
