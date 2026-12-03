import { describe, expect, it } from "vitest";
import { desfechosPara, ROTULO_DESFECHO } from "./tipos";

describe("desfechosPara (revisão 2, item 14)", () => {
  it("transferência comercial oferece os quatro desfechos do funil e o neutro", () => {
    expect(desfechosPara("contratar")).toEqual([
      "formulario_enviado",
      "sessao_marcada",
      "condicao_negociada",
      "sem_retorno",
      "atendida_pela_equipe",
    ]);
  });

  it("falha da Isadora, saúde e perda não oferecem desfecho comercial", () => {
    for (const motivo of ["outro", "saude", "perda", "estado_sensivel_escreveu"] as const) {
      expect(desfechosPara(motivo)).toEqual(["atendida_pela_equipe", "sem_retorno"]);
    }
  });

  it("todo desfecho oferecido tem rótulo", () => {
    for (const d of desfechosPara("outro")) expect(ROTULO_DESFECHO[d]).toBeTruthy();
  });
});
