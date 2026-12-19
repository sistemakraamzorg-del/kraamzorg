import { describe, expect, it } from "vitest";
import { diferencaEmDias } from "@/lib/agenda/datas";
import { janelasDaAgenda, visitasPorProfissional } from "./visitas-periodo";

describe("visitas do período", () => {
  it("30 dias cabem numa janela só", () => {
    expect(janelasDaAgenda({ desde: "2026-11-20", ate: "2026-12-19" })).toEqual(
      [{ desde: "2026-11-20", ate: "2026-12-19" }],
    );
  });

  it("um ano vira janelas contíguas de até 62 dias entre as pontas", () => {
    const j = janelasDaAgenda({ desde: "2026-01-01", ate: "2026-12-19" });
    expect(j[0]!.desde).toBe("2026-01-01");
    expect(j.at(-1)!.ate).toBe("2026-12-19");
    for (const [i, x] of j.entries()) {
      expect(diferencaEmDias(x.desde, x.ate)).toBeLessThanOrEqual(62);
      if (i > 0) expect(diferencaEmDias(j[i - 1]!.ate, x.desde)).toBe(1);
    }
  });

  it("conta só a visita que ocupa a agenda", () => {
    const m = visitasPorProfissional([
      { profissionalId: "a", estado: "concluida" },
      { profissionalId: "a", estado: "agendada" },
      { profissionalId: "a", estado: "cancelada" },
      { profissionalId: "b", estado: "reagendada" },
    ]);
    expect(m.get("a")).toBe(2);
    expect(m.has("b")).toBe(false);
  });
});
