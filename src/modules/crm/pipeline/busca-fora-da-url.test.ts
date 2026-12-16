import { describe, expect, it } from "vitest";
import {
  BUSCA_MAXIMO,
  buscaDoCookie,
  destinoDoFiltro,
} from "./busca-fora-da-url";

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

describe("busca do pipeline fora da URL (LGPD-03)", () => {
  it("o endereço leva os filtros e uma chave, nunca o termo", () => {
    const { caminho, cookie } = destinoDoFiltro(
      formulario({
        pipeline: "2",
        visao: "tabela",
        busca: "  Família Teste Lua ",
        regiaoId: "r1",
        classificacao: "",
        minhas: "1",
      }),
      () => "abc12345",
    );
    expect(caminho).toBe(
      "/pipeline?pipeline=2&visao=tabela&regiaoId=r1&minhas=1&b=abc12345",
    );
    expect(caminho).not.toMatch(/Lua|busca/);
    expect(buscaDoCookie(cookie ?? undefined, "abc12345")).toBe(
      "Família Teste Lua",
    );
  });

  it("sem termo, não há chave nem cookie", () => {
    const { caminho, cookie } = destinoDoFiltro(
      formulario({ pipeline: "3", busca: "   " }),
      () => "x",
    );
    expect(caminho).toBe("/pipeline?pipeline=3");
    expect(cookie).toBeNull();
  });

  it("campo fora da lista não vai para o endereço, e o termo tem teto", () => {
    const { caminho, cookie } = destinoDoFiltro(
      formulario({ pipeline: "1", outro: "x", busca: "a".repeat(500) }),
      () => "k",
    );
    expect(caminho).toBe("/pipeline?pipeline=1&b=k");
    expect(buscaDoCookie(cookie ?? undefined, "k")).toHaveLength(BUSCA_MAXIMO);
  });

  it("o termo só vale com a chave do endereço: sem ela, ou com outra, a tela abre sem busca", () => {
    const { cookie } = destinoDoFiltro(
      formulario({ pipeline: "1", busca: "Aurora" }),
      () => "k1",
    );
    expect(buscaDoCookie(cookie!, undefined)).toBeUndefined();
    expect(buscaDoCookie(cookie!, "k2")).toBeUndefined();
    expect(buscaDoCookie(undefined, "k1")).toBeUndefined();
    expect(buscaDoCookie("isto não é json", "k1")).toBeUndefined();
  });
});
