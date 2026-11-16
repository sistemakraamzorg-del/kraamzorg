import { describe, expect, it } from "vitest";
import { formatarMedia, mesPorExtenso } from "./textos";

describe("textos das avaliações", () => {
  it("mês por extenso e média com vírgula", () => {
    expect(mesPorExtenso("2026-10")).toBe("outubro de 2026");
    expect(mesPorExtenso("lixo")).toBe("lixo");
    expect(formatarMedia(9.5)).toBe("9,5");
    expect(formatarMedia(null)).toBe("sem nota");
  });
});
