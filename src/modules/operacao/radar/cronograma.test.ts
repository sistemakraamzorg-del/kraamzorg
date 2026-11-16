import { describe, expect, it } from "vitest";
import type { Radar, RadarFamilia } from "@/lib/dados/tipos-operacao";
import { montarCronograma, segundaDe, deDia } from "./cronograma";

const fam = (extra: Partial<RadarFamilia>): RadarFamilia =>
  ({
    familiaId: "f1",
    nome: "Família Teste",
    regiaoId: "r1",
    regiao: "Praça A",
    dpp: "2026-10-20",
    titular: null,
    backup: null,
    ...extra,
  }) as RadarFamilia;

const radar = (extra: Partial<Radar>): Radar => ({
  hoje: "2026-10-02",
  janela: { antes: 14, depois: 7 },
  limiteAlertaPct: 80,
  familias: [],
  nasceram: [],
  ocupacao: [],
  ...extra,
});

describe("cronograma", () => {
  it("começa na segunda e tem entre 8 e 12 semanas", () => {
    expect(deDia(segundaDe("2026-10-02"))).toBe("2026-09-28");
    const c = montarCronograma(radar({}));
    expect(c.semanas).toHaveLength(8);
  });

  it("barra usa a janela do radar; família que ainda não nasceu não marca semana sem titular", () => {
    const c = montarCronograma(radar({ familias: [fam({})] }));
    const b = c.barras[0]!;
    expect(b.larg).toBeCloseTo((22 / 56) * 100);
    expect(c.semanas.some((s) => s.destaque === "titular")).toBe(false);
  });

  // PRD 6.5 [v4.8], D-25: sem titular só existe depois do nascimento.
  it("bebê nascido sem titular destaca a semana do nascimento; com enfermeira, não", () => {
    const nasceu = {
      familiaId: "n1",
      nomeFamilia: "Família Teste Nasceu",
      regiaoId: "r1",
      dataNascimento: "2026-10-06",
      estagioP2: "bebe_nasceu" as const,
      previsaoAlta: null,
      titular: null,
    };
    const sem = montarCronograma(radar({ nasceram: [nasceu] }));
    expect(sem.semanas.map((s) => s.destaque)).toEqual([
      "nenhum",
      "titular",
      ...Array.from({ length: 6 }, () => "nenhum"),
    ]);
    expect(sem.semanas[1]!.semTitular).toEqual([nasceu]);

    const com = montarCronograma(
      radar({ nasceram: [{ ...nasceu, titular: "Profissional Teste Sul 1" }] }),
    );
    expect(com.semanas.every((s) => s.destaque !== "titular")).toBe(true);

    // nascimento de antes da régua conta na primeira semana
    const antes = montarCronograma(
      radar({ nasceram: [{ ...nasceu, dataNascimento: "2026-09-20" }] }),
    );
    expect(antes.semanas[0]!.destaque).toBe("titular");
  });

  it("sobrevenda e limite destacam a coluna e entram na linha da praça", () => {
    const c = montarCronograma(
      radar({
        ocupacao: [
          {
            regiaoId: "r1",
            regiao: "Praça A",
            semana: "2026-10-12",
            ocupacaoPct: 110,
            familias: 3,
            acimaDoLimite: true,
          },
        ],
      }),
    );
    expect(c.semanas[2]!.destaque).toBe("capacidade");
    expect(c.capacidade[0]!.celulas[2]!.situacao).toBe("sobrevenda");
  });
});
