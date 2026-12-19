import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { metricasDemonstracao } from "../repositorio";

describe("métricas da Isadora na demonstração seguem o período", () => {
  beforeEach(() => {
    vi.stubEnv("KZ_DADOS", "demonstracao");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "desenvolvimento");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("conta só as conversas cuja primeira mensagem cai no intervalo", () => {
    const hoje = hojeBrasilia();
    const atual = metricasDemonstracao("2000-01-01", hoje);
    const antigo = metricasDemonstracao("2000-01-01", "2000-01-31");
    expect(atual.leadsTotal).toBeGreaterThan(0);
    expect(antigo.leadsTotal).toBe(0);
    expect(antigo.leadsQueRespondemPct).toBeNull();
  });
});
