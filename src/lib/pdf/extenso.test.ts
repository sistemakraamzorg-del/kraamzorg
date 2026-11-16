import { describe, expect, it } from "vitest";
import { numeroComExtenso, numeroPorExtenso, valorPorExtenso } from "./extenso";

describe("numeroPorExtenso", () => {
  it.each([
    [0, "zero"],
    [6, "seis"],
    [8, "oito"],
    [12, "doze"],
    [21, "vinte e um"],
    [100, "cem"],
    [101, "cento e um"],
    [1000, "mil"],
    [1100, "mil e cem"],
    [2500, "dois mil e quinhentos"],
    [3900, "três mil e novecentos"],
    [6700, "seis mil e setecentos"],
    [8100, "oito mil e cem"],
    [4550, "quatro mil quinhentos e cinquenta"],
    [10000, "dez mil"],
    [1_000_001, "um milhão e um"],
  ])("%i", (n, esperado) => {
    expect(numeroPorExtenso(n)).toBe(esperado);
  });

  it("recusa fora da faixa", () => {
    expect(() => numeroPorExtenso(-1)).toThrow(RangeError);
    expect(() => numeroPorExtenso(1.5)).toThrow(RangeError);
  });
});

describe("numeroComExtenso e valorPorExtenso", () => {
  it("dias", () => expect(numeroComExtenso(12)).toBe("12 (doze)"));

  it("os valores dos três modelos da Kraamzorg", () => {
    expect(valorPorExtenso(810000)).toBe("R$ 8.100,00 (oito mil e cem reais)");
    expect(valorPorExtenso(390000)).toBe(
      "R$ 3.900,00 (três mil e novecentos reais)",
    );
    expect(valorPorExtenso(670000)).toBe(
      "R$ 6.700,00 (seis mil e setecentos reais)",
    );
  });

  it("centavos e singular", () => {
    expect(valorPorExtenso(143333)).toBe(
      "R$ 1.433,33 (mil quatrocentos e trinta e três reais e trinta e três centavos)",
    );
    expect(valorPorExtenso(100)).toBe("R$ 1,00 (um real)");
    expect(valorPorExtenso(1)).toBe("R$ 0,01 (um centavo)");
  });
});
