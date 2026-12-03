import { describe, expect, it } from "vitest";
import { semRespostaDaConversa, semRespostaDaLista } from "./modo-agente";

describe("semRespostaDaLista (0103, item 9)", () => {
  it("marca só o motivo de cada conversa: silêncio, desligada ou fora da lista", () => {
    expect(
      semRespostaDaLista({
        ok: true,
        agente_modo: "teste",
        itens: [
          { conversa_id: "a", silencio: true, desligada: false, fora_da_lista: false },
          { conversa_id: "b", silencio: false, desligada: false, fora_da_lista: true },
          { conversa_id: "c", silencio: false, desligada: true, fora_da_lista: false },
          { conversa_id: "d", silencio: false, desligada: false, fora_da_lista: false },
        ],
      }),
    ).toEqual({ a: "silencio", b: "fora_da_lista", c: "desligada" });
  });

  it("sem o formato esperado (função antiga ou resposta inválida), devolve null", () => {
    expect(semRespostaDaLista(null)).toBeNull();
    expect(semRespostaDaLista({ ok: false })).toBeNull();
    expect(semRespostaDaLista({ ok: true, itens: "x" })).toBeNull();
  });

  it("ignora item sem conversa_id", () => {
    expect(
      semRespostaDaLista({ ok: true, itens: [{ silencio: true }, null] }),
    ).toEqual({});
  });
});

describe("semRespostaDaConversa (0103, item 9)", () => {
  it("traduz o modo do banco: silencio, desligado e teste", () => {
    expect(semRespostaDaConversa({ ok: true, modo: "silencio" })).toBe("silencio");
    expect(semRespostaDaConversa({ ok: true, modo: "desligado" })).toBe("desligada");
    expect(semRespostaDaConversa({ ok: true, modo: "teste" })).toBe("fora_da_lista");
  });

  it("modos em que a Isadora responde ou o freio não contam como sem resposta", () => {
    expect(semRespostaDaConversa({ ok: true, modo: "vendas" })).toBeNull();
    expect(semRespostaDaConversa({ ok: true, modo: "humano_nominal" })).toBeNull();
    expect(semRespostaDaConversa({ ok: false, erro: "conversa_nao_encontrada" })).toBeNull();
  });
});
