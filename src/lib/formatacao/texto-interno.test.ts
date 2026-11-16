import { describe, expect, it } from "vitest";
import { textoLimpoDeCodigos as limpa } from "./texto-interno";

describe("textoLimpoDeCodigos", () => {
  it("tira códigos e marcas de trabalho", () => {
    expect(limpa("Prazo em dias (PRD 6.10). [confirmar: Edilaine]")).toBe(
      "Prazo em dias.",
    );
    expect(limpa("Taxa do Pix, decisão do Gabriel em 21/10, vale C-04.")).toBe(
      "Taxa do Pix, vale.",
    );
    expect(limpa("Criado na migration 0010 [v4.2]")).toBe("Criado na");
  });
  it("deixa texto limpo como está", () => {
    expect(limpa("Desconto de 5% no Pix.")).toBe("Desconto de 5% no Pix.");
  });
});
