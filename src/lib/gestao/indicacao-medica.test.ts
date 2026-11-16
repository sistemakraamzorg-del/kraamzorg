import { describe, expect, it } from "vitest";
import { INDICACAO_MEDICA, leadsDeIndicacaoMedica } from "./painel";

/**
 * [v4.8] D-26: o painel mostra obstetra e pediatra separados e também a
 * indicação médica somada, com o valor antigo das famílias já cadastradas.
 */
describe("indicação médica somada", () => {
  it("soma a antiga, a do obstetra e a do pediatra, e só elas", () => {
    expect(INDICACAO_MEDICA).toEqual([
      "indicacao_medica",
      "indicacao_obstetra",
      "indicacao_pediatra",
    ]);
    expect(
      leadsDeIndicacaoMedica([
        { origem: "indicacao_medica", leads: 2 },
        { origem: "indicacao_obstetra", leads: 3 },
        { origem: "indicacao_pediatra", leads: 1 },
        { origem: "indicacao_cliente", leads: 4 },
        { origem: "outro", leads: 5 },
      ]),
    ).toBe(6);
    expect(leadsDeIndicacaoMedica([])).toBe(0);
  });
});
