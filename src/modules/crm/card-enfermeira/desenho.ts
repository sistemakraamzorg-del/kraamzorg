/**
 * Desenho do card de apresentação da enfermeira (post quadrado de 1080 px),
 * na mesma linguagem da arte de boas-vindas: fundo areia, painel creme, título
 * em Jost, nome na cursiva dourada, texto em Inter e a assinatura da marca no
 * mesmo lugar. A foto entra num círculo com aro dourado (sem polaroide).
 *
 * Só geometria e cor moram aqui. Todo texto chega de `mensagem_modelo` e do
 * cadastro da equipe. Roda no navegador: nada sai do aparelho.
 */

import {
  COR,
  comSombra,
  desenharFoto,
  LADO,
  tamanhoQueCabe,
  type Ctx,
  type FontesArte,
} from "../arte-boas-vindas/desenho";

type Imagem = CanvasImageSource & { width: number; height: number };

/**
 * Quebra o texto em linhas que cabem, palavra por palavra. Quebra de linha
 * do texto começa linha nova; palavra maior que a largura fica sozinha.
 */
export function quebrarTexto(
  texto: string,
  cabe: (linha: string) => boolean,
): string[] {
  const linhas: string[] = [];
  for (const paragrafo of texto.split("\n")) {
    let atual = "";
    for (const palavra of paragrafo.split(/\s+/).filter(Boolean)) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (!atual || cabe(tentativa)) {
        atual = tentativa;
      } else {
        linhas.push(atual);
        atual = palavra;
      }
    }
    if (atual) linhas.push(atual);
  }
  return linhas;
}

/**
 * Maior fonte (até `maximo`) em que o texto quebrado cabe na altura. No
 * mínimo e ainda sem caber, corta nas linhas que cabem e fecha com "…".
 */
export function ajustarTexto(
  texto: string,
  largura: number,
  linhasQueCabem: (tamanho: number) => number,
  maximo: number,
  minimo: number,
  medir: (tamanho: number, linha: string) => number,
): { tamanho: number; linhas: string[] } {
  for (let t = maximo; ; t -= 2) {
    const linhas = quebrarTexto(texto, (l) => medir(t, l) <= largura);
    const limite = Math.max(1, linhasQueCabem(t));
    if (linhas.length <= limite) return { tamanho: t, linhas };
    if (t - 2 < minimo) {
      const corte = linhas.slice(0, limite);
      corte[limite - 1] = `${corte[limite - 1]!.replace(/[\s.,;:!?]+$/, "")}…`;
      return { tamanho: t, linhas: corte };
    }
  }
}

const FOTO = { x: 540, y: 250, raio: 150 };
const APRESENTACAO = { topo: 712, base: 912, largura: 600 };

/** Desenha o card inteiro no contexto (LADO x LADO). */
export function desenharCard(
  ctx: Ctx,
  {
    nome,
    formacao,
    apresentacao,
    titulo,
    marca,
    slogan,
    fontes,
    foto,
    logo,
  }: {
    nome: string;
    formacao: string;
    apresentacao: string;
    titulo: string;
    marca: string;
    slogan: string;
    fontes: FontesArte;
    foto: Imagem | null;
    logo: Imagem | null;
  },
) {
  const centro = LADO / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = COR.fundo;
  ctx.fillRect(0, 0, LADO, LADO);

  const halo = ctx.createRadialGradient(540, 250, 60, 540, 250, 420);
  halo.addColorStop(0, COR.haloCard);
  halo.addColorStop(1, COR.haloFim);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, LADO, 520);

  // Painel do texto, como o da arte de boas-vindas.
  ctx.fillStyle = COR.painel;
  ctx.fillRect(166, 360, 748, 624);
  ctx.fillStyle = COR.painelMiolo;
  ctx.fillRect(204, 360, 672, 576);

  // Foto em círculo, por cima da borda do painel.
  comSombra(ctx, 24, 6, () => {
    ctx.fillStyle = COR.polaroide;
    ctx.beginPath();
    ctx.arc(FOTO.x, FOTO.y, FOTO.raio + 12, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.save();
  ctx.beginPath();
  ctx.arc(FOTO.x, FOTO.y, FOTO.raio, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = COR.semFoto;
  ctx.fillRect(
    FOTO.x - FOTO.raio,
    FOTO.y - FOTO.raio,
    FOTO.raio * 2,
    FOTO.raio * 2,
  );
  if (foto) {
    const lado = FOTO.raio * 2;
    desenharFoto(ctx, foto, FOTO.x - FOTO.raio, FOTO.y - FOTO.raio, lado, lado);
  } else if (logo) {
    // Sem foto autorizada: o logo dourado, como no polaroide da arte.
    const l = 150;
    const a = (logo.height / logo.width) * l;
    ctx.drawImage(logo, FOTO.x - l / 2, FOTO.y - a / 2, l, a);
  }
  ctx.restore();
  ctx.strokeStyle = COR.dourado;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(FOTO.x, FOTO.y, FOTO.raio + 12, 0, Math.PI * 2);
  ctx.stroke();

  // Título.
  ctx.fillStyle = COR.dourado;
  const linhaTitulo = titulo.toLocaleUpperCase("pt-BR");
  const tamanhoTitulo = tamanhoQueCabe([linhaTitulo], 620, 40, 26, (t, l) => {
    ctx.font = `300 ${t}px ${fontes.titulo}`;
    return ctx.measureText(l).width;
  });
  ctx.font = `300 ${tamanhoTitulo}px ${fontes.titulo}`;
  ctx.fillText(linhaTitulo, centro, 478);

  // Nome na cursiva.
  const tamanhoNome = tamanhoQueCabe([nome], 620, 104, 52, (t, l) => {
    ctx.font = `${t}px ${fontes.cursiva}`;
    return ctx.measureText(l).width;
  });
  ctx.font = `${tamanhoNome}px ${fontes.cursiva}`;
  ctx.fillText(nome, centro, 576);

  // Formação e um fio dourado curto.
  if (formacao) {
    ctx.font = `600 24px ${fontes.corpo}`;
    ctx.fillStyle = COR.marinho;
    ctx.fillText(formacao, centro, 632);
  }
  ctx.fillStyle = COR.dourado;
  ctx.fillRect(centro - 32, 660, 64, 2);

  // Apresentação, quebrada para caber no miolo.
  const alturaLinha = (t: number) => Math.round(t * 1.32);
  const { tamanho, linhas } = ajustarTexto(
    apresentacao,
    APRESENTACAO.largura,
    (t) =>
      Math.floor((APRESENTACAO.base - APRESENTACAO.topo) / alturaLinha(t)) + 1,
    28,
    // 18 px no mínimo: os 500 caracteres do cadastro cabem sem corte.
    18,
    (t, l) => {
      ctx.font = `400 ${t}px ${fontes.corpo}`;
      return ctx.measureText(l).width;
    },
  );
  ctx.font = `400 ${tamanho}px ${fontes.corpo}`;
  ctx.fillStyle = COR.marinho;
  linhas.forEach((l, i) =>
    ctx.fillText(l, centro, APRESENTACAO.topo + i * alturaLinha(tamanho)),
  );

  // Assinatura, no mesmo lugar da arte de boas-vindas.
  ctx.font = `600 30px ${fontes.corpo}`;
  ctx.fillStyle = COR.marinho;
  ctx.fillText(marca, centro, 966);

  ctx.font = `400 26px ${fontes.corpo}`;
  ctx.fillStyle = COR.dourado;
  ctx.fillText(slogan, centro, 1026);
}
