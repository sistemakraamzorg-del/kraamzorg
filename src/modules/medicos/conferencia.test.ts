import { describe, expect, it } from "vitest";
import { linkConferencia, rotuloCrm } from "./conferencia";

const CONFERENCIA = {
  SP: { rotulo: "CREMESP", url: "https://guiamedico.cremesp.org.br/" },
  outras: { rotulo: "CFM", url: "https://portal.cfm.org.br/busca-medicos/" },
};

describe("conferência do CRM", () => {
  it("SP vai ao Guia Médico do CREMESP", () => {
    expect(linkConferencia(CONFERENCIA, "SP")?.url).toContain("cremesp");
  });
  it("outra UF vai à busca do CFM", () => {
    expect(linkConferencia(CONFERENCIA, "PR")?.url).toContain("cfm");
  });
  it("sem UF não há link", () => {
    expect(linkConferencia(CONFERENCIA, null)).toBeNull();
  });
  it("rótulo do CRM só com número e UF", () => {
    expect(rotuloCrm("123456", "SP")).toBe("CRM 123456/SP");
    expect(rotuloCrm(null, "SP")).toBeNull();
  });
});
