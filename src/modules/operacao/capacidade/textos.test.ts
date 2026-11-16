import { describe, expect, it } from "vitest";
import type {
  CapacidadeVisao,
  MesCapacidade,
  SemanaCapacidade,
} from "@/lib/dados/tipos-gestao";
import {
  ROTULO_COBERTURA,
  detalheDaSemana,
  familiasDoMes,
  fraseDosMeses,
  fraseResumo,
  notaDoAlerta,
  textoDoAlerta,
  tituloDoMes,
} from "./textos";

// PRD 3.4 e 10.2 [v4.8] (reunião de 10/11): capacidade em duas medidas, com o
// alerta dito em famílias, e sem enfermeira backup em nenhum texto (D-25).

const mes = (parcial: Partial<MesCapacidade>): MesCapacidade => ({
  mes: "2026-11-01",
  familiasEsperadas: 12.4,
  limiteFamilias: 20,
  ocupacaoPct: 62,
  nivel: "folga",
  ...parcial,
});

const semana = (parcial: Partial<SemanaCapacidade>): SemanaCapacidade => ({
  semana: "2026-11-16",
  ocupacaoPct: 60,
  familiasEsperadas: 3,
  familiasP90: 4,
  probExcessoPct: 2,
  profissionaisAtivas: 4,
  capacidadeEquipe: 8,
  cobertura: "ok",
  nivel: "folga",
  ...parcial,
});

const visao = (parcial: Partial<CapacidadeVisao>): CapacidadeVisao => ({
  geradoEm: "2026-11-16T12:00:00Z",
  semanas: 8,
  distribuicao: {
    modelo: "probabilistico",
    fonte: "referencia",
    versao: "v",
    descricao: null,
    historicoN: 0,
    historicoMinimo: 30,
    faixas: [],
  },
  limites: { alertaPct: 80, sobrevendaProbPct: 10, familiasMes: 20 },
  regioes: [
    {
      regiaoId: "r1",
      regiao: "São Paulo",
      limiteFamilias: 5,
      semanas: [semana({})],
    },
  ],
  meses: [mes({})],
  alertas: [],
  ...parcial,
});

describe("alerta dito em famílias", () => {
  it("4 de 5 na semana e 16 de 20 no mês, sempre do limite e do percentual", () => {
    expect(notaDoAlerta(5, 80, "na semana")).toBe(
      "Alerta a partir de 4 famílias na semana (80% do limite de 5).",
    );
    expect(notaDoAlerta(20, 80, "no mês")).toBe(
      "Alerta a partir de 16 famílias no mês (80% do limite de 20).",
    );
    expect(notaDoAlerta(1, 80, "na semana")).toContain("1 família na semana");
  });
});

describe("medida do mês", () => {
  it("mostra as famílias esperadas contra o limite e o nome do mês", () => {
    expect(familiasDoMes(mes({}))).toBe("12,4 de 20 famílias");
    expect(tituloDoMes(mes({}))).toBe("Novembro de 2026");
  });

  it("fica calada com todos os meses tranquilos", () => {
    expect(fraseDosMeses([mes({}), mes({ mes: "2026-12-01" })])).toBe("");
  });

  it("avisa o mês em atenção e, antes dele, o que passa do limite", () => {
    expect(fraseDosMeses([mes({ nivel: "atencao" })])).toBe(
      "Novembro de 2026 pede atenção pelo total de famílias no mês.",
    );
    expect(
      fraseDosMeses([
        mes({ nivel: "atencao" }),
        mes({ mes: "2026-12-01", nivel: "acima" }),
        mes({ mes: "2027-01-01", nivel: "acima" }),
      ]),
    ).toBe(
      "Dezembro de 2026 e janeiro de 2027 passam do limite de famílias no mês.",
    );
  });

  it("a abertura da tela junta a semana e o mês", () => {
    const frase = fraseResumo(visao({ meses: [mes({ nivel: "atencao" })] }));
    expect(frase).toContain("nenhuma região passa do limite da semana");
    expect(frase).toContain("Novembro de 2026 pede atenção");
  });
});

describe("sem enfermeira backup nos textos (D-25)", () => {
  const textos = [
    ...Object.values(ROTULO_COBERTURA),
    ...detalheDaSemana(semana({ cobertura: "sem_reserva", nivel: "atencao" })),
    fraseResumo(visao({})),
    fraseResumo(
      visao({
        alertas: [
          {
            regiaoId: "r1",
            regiao: "São Paulo",
            semana: "2026-11-16",
            nivel: "atencao",
            probExcessoPct: 2,
            ocupacaoPct: 80,
            cobertura: "sem_reserva",
          },
        ],
      }),
    ),
    textoDoAlerta({
      regiaoId: "r1",
      regiao: "São Paulo",
      semana: "2026-11-16",
      nivel: "sobrevenda",
      probExcessoPct: 40,
      ocupacaoPct: 120,
      cobertura: "sem_reserva",
    }),
  ];

  it("nenhum texto fala em backup ou reserva", () => {
    for (const t of textos) {
      expect(t.toLowerCase()).not.toMatch(/backup|reserva/);
    }
  });

  it("equipe abaixo do necessário continua dita", () => {
    expect(
      textoDoAlerta({
        regiaoId: "r1",
        regiao: "São Paulo",
        semana: "2026-11-16",
        nivel: "atencao",
        probExcessoPct: 2,
        ocupacaoPct: 85,
        cobertura: "insuficiente",
      }),
    ).toBe("Ocupação de 85%. Equipe abaixo do necessário.");
  });
});
