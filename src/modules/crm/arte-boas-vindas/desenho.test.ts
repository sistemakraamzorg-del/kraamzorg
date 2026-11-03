import { describe, expect, it } from "vitest";
import { quebrarNome, tamanhoQueCabe, textoDoNome } from "./desenho";

describe("arte de boas-vindas", () => {
  it("troca {nome} sem espaços nas pontas e nunca deixa a variável na arte", () => {
    expect(textoDoNome("{nome},", "  Helena ")).toBe("Helena,");
  });

  it("diminui a fonte até o nome caber no cartão, sem passar do mínimo", () => {
    // Largura falsa: cada letra ocupa metade do tamanho da fonte.
    const medir = (t: number, l: string) => (l.length * t) / 2;
    expect(tamanhoQueCabe(["Ana,"], 270, 112, 44, medir)).toBe(112);
    // "Helena," (7 letras): 7 x t / 2 <= 270 a partir de t = 76.
    expect(tamanhoQueCabe(["Helena,"], 270, 112, 44, medir)).toBe(76);
    // Nome que não cabe nem no mínimo fica no mínimo.
    expect(
      tamanhoQueCabe(["Maria Eduarda Beatriz,"], 270, 112, 44, medir),
    ).toBe(44);
  });

  it("nome longo quebra em duas linhas no espaço mais perto do meio", () => {
    const cabe = (l: string) => l.length <= 15;
    expect(quebrarNome("Helena,", cabe)).toEqual(["Helena,"]);
    expect(quebrarNome("Maria Fernanda Albuquerque,", cabe)).toEqual([
      "Maria Fernanda",
      "Albuquerque,",
    ]);
    expect(quebrarNome("Albuquerquemonteiro,", cabe)).toEqual([
      "Albuquerquemonteiro,",
    ]);
  });
});
