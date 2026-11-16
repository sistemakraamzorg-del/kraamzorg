/** Microcopy das avaliações por enfermeira (0067). */
export const TEXTOS_AVALIACOES = {
  semRespostas:
    "Quando uma família responder a pesquisa e marcar o seu nome, a nota e o comentário aparecem aqui, sem o nome da família.",
  semRespostasGestao:
    "Quando as famílias responderem a pesquisa e marcarem a enfermeira, a média aparece aqui.",
  semComentarios: "Nenhum comentário por escrito até agora.",
  privacidade:
    "Cada resposta aparece só com o mês. O nome da família não é mostrado.",
} as const;

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "2026-10" vira "outubro de 2026"; qualquer outra coisa volta como veio. */
export function mesPorExtenso(mes: string): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mes);
  return m ? `${MESES[Number(m[2]) - 1]} de ${m[1]}` : mes;
}

export function formatarMedia(media: number | null): string {
  return media === null ? "sem nota" : media.toFixed(1).replace(".", ",");
}
