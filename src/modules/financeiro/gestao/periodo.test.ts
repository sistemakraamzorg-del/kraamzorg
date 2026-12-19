import { describe, expect, it } from "vitest";
import type { Lancamento, Lancamentos } from "@/lib/dados/tipos-gestao";
import {
  buscaComMesAntigo,
  dreDosLancamentos,
  lancamentosDoIntervalo,
  mesesDoIntervalo,
  receitaPorDia,
} from "./periodo";

const l = (
  tipo: Lancamento["tipo"],
  id: string,
  data: string,
  valorCentavos: number,
  categoria = tipo === "receita" ? "cobranca" : "marketing_anuncios",
): Lancamento => ({ tipo, id, data, categoria, descricao: id, valorCentavos });

const mes = (m: string, lancamentos: Lancamento[]): Lancamentos => ({
  mes: m,
  lancamentos,
  receitasCentavos: 0,
  despesasCentavos: 0,
  saldoCentavos: 0,
});

describe("período do financeiro sobre a função mensal", () => {
  it("lista os meses que o intervalo toca, virando o ano", () => {
    expect(
      mesesDoIntervalo({ desde: "2026-11-20", ate: "2027-01-05" }),
    ).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"]);
    expect(
      mesesDoIntervalo({ desde: "2026-12-01", ate: "2026-12-19" }),
    ).toEqual(["2026-12-01"]);
  });

  it("filtra pelo dia, soma e calcula o DRE com a margem do banco", () => {
    const lidos = [
      mes("2026-11-01", [
        l("receita", "r1", "2026-11-19", 10_000),
        l("receita", "r2", "2026-11-20", 30_000),
      ]),
      mes("2026-12-01", [
        l("despesa", "d1", "2026-12-02", 9_000),
        l("despesa", "d2", "2026-12-10", 1_000, "tecnologia"),
        l("receita", "r3", "2026-12-20", 50_000),
      ]),
    ];
    const lanc = lancamentosDoIntervalo(lidos, {
      desde: "2026-11-20",
      ate: "2026-12-19",
    });
    expect(lanc.lancamentos.map((x) => x.id)).toEqual(["r2", "d1", "d2"]);
    expect(lanc.receitasCentavos).toBe(30_000);
    expect(lanc.saldoCentavos).toBe(20_000);
    const dre = dreDosLancamentos(lanc);
    expect(dre.resultadoCentavos).toBe(20_000);
    expect(dre.margemPct).toBe(66.7);
    expect(
      dre.despesasPorCategoria.find((c) => c.categoria === "tecnologia")
        ?.centavos,
    ).toBe(1_000);
    expect(dreDosLancamentos({ ...lanc, receitasCentavos: 0 }).margemPct).toBe(
      null,
    );
    expect(
      receitaPorDia(lanc, { desde: "2026-11-19", ate: "2026-11-21" }),
    ).toEqual([0, 30_000, 0]);
  });

  it("link antigo com ?mes vira o período equivalente", () => {
    const hoje = "2026-12-19";
    expect(buscaComMesAntigo({ mes: "2026-12" }, hoje)).toEqual({
      periodo: "mes",
    });
    expect(buscaComMesAntigo({ mes: "2026-11" }, hoje)).toEqual({
      periodo: "mes-anterior",
    });
    expect(buscaComMesAntigo({ mes: "2026-02" }, hoje)).toEqual({
      periodo: "personalizado",
      de: "2026-02-01",
      ate: "2026-02-28",
    });
    expect(buscaComMesAntigo({ mes: "2026-02", periodo: "7d" }, hoje)).toEqual({
      mes: "2026-02",
      periodo: "7d",
    });
  });
});
