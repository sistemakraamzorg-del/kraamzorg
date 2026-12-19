import { describe, expect, it } from "vitest";
import type { PainelExecutivo } from "@/lib/dados/tipos-gestao";
import { combinarPaineis, metasProporcionais } from "./combinar";

function painel(
  mes: string,
  n: {
    leads: number;
    contratos: number;
    fat: number;
    prom: number;
    det: number;
    resp: number;
    rec: number;
    custo: number;
  },
): PainelExecutivo {
  return {
    geradoEm: "",
    mes,
    metas: {
      contratosMes: 4,
      familiasMes: 3,
      faturamentoMesCentavos: 100,
      nps: 70,
    },
    progresso: {
      contratos: n.contratos,
      familias: 1,
      faturamentoCentavos: n.fat,
      nps: null,
    },
    congelamento: null,
    comercial: {
      leads: n.leads,
      sessoesRealizadas: 1,
      contratosAssinados: n.contratos,
      conversaoPct: null,
      faturamentoCentavos: n.fat,
      ticketMedioCentavos: null,
    },
    marketing: {
      leadsPorOrigem: [{ origem: "google", leads: n.leads }],
      custoPorCanal: [{ canal: null, centavos: 10 }],
      custoTotalCentavos: 10,
      receitaPorOrigem: [],
      receitaPorCampanha: [],
    },
    operacao: {
      familiasAtivas: mes === "2026-12-01" ? 9 : 5,
      familiasIniciadas: 1,
      visitasRealizadas: 2,
      ocorrenciasAbertas: 0,
      capacidadeSemanas: 8,
      capacidade: [],
      semanasEmSobrevenda: 0,
      semanasEmAtencao: 0,
    },
    experiencia: {
      respostas: n.resp,
      promotores: n.prom,
      detratores: n.det,
      amostraMinima: 5,
      nps: null,
      indicacoes: 1,
      depoimentos: 0,
    },
    financeiro: {
      recebimentosCentavos: n.rec,
      custosCentavos: n.custo,
      resultadoCentavos: n.rec - n.custo,
      margemPct: null,
      inadimplenciaPct: 3,
      vencidoCentavos: 0,
      previsaoAVencerCentavos: 0,
      previsaoAtrasadasCentavos: 0,
      faturamentoCentavos: n.fat,
    },
  };
}

describe("combinarPaineis: soma os meses do recorte", () => {
  it("soma contagens, recalcula as taxas e multiplica as metas mensais", () => {
    const p = combinarPaineis([
      painel("2026-11-01", {
        leads: 6,
        contratos: 1,
        fat: 300,
        prom: 2,
        det: 1,
        resp: 3,
        rec: 200,
        custo: 50,
      }),
      painel("2026-12-01", {
        leads: 4,
        contratos: 2,
        fat: 600,
        prom: 2,
        det: 0,
        resp: 3,
        rec: 100,
        custo: 100,
      }),
    ]);
    expect(p.mes).toBe("2026-11-01");
    expect(p.comercial.leads).toBe(10);
    expect(p.comercial.conversaoPct).toBe(30);
    expect(p.comercial.ticketMedioCentavos).toBe(300);
    // 6 respostas (mínimo 5): (4 − 1) / 6 = 50.
    expect(p.experiencia.nps).toBe(50);
    expect(p.progresso.nps).toBe(50);
    expect(p.financeiro.resultadoCentavos).toBe(150);
    expect(p.financeiro.margemPct).toBe(50);
    expect(p.marketing.leadsPorOrigem).toEqual([
      { origem: "google", leads: 10 },
    ]);
    expect(p.marketing.custoPorCanal).toEqual([{ canal: null, centavos: 20 }]);
    // "Agora" vem do mês mais recente.
    expect(p.operacao.familiasAtivas).toBe(9);
    expect(p.operacao.familiasIniciadas).toBe(2);
    expect(p.metas).toEqual({
      contratosMes: 8,
      familiasMes: 6,
      faturamentoMesCentavos: 200,
      nps: 70,
    });
  });

  it("um mês só volta igual", () => {
    const um = painel("2026-12-01", {
      leads: 1,
      contratos: 0,
      fat: 0,
      prom: 0,
      det: 0,
      resp: 0,
      rec: 0,
      custo: 0,
    });
    expect(combinarPaineis([um])).toBe(um);
  });
});

describe("metasProporcionais", () => {
  const metas = {
    contratosMes: 18,
    familiasMes: 3,
    faturamentoMesCentavos: 7_560_000,
    nps: 70,
  };

  it("reduz as metas aos dias cobertos e mantém o NPS", () => {
    // 01/12 a 19/12: 19 de 31 dias. 18 × 19/31 = 11,03.
    expect(metasProporcionais(metas, 19, 31)).toEqual({
      contratosMes: 11,
      familiasMes: 2,
      faturamentoMesCentavos: 4_633_500,
      nps: 70,
    });
  });

  it("não zera uma meta que existe e não mexe no recorte fechado", () => {
    expect(metasProporcionais(metas, 1, 31).familiasMes).toBe(1);
    expect(
      metasProporcionais({ ...metas, familiasMes: 0 }, 1, 31).familiasMes,
    ).toBe(0);
    expect(metasProporcionais(metas, 31, 31)).toBe(metas);
  });
});
