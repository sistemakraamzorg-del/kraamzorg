import type {
  MotivoBloqueioPagamento,
  PagamentoEquipe,
} from "@/lib/dados/tipos-gestao";
import { formatarMoeda } from "@/lib/formatacao";

/** Frases da tela de pagamentos do portal, para a enfermeira (PRD 20.3). */
export const TEXTOS_PAGAMENTOS = {
  subtitulo: "O que você tem a receber e o que já recebeu, por acompanhamento.",
  erroTitulo: "Os pagamentos não abriram agora",
  erroTexto: "Confira a conexão e recarregue a página. Nada foi alterado.",
  vazioTitulo: "Ainda não há pagamentos calculados",
  vazioTexto:
    "O pagamento de cada acompanhamento aparece aqui depois que o financeiro faz o cálculo das visitas. Se você esperava ver algum valor, fale com a coordenação.",
  aReceber: "A receber",
  recebido: "Já recebido",
  nadaAReceber: "Nenhum pagamento a receber no momento.",
  nadaRecebido: "Nenhum pagamento recebido até agora.",
  privacidade: "O nome da família não aparece nesta tela.",
} as const;

/** Por que o pagamento ainda aguarda, dito para a enfermeira. */
export const TEXTO_AGUARDANDO: Record<MotivoBloqueioPagamento, string> = {
  evolucao_nao_enviada:
    "Fica liberado quando todas as evoluções deste acompanhamento forem enviadas aos médicos.",
  sem_valor_hora:
    "Falta o valor da hora no seu cadastro. Fale com a coordenação para acertar.",
};

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const plural = (n: number, um: string, varios: string) =>
  `${numero.format(n)} ${n === 1 ? um : varios}`;

/** "8 visitas, 48 horas, com ajuda de deslocamento de R$ 120,50". */
export function fraseDoCalculo(p: PagamentoEquipe): string {
  const base = `${plural(p.visitas, "visita", "visitas")}, ${plural(p.horas, "hora", "horas")}`;
  return p.ajudaDeslocamentoCentavos > 0
    ? `${base}, com ajuda de deslocamento de ${formatarMoeda(p.ajudaDeslocamentoCentavos)}`
    : base;
}

/** Resumo do que há a receber: só o liberado vira número; o resto, frase. */
export function fraseAReceber(aReceber: readonly PagamentoEquipe[]): string {
  const liberado = aReceber
    .filter((p) => p.status === "liberado")
    .reduce((soma, p) => soma + p.totalCentavos, 0);
  const aguardando = aReceber.filter((p) => p.status === "bloqueado").length;
  const partes = [
    liberado > 0 ? `${formatarMoeda(liberado)} liberado para pagamento` : null,
    aguardando === 1
      ? "1 pagamento aguardando liberação"
      : aguardando > 1
        ? `${aguardando} pagamentos aguardando liberação`
        : null,
  ].filter(Boolean);
  return `${partes.join(" e ")}.`;
}
