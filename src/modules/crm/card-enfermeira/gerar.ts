import { inter, jost } from "@/app/fonts";
import {
  carregarFontes,
  carregarImagem,
  cursiva,
} from "../arte-boas-vindas/botao-arte";
import { LADO } from "../arte-boas-vindas/desenho";
import { desenharCard } from "./desenho";
import type { CardEnfermeira } from "./regras";

type Imagem = HTMLImageElement;

/** Logo e foto já carregados (o botão guarda entre uma abertura e outra). */
export interface ImagensCard {
  logo?: Imagem | null;
  foto?: Imagem | null;
}

/**
 * Monta o PNG do card no navegador (canvas). Usado pelo botão "Gerar card da
 * enfermeira" e pelo envio automático dos parabéns: o mesmo desenho nos dois.
 * Foto que não abre não quebra o card: vira o estado sem foto.
 */
export async function gerarCardPng(
  card: CardEnfermeira,
  imagens: ImagensCard = {},
): Promise<Blob> {
  await carregarFontes();
  imagens.logo ??= await carregarImagem(
    "/brand/logo-vertical-dourado.png",
  ).catch(() => null);
  if (imagens.foto === undefined) {
    imagens.foto = card.fotoUrl
      ? await carregarImagem(card.fotoUrl).catch(() => null)
      : null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = LADO;
  canvas.height = LADO;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("sem canvas");
  desenharCard(ctx, {
    nome: card.nome,
    formacao: card.formacao,
    apresentacao: card.apresentacao,
    titulo: card.textos.titulo,
    marca: card.textos.marca,
    slogan: card.textos.slogan,
    fontes: {
      titulo: jost.style.fontFamily,
      corpo: inter.style.fontFamily,
      cursiva: cursiva.style.fontFamily,
    },
    foto: imagens.foto,
    logo: imagens.logo,
  });
  const blob = await new Promise<Blob | null>((r) =>
    canvas.toBlob(r, "image/png"),
  );
  if (!blob) throw new Error("sem imagem");
  return blob;
}
