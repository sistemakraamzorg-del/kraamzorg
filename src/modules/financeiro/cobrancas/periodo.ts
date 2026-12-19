import type {
  LinhaCobranca,
  ResumoCobrancas,
} from "@/lib/dados/tipos-contrato";
import { noIntervalo, type Intervalo } from "@/lib/periodo";

/**
 * Filtro de período das cobranças (19/12). A paga entra pelo dia do pagamento
 * (regime de caixa, como o DRE); as outras, pelo vencimento.
 */
export function cobrancasDoIntervalo(
  linhas: LinhaCobranca[],
  p: Intervalo,
): LinhaCobranca[] {
  return linhas.filter((c) =>
    noIntervalo(c.situacao === "paga" ? c.pagoEm : c.vencimento, p),
  );
}

/** Mesma conta do resumo de `api.cobrancas` (0019), só sobre as linhas dadas. */
export function resumoDasCobrancas(linhas: LinhaCobranca[]): ResumoCobrancas {
  const de = (s: LinhaCobranca["situacao"]) =>
    linhas.filter((c) => c.situacao === s);
  const abertas = de("aberta");
  const vencidas = de("vencida");
  const pagas = de("paga");
  return {
    abertas: abertas.length,
    vencidas: vencidas.length,
    pagas: pagas.length,
    aReceberCentavos: [...abertas, ...vencidas].reduce(
      (s, c) => s + c.valorCentavos,
      0,
    ),
    recebidoCentavos: pagas.reduce((s, c) => s + (c.valorPagoCentavos ?? 0), 0),
  };
}
