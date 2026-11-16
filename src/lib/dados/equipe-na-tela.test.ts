import { describe, expect, it } from "vitest";
import {
  celulaNaTela,
  equipeNaTela,
  escalaNaTela,
  estadoProfissionalNaTela,
} from "./equipe-na-tela";
import type {
  CelulaEscala,
  EquipeVisao,
  EscalaSemana,
  ProfissionalEquipe,
} from "./tipos-equipe";

// PRD 6.5 e 20.6 [v4.8], D-25 (reunião de 10/11): backup e oferta pendente
// saem do selo, da semana, da legenda e da síntese. O enum não perde valor.

describe("estado da profissional na tela", () => {
  it("backup e oferta pendente aparecem como livre; os outros não mudam", () => {
    expect(estadoProfissionalNaTela("backup")).toBe("livre");
    expect(estadoProfissionalNaTela("oferta_pendente")).toBe("livre");
    for (const e of [
      "em_visita",
      "em_atendimento",
      "reservada",
      "folga",
      "livre",
    ] as const) {
      expect(estadoProfissionalNaTela(e)).toBe(e);
    }
  });

  it("na célula da escala, backup e oferta viram livre", () => {
    expect(celulaNaTela("backup")).toBe("livre");
    expect(celulaNaTela("oferta")).toBe("livre");
    expect(celulaNaTela("visita")).toBe("visita");
    expect(celulaNaTela("reservada")).toBe("reservada");
    expect(celulaNaTela("folga")).toBe("folga");
  });
});

describe("equipe na tela", () => {
  const profissional = (extra: Partial<ProfissionalEquipe>) =>
    ({
      id: "p1",
      status: "livre",
      semana: [],
      familias: [],
      ofertasPendentes: 0,
      ...extra,
    }) as ProfissionalEquipe;

  const visao = {
    resumo: {
      emVisita: 1,
      emAtendimento: 2,
      reservada: 0,
      backup: 1,
      ofertaPendente: 2,
      folga: 1,
      livre: 1,
      ofertaMaisAntigaHoras: 18,
    },
    profissionais: [
      profissional({
        status: "backup",
        semana: [
          { dia: "2026-11-16", status: "oferta_pendente" },
          { dia: "2026-11-17", status: "em_atendimento" },
        ],
        familias: [
          { familiaId: "f1", papel: "titular" },
          { familiaId: "f2", papel: "backup" },
        ] as ProfissionalEquipe["familias"],
        ofertasPendentes: 2,
      }),
      profissional({ id: "p2", status: null }),
    ],
  } as EquipeVisao;

  it("o resumo soma backup e oferta em livre, sem perder ninguém", () => {
    const { resumo } = equipeNaTela(visao);
    expect(resumo).toEqual({
      emVisita: 1,
      emAtendimento: 2,
      reservada: 0,
      backup: 0,
      ofertaPendente: 0,
      folga: 1,
      livre: 4,
      ofertaMaisAntigaHoras: null,
    });
    const soma = (r: EquipeVisao["resumo"]) =>
      r.emVisita +
      r.emAtendimento +
      r.reservada +
      r.backup +
      r.ofertaPendente +
      r.folga +
      r.livre;
    expect(soma(resumo)).toBe(soma(visao.resumo));
  });

  it("o selo, a semana e as famílias da profissional não mostram backup nem oferta", () => {
    const [p1, p2] = equipeNaTela(visao).profissionais;
    expect(p1!.status).toBe("livre");
    expect(p1!.semana.map((d) => d.status)).toEqual([
      "livre",
      "em_atendimento",
    ]);
    expect(p1!.familias.map((f) => f.familiaId)).toEqual(["f1"]);
    expect(p1!.ofertasPendentes).toBe(0);
    expect(p2!.status).toBeNull();
  });
});

describe("escala na tela", () => {
  const celula = (estado: CelulaEscala["estado"]): CelulaEscala => ({
    estado,
    visitas: 0,
    conflito: false,
  });

  it("nenhuma célula chega à tela como backup ou oferta", () => {
    const escala = {
      semanaInicio: "2026-11-16",
      limiteVisitasDia: 2,
      profissionais: [
        {
          profissionalId: "p1",
          nome: "Profissional Teste Sul 1",
          dias: [
            { dia: "2026-11-16", manha: celula("backup"), tarde: celula("visita") },
            { dia: "2026-11-17", manha: celula("oferta"), tarde: celula("reservada") },
          ],
        },
      ],
    } as EscalaSemana;
    const dias = escalaNaTela(escala).profissionais[0]!.dias;
    expect(dias.map((d) => [d.manha.estado, d.tarde.estado])).toEqual([
      ["livre", "visita"],
      ["livre", "reservada"],
    ]);
  });
});
