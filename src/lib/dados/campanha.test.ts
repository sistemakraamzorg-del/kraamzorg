import { describe, expect, it } from "vitest";
import { campanhaDaOrigem } from "./campanha";

describe("campanhaDaOrigem (0116, D-42)", () => {
  it("usa a campanha do UTM e, sem ela, o título do anúncio", () => {
    expect(campanhaDaOrigem({ utm_campaign: " dezembro_2026 ", anuncio_titulo: "Outro" })).toBe("dezembro_2026");
    expect(campanhaDaOrigem({ utm_source: "meta", anuncio_titulo: "Campanha de dezembro" })).toBe("Campanha de dezembro");
  });

  it("sem campanha nem anúncio, ou com dado que não é objeto, devolve nulo", () => {
    expect(campanhaDaOrigem({ utm_source: "meta", fbclid: "x" })).toBeNull();
    expect(campanhaDaOrigem({ utm_campaign: "  " })).toBeNull();
    expect(campanhaDaOrigem(null)).toBeNull();
    expect(campanhaDaOrigem("texto")).toBeNull();
    expect(campanhaDaOrigem(["a"])).toBeNull();
  });
});
