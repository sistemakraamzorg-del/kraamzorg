import { formatarPct } from "@/lib/gestao/formato";

/**
 * Variação contra o período anterior (ficha da Prisma de 19/12, seção 2). A
 * cor diz se o número melhorou ou piorou, não se subiu ou desceu: cada
 * indicador declara o `sentido`. Em contexto sensível (ocorrências, clínico,
 * equipe) a cor é sempre neutra.
 */

export type Sentido = "maior-melhor" | "menor-melhor" | "neutro";
export type TomVariacao = "ok" | "alerta" | "neutro";

export type Variacao =
  | { tipo: "sem-comparacao" }
  | { tipo: "estavel" }
  | {
      tipo: "mudou";
      /** Percentual com sinal, arredondado a 1 casa. */
      pct: number;
      /** Diferença absoluta com sinal (atual − anterior). */
      diferenca: number;
      tom: TomVariacao;
      amostraPequena: boolean;
    };

export interface OpcoesVariacao {
  sentido?: Sentido;
  /** Ocorrência, clínico, equipe: nunca verde nem vermelho. */
  sensivel?: boolean;
  /**
   * Abaixo disso (o maior dos dois períodos), mostra a diferença absoluta antes
   * do percentual com "amostra pequena". Vem de `parametro`; nulo desliga.
   */
  limiarAmostra?: number | null;
}

export function calcularVariacao(
  atual: number,
  anterior: number | null | undefined,
  { sentido = "neutro", sensivel = false, limiarAmostra = null }: OpcoesVariacao = {},
): Variacao {
  // Base zero ou sem dado: nunca "+∞%" nem "+100%" vindo do zero.
  if (anterior === null || anterior === undefined || anterior === 0)
    return { tipo: "sem-comparacao" };
  const pct = Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10;
  if (pct === 0) return { tipo: "estavel" };
  const subiu = pct > 0;
  const tom: TomVariacao =
    sensivel || sentido === "neutro"
      ? "neutro"
      : subiu === (sentido === "maior-melhor")
        ? "ok"
        : "alerta";
  return {
    tipo: "mudou",
    pct,
    diferenca: atual - anterior,
    tom,
    amostraPequena:
      limiarAmostra !== null && Math.max(atual, anterior) < limiarAmostra,
  };
}

/** Menos tipográfico (U+2212), nunca hífen nem travessão. */
const MENOS = "\u2212";

/** "+12,5%" ou "−8%". */
export function pctComSinal(pct: number): string {
  return `${pct > 0 ? "+" : MENOS}${formatarPct(Math.abs(pct))}`;
}

function quantidade(n: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(
    Math.abs(n),
  );
}

/**
 * Texto visível e texto do leitor de tela. `diferencaTexto` escreve a
 * diferença absoluta quando ela não é contagem (ex.: moeda).
 */
export function textoVariacao(
  v: Variacao,
  diferencaTexto?: (n: number) => string,
): { visivel: string; leitor: string } {
  if (v.tipo === "sem-comparacao")
    return {
      visivel: "sem comparação",
      leitor: "sem comparação com o período anterior",
    };
  if (v.tipo === "estavel")
    return {
      visivel: "estável vs. período anterior",
      leitor: "estável em relação ao período anterior",
    };
  const verbo = v.pct > 0 ? "aumentou" : "diminuiu";
  const leitor = `${verbo} ${formatarPct(Math.abs(v.pct))} em relação ao período anterior`;
  if (v.amostraPequena) {
    const dif = diferencaTexto
      ? diferencaTexto(Math.abs(v.diferenca))
      : quantidade(v.diferenca);
    return {
      visivel: `${dif} a ${v.diferenca > 0 ? "mais" : "menos"} (${pctComSinal(v.pct)}), amostra pequena`,
      leitor: `${leitor}, amostra pequena`,
    };
  }
  return { visivel: `${pctComSinal(v.pct)} vs. período anterior`, leitor };
}

/**
 * Para o painel que fala (DESIGN §11.10): "1 a mais que no período anterior
 * (+33%)". Sem comparação ou estável, frase curta equivalente.
 */
export function fraseDiferenca(
  v: Variacao,
  diferencaTexto?: (n: number) => string,
): string {
  if (v.tipo === "sem-comparacao") return "sem comparação com o período anterior";
  if (v.tipo === "estavel") return "igual ao período anterior";
  const dif = diferencaTexto
    ? diferencaTexto(Math.abs(v.diferenca))
    : quantidade(v.diferenca);
  return `${dif} a ${v.diferenca > 0 ? "mais" : "menos"} que no período anterior (${pctComSinal(v.pct)})`;
}

/** Chave do parâmetro do limiar de amostra pequena (proposta 20, [confirmar: Leonardo]). */
export const PARAMETRO_AMOSTRA_MINIMA = "metricas_amostra_minima";

/** Lê o limiar no `parametro`; ausente ou inválido desliga a nota. */
export async function lerLimiarAmostra(configuracoes: {
  lerParametro(chave: string): Promise<{ valor: unknown } | null>;
}): Promise<number | null> {
  try {
    const p = await configuracoes.lerParametro(PARAMETRO_AMOSTRA_MINIMA);
    const n = Number(p?.valor);
    return p && Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
