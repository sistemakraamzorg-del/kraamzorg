import { describe, expect, it } from "vitest";
import type { LinhaCobranca } from "@/lib/dados/tipos-contrato";
import { cobrancasDoIntervalo, resumoDasCobrancas } from "./periodo";

const c = (
  id: string,
  situacao: LinhaCobranca["situacao"],
  vencimento: string,
  pagoEm: string | null = null,
): LinhaCobranca => ({
  id,
  contratoId: "k",
  familiaId: "f",
  familiaNome: "Família",
  parcela: 1,
  valorCentavos: 1_000,
  vencimento,
  situacao,
  pagoEm,
  valorPagoCentavos: pagoEm ? 900 : null,
  metodo: null,
  parcelasCartao: null,
  temLink: false,
  notaStatus: null,
});

describe("cobranças no período", () => {
  it("paga entra pelo dia do pagamento (Brasília), as outras pelo vencimento", () => {
    const linhas = [
      c("a", "aberta", "2026-12-10"),
      c("v", "vencida", "2026-11-30"),
      // Venceu em novembro, paga em 01/12 às 01h de Brasília (04h UTC).
      c("p", "paga", "2026-11-15", "2026-12-01T04:00:00Z"),
      // Paga em 30/11 às 23h de Brasília (02h UTC de 01/12): fica fora.
      c("q", "paga", "2026-12-05", "2026-12-01T02:00:00Z"),
    ];
    const dez = cobrancasDoIntervalo(linhas, {
      desde: "2026-12-01",
      ate: "2026-12-19",
    });
    expect(dez.map((x) => x.id)).toEqual(["a", "p"]);
    expect(resumoDasCobrancas(dez)).toEqual({
      abertas: 1,
      vencidas: 0,
      pagas: 1,
      aReceberCentavos: 1_000,
      recebidoCentavos: 900,
    });
  });
});
