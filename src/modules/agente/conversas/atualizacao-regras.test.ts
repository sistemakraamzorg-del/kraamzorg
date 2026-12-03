import { describe, expect, it } from "vitest";
import { podeAtualizarAgora } from "./atualizacao-regras";

describe("podeAtualizarAgora (revisão 2, item 12)", () => {
  it("não atualiza com a aba oculta", () => {
    expect(podeAtualizarAgora("hidden", null)).toBe(false);
  });

  it("atualiza com a aba visível e nada em foco", () => {
    expect(podeAtualizarAgora("visible", null)).toBe(true);
    expect(podeAtualizarAgora("visible", { tagName: "BUTTON", isContentEditable: false })).toBe(true);
  });

  it("não atualiza enquanto a pessoa digita num campo ou texto editável", () => {
    expect(podeAtualizarAgora("visible", { tagName: "TEXTAREA", isContentEditable: false })).toBe(false);
    expect(podeAtualizarAgora("visible", { tagName: "INPUT", isContentEditable: false })).toBe(false);
    expect(podeAtualizarAgora("visible", { tagName: "DIV", isContentEditable: true })).toBe(false);
  });
});
