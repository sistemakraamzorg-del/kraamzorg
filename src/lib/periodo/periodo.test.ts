import { describe, expect, it } from "vitest";
import {
  buscaComPeriodo,
  diasDoIntervalo,
  ERRO_ORDEM_DATAS,
  ERRO_PERIODO_LONGO,
  limitesInstante,
  noIntervalo,
  resolverPeriodo,
  rotuloIntervalo,
} from "./index";
import { calcularVariacao, fraseDiferenca, textoVariacao } from "./variacao";

const HOJE = "2026-12-19";

describe("resolverPeriodo", () => {
  it("7, 30 e 90 dias contam hoje e comparam com o bloco igual antes", () => {
    const p = resolverPeriodo({ periodo: "7d" }, "30d", HOJE);
    expect(p).toMatchObject({
      desde: "2026-12-13",
      ate: HOJE,
      anterior: { desde: "2026-12-06", ate: "2026-12-12" },
    });
    const t = resolverPeriodo({ periodo: "30d" }, "mes", HOJE);
    expect(diasDoIntervalo(t)).toBe(30);
    expect(diasDoIntervalo(t.anterior)).toBe(30);
    expect(t.anterior.ate).toBe("2026-11-19");
    expect(diasDoIntervalo(resolverPeriodo({ periodo: "90d" }, "30d", HOJE))).toBe(90);
  });

  it("este mês compara com o mesmo pedaço do mês anterior", () => {
    expect(resolverPeriodo({ periodo: "mes" }, "30d", HOJE)).toMatchObject({
      desde: "2026-12-01",
      ate: HOJE,
      anterior: { desde: "2026-11-01", ate: "2026-11-19" },
    });
    // 31/03: o mês anterior acaba em 28/02.
    expect(
      resolverPeriodo({ periodo: "mes" }, "30d", "2026-03-31").anterior,
    ).toEqual({ desde: "2026-02-01", ate: "2026-02-28" });
  });

  it("mês passado e este ano", () => {
    expect(resolverPeriodo({ periodo: "mes-anterior" }, "30d", "2026-01-10")).toMatchObject({
      desde: "2025-12-01",
      ate: "2025-12-31",
      anterior: { desde: "2025-11-01", ate: "2025-11-30" },
    });
    expect(resolverPeriodo({ periodo: "ano" }, "30d", "2028-02-29")).toMatchObject({
      desde: "2028-01-01",
      anterior: { desde: "2027-01-01", ate: "2027-02-28" },
    });
  });

  it("sem período ou com valor estranho vale o padrão da tela", () => {
    expect(resolverPeriodo({}, "mes", HOJE).chave).toBe("mes");
    expect(resolverPeriodo({ periodo: "xyz" }, "30d", HOJE).chave).toBe("30d");
  });

  it("personalizado válido compara com o intervalo do mesmo tamanho antes", () => {
    const p = resolverPeriodo(
      { periodo: "personalizado", de: "2026-12-10", ate: "2026-12-14" },
      "30d",
      HOJE,
    );
    expect(p).toMatchObject({
      chave: "personalizado",
      anterior: { desde: "2026-12-05", ate: "2026-12-09" },
    });
    expect(p.erro).toBeUndefined();
  });

  it("personalizado inválido volta ao padrão e leva a frase", () => {
    const invertido = resolverPeriodo(
      { periodo: "personalizado", de: "2026-12-14", ate: "2026-12-10" },
      "30d",
      HOJE,
    );
    expect(invertido.chave).toBe("30d");
    expect(invertido.erro).toBe(ERRO_ORDEM_DATAS);
    expect(
      resolverPeriodo({ periodo: "personalizado", de: "2026-12-01", ate: "2026-12-20" }, "30d", HOJE).erro,
    ).toBe(ERRO_ORDEM_DATAS);
    expect(
      resolverPeriodo({ periodo: "personalizado", de: "2025-12-01", ate: HOJE }, "30d", HOJE).erro,
    ).toBe(ERRO_PERIODO_LONGO);
    expect(
      resolverPeriodo({ periodo: "personalizado", de: "2026-02-30", ate: HOJE }, "30d", HOJE).erro,
    ).toBe(ERRO_ORDEM_DATAS);
  });
});

describe("apoio do período", () => {
  const p = resolverPeriodo({ periodo: "mes" }, "30d", HOJE);
  it("rótulo do intervalo em dd/mm/aaaa", () => {
    expect(rotuloIntervalo(p)).toBe(
      "01/12/2026 a 19/12/2026, comparado a 01/11/2026 a 19/11/2026",
    );
  });
  it("instante vira dia de Brasília", () => {
    expect(noIntervalo("2026-12-01T02:00:00Z", p)).toBe(false); // 30/11 em Brasília
    expect(noIntervalo("2026-12-01T03:00:00Z", p)).toBe(true);
    expect(noIntervalo("2026-12-19", p)).toBe(true);
    expect(noIntervalo(null, p)).toBe(false);
  });
  it("limites em timestamptz com fim exclusivo", () => {
    expect(limitesInstante(p)).toEqual({
      inicio: "2026-12-01T00:00:00-03:00",
      fim: "2026-12-20T00:00:00-03:00",
    });
  });
  it("a busca preserva a aba e troca o período", () => {
    expect(
      buscaComPeriodo({ aba: "canais", periodo: "7d", de: "x" }, { chave: "mes" }),
    ).toBe("aba=canais&periodo=mes");
    expect(
      buscaComPeriodo({}, { chave: "personalizado", desde: "2026-12-01", ate: "2026-12-05" }),
    ).toBe("periodo=personalizado&de=2026-12-01&ate=2026-12-05");
  });
});

describe("calcularVariacao", () => {
  it("cor pela polaridade, não pela direção", () => {
    expect(calcularVariacao(112, 100, { sentido: "maior-melhor" })).toMatchObject({ pct: 12, tom: "ok" });
    expect(calcularVariacao(112, 100, { sentido: "menor-melhor" })).toMatchObject({ tom: "alerta" });
    expect(calcularVariacao(92, 100, { sentido: "menor-melhor" })).toMatchObject({ pct: -8, tom: "ok" });
    expect(calcularVariacao(92, 100)).toMatchObject({ tom: "neutro" });
  });
  it("sensível é sempre neutro", () => {
    expect(
      calcularVariacao(5, 2, { sentido: "menor-melhor", sensivel: true }),
    ).toMatchObject({ tom: "neutro" });
  });
  it("base zero ou ausente não compara; arredondado a 0% é estável", () => {
    expect(calcularVariacao(5, 0)).toEqual({ tipo: "sem-comparacao" });
    expect(calcularVariacao(5, null)).toEqual({ tipo: "sem-comparacao" });
    expect(calcularVariacao(1000, 1000.4)).toEqual({ tipo: "estavel" });
  });
  it("amostra pequena mostra a diferença antes", () => {
    const v = calcularVariacao(9, 6, { limiarAmostra: 20 });
    expect(textoVariacao(v).visivel).toBe("3 a mais (+50%), amostra pequena");
    expect(calcularVariacao(30, 20, { limiarAmostra: 20 })).toMatchObject({ amostraPequena: false });
  });
  it("texto com menos tipográfico, vírgula e leitura por extenso", () => {
    const t = textoVariacao(calcularVariacao(87.5, 100));
    expect(t.visivel).toBe("\u221212,5% vs. período anterior");
    expect(t.visivel).not.toContain("-");
    expect(t.leitor).toBe("diminuiu 12,5% em relação ao período anterior");
    expect(textoVariacao({ tipo: "estavel" }).visivel).toBe("estável vs. período anterior");
    expect(textoVariacao({ tipo: "sem-comparacao" }).visivel).toBe("sem comparação");
  });
  it("frase do painel que fala", () => {
    expect(fraseDiferenca(calcularVariacao(4, 3))).toBe(
      "1 a mais que no período anterior (+33,3%)",
    );
  });
});
