/**
 * Desenho da arte de boas-vindas (post quadrado de 1080 px), recriado do
 * modelo "BOAS-VINDAS KRAAMZORG BRASIL" do Canva: fundo areia, pasta creme
 * com o cartão do nome em letra cursiva e a foto em polaroide com clipe,
 * painel com o título, o texto, o destaque cursivo e a assinatura.
 *
 * Só geometria e cor moram aqui. Todo texto chega de `mensagem_modelo`
 * (TextosArte) e o nome é o que a equipe digitou. Roda no navegador: nada
 * sai do aparelho.
 */

export const LADO = 1080;

export type ModeloArte = "unico" | "gemeos";

export interface TextosArte {
  /** Cartão do nome, com {nome}. */
  nome: string;
  titulo: string;
  texto: string;
  textoGemeos: string;
  destaque: string;
  marca: string;
  slogan: string;
  /** Texto de gêmeos ainda não aprovado (a tela avisa). */
  gemeosRascunho: boolean;
}

export interface FontesArte {
  titulo: string;
  corpo: string;
  cursiva: string;
}

/** Cores do modelo do Canva, puxadas para a paleta da marca (PRD 20.2). */
export const COR = {
  fundo: "#F3ECE3",
  sombra: "rgba(15, 31, 52, 0.16)",
  pasta: "#FCF8E9",
  cartao: "#F6F4EF",
  polaroide: "#FFFFFF",
  semFoto: "#E7DAC4",
  clipe: "#AEB3B8",
  clipeLuz: "#E4E7EA",
  painel: "#ECE7DC",
  painelMiolo: "#F2EEE5",
  dourado: "#B89757",
  marinho: "#0F1F34",
  /** Halo atrás da foto do card da enfermeira (R6d). */
  haloCard: "rgba(15, 31, 52, 0.10)",
  haloFim: "rgba(15, 31, 52, 0)",
};

export type Ctx = CanvasRenderingContext2D;

/** Troca {nome}; nunca deixa a variável literal na arte. */
export function textoDoNome(modelo: string, nome: string): string {
  return modelo.replaceAll("{nome}", nome.trim());
}

/**
 * Maior tamanho de fonte (até `maximo`) em que todas as linhas cabem na
 * largura. `medir` recebe o tamanho e a linha e devolve a largura em px.
 */
export function tamanhoQueCabe(
  linhas: string[],
  largura: number,
  maximo: number,
  minimo: number,
  medir: (tamanho: number, linha: string) => number,
): number {
  for (let t = maximo; t > minimo; t -= 2) {
    if (linhas.every((l) => medir(t, l) <= largura)) return t;
  }
  return minimo;
}

/**
 * Nome que não cabe numa linha nem no tamanho mínimo quebra em duas, no
 * espaço mais perto do meio, para não sumir atrás da foto.
 */
export function quebrarNome(
  texto: string,
  cabe: (linha: string) => boolean,
): string[] {
  if (cabe(texto)) return [texto];
  const meio = texto.length / 2;
  let corte = -1;
  for (let i = texto.indexOf(" "); i !== -1; i = texto.indexOf(" ", i + 1)) {
    if (corte === -1 || Math.abs(i - meio) < Math.abs(corte - meio)) corte = i;
  }
  return corte === -1
    ? [texto]
    : [texto.slice(0, corte), texto.slice(corte + 1)];
}

export function comSombra(
  ctx: Ctx,
  desfoque: number,
  dy: number,
  desenhar: () => void,
) {
  ctx.save();
  ctx.shadowColor = COR.sombra;
  ctx.shadowBlur = desfoque;
  ctx.shadowOffsetY = dy;
  desenhar();
  ctx.restore();
}

/** Linhas centralizadas; linha vazia vira um respiro menor que uma linha. */
function blocoCentralizado(
  ctx: Ctx,
  texto: string,
  centroX: number,
  topo: number,
  alturaLinha: number,
): number {
  let y = topo;
  for (const linha of texto.split("\n")) {
    if (linha.trim() === "") {
      y += alturaLinha * 0.55;
      continue;
    }
    ctx.fillText(linha, centroX, y);
    y += alturaLinha;
  }
  return y;
}

export function desenharFoto(
  ctx: Ctx,
  foto: CanvasImageSource & { width: number; height: number },
  x: number,
  y: number,
  l: number,
  a: number,
) {
  // Preenche o quadro como object-fit: cover.
  const escala = Math.max(l / foto.width, a / foto.height);
  const fl = l / escala;
  const fa = a / escala;
  ctx.drawImage(
    foto,
    (foto.width - fl) / 2,
    (foto.height - fa) / 2,
    fl,
    fa,
    x,
    y,
    l,
    a,
  );
}

function desenharClipe(ctx: Ctx, x: number, y: number) {
  // Clipe de papel em pé: três voltas de arame, como no modelo.
  const voltas = (cor: string, espessura: number) => {
    ctx.strokeStyle = cor;
    ctx.lineWidth = espessura;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x + 22, y + 92);
    ctx.lineTo(x + 22, y + 14);
    ctx.arc(x + 12, y + 14, 10, 0, Math.PI, true);
    ctx.lineTo(x + 2, y + 112);
    ctx.arc(x + 17, y + 112, 15, Math.PI, 0, true);
    ctx.lineTo(x + 32, y + 30);
    ctx.stroke();
  };
  voltas(COR.clipe, 6);
  voltas(COR.clipeLuz, 2);
}

/**
 * Desenha a arte inteira no contexto (LADO x LADO). `logo` entra no lugar
 * da foto quando a equipe não escolheu nenhuma.
 */
export function desenharArte(
  ctx: Ctx,
  {
    modelo,
    nome,
    textos,
    fontes,
    foto,
    logo,
  }: {
    modelo: ModeloArte;
    nome: string;
    textos: TextosArte;
    fontes: FontesArte;
    foto: (CanvasImageSource & { width: number; height: number }) | null;
    logo: (CanvasImageSource & { width: number; height: number }) | null;
  },
) {
  const centro = LADO / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = COR.fundo;
  ctx.fillRect(0, 0, LADO, LADO);

  // Fundo da pasta: a sombra suave atrás do cartão e da foto.
  const halo = ctx.createRadialGradient(540, 260, 40, 540, 260, 400);
  halo.addColorStop(0, "rgba(15, 31, 52, 0.12)");
  halo.addColorStop(1, "rgba(15, 31, 52, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, LADO, 420);

  // Cartão do nome.
  comSombra(ctx, 18, 4, () => {
    ctx.fillStyle = COR.cartao;
    ctx.fillRect(262, 96, 316, 250);
  });
  const medirNome = (t: number, l: string) => {
    ctx.font = `${t}px ${fontes.cursiva}`;
    return ctx.measureText(l).width;
  };
  const linhasNome = quebrarNome(
    textoDoNome(textos.nome, nome),
    (l) => medirNome(44, l) <= 270,
  );
  const tamanhoNome = tamanhoQueCabe(linhasNome, 270, 112, 44, medirNome);
  ctx.font = `${tamanhoNome}px ${fontes.cursiva}`;
  ctx.fillStyle = COR.dourado;
  const alturaNome = tamanhoNome * 0.9;
  linhasNome.forEach((l, i) =>
    ctx.fillText(l, 420, 222 + (i - (linhasNome.length - 1) / 2) * alturaNome),
  );

  // Polaroide levemente girada, com o clipe por cima.
  ctx.save();
  ctx.translate(712, 205);
  ctx.rotate((3.5 * Math.PI) / 180);
  comSombra(ctx, 22, 6, () => {
    ctx.fillStyle = COR.polaroide;
    ctx.fillRect(-148, -138, 296, 276);
  });
  ctx.fillStyle = COR.semFoto;
  ctx.fillRect(-134, -108, 268, 232);
  if (foto) {
    desenharFoto(ctx, foto, -134, -108, 268, 232);
  } else if (logo) {
    const l = 150;
    const a = (logo.height / logo.width) * l;
    ctx.drawImage(logo, -l / 2, 8 - a / 2, l, a);
  }
  desenharClipe(ctx, -40, -170);
  ctx.restore();

  // Frente da pasta, com a aba à esquerda, cobrindo a base do cartão e da foto.
  comSombra(ctx, 16, -2, () => {
    ctx.fillStyle = COR.pasta;
    ctx.beginPath();
    ctx.moveTo(204, 420);
    ctx.lineTo(204, 330);
    ctx.quadraticCurveTo(204, 318, 216, 318);
    ctx.lineTo(228, 318);
    ctx.quadraticCurveTo(238, 318, 242, 296);
    ctx.lineTo(246, 280);
    ctx.quadraticCurveTo(250, 266, 264, 266);
    ctx.lineTo(548, 266);
    ctx.quadraticCurveTo(562, 266, 566, 280);
    ctx.lineTo(570, 296);
    ctx.quadraticCurveTo(574, 318, 586, 318);
    ctx.lineTo(864, 318);
    ctx.quadraticCurveTo(876, 318, 876, 330);
    ctx.lineTo(876, 420);
    ctx.closePath();
    ctx.fill();
  });

  // Painel do texto.
  ctx.fillStyle = COR.painel;
  ctx.fillRect(166, 404, 748, 580);
  ctx.fillStyle = COR.painelMiolo;
  ctx.fillRect(204, 404, 672, 532);

  ctx.fillStyle = COR.dourado;
  const linhasTitulo = textos.titulo.toLocaleUpperCase("pt-BR").split("\n");
  const tamanhoTitulo = tamanhoQueCabe(linhasTitulo, 640, 60, 36, (t, l) => {
    ctx.font = `300 ${t}px ${fontes.titulo}`;
    return ctx.measureText(l).width;
  });
  ctx.font = `300 ${tamanhoTitulo}px ${fontes.titulo}`;
  blocoCentralizado(ctx, linhasTitulo.join("\n"), centro, 478, tamanhoTitulo);

  const corpo = modelo === "gemeos" ? textos.textoGemeos : textos.texto;
  const tamanhoCorpo = tamanhoQueCabe(
    corpo.split("\n"),
    620,
    28,
    20,
    (t, l) => {
      ctx.font = `400 ${t}px ${fontes.corpo}`;
      return ctx.measureText(l).width;
    },
  );
  ctx.font = `400 ${tamanhoCorpo}px ${fontes.corpo}`;
  ctx.fillStyle = COR.marinho;
  blocoCentralizado(ctx, corpo, centro, 600, tamanhoCorpo * 1.08);

  ctx.font = `76px ${fontes.cursiva}`;
  ctx.fillStyle = COR.dourado;
  blocoCentralizado(ctx, textos.destaque, centro, 858, 52);

  ctx.font = `600 30px ${fontes.corpo}`;
  ctx.fillStyle = COR.marinho;
  ctx.fillText(textos.marca, centro, 966);

  ctx.font = `400 26px ${fontes.corpo}`;
  ctx.fillStyle = COR.dourado;
  ctx.fillText(textos.slogan, centro, 1026);
}
