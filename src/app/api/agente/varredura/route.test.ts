// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const lerEtapas = vi.fn();
vi.mock("@/modules/isadora/leitura-etapa", () => ({ lerEtapas: (...a: unknown[]) => lerEtapas(...a) }));
vi.mock("@/modules/isadora/varredura", () => ({ executarVarredura: async () => ({ respondidas: 0 }) }));
vi.mock("@/modules/isadora/webhook", () => ({ segredoConfere: (a: unknown, b: unknown) => a === b }));

const vazio = { ativo: true, lidas: 0, movidas: 0, falhas: 0, movimentos: [], proximo: null };

describe("rota da varredura", () => {
  beforeEach(() => {
    lerEtapas.mockReset().mockResolvedValue(vazio);
    process.env.CRON_SECRET = "segredo-de-teste";
  });

  it("depois da leitura contínua, lê uma leva dos leads antigos e aplica", async () => {
    const { POST } = await import("./route");
    const r = await POST(new Request("http://x/api/agente/varredura", { method: "POST", headers: { authorization: "Bearer segredo-de-teste" } }));
    const corpo = (await r.json()) as Record<string, unknown>;
    expect(lerEtapas.mock.calls.map((c) => c[0])).toEqual([
      { backfill: false, aplicar: true },
      { backfill: true, aplicar: true, apos: null },
    ]);
    // só contagens na resposta: nenhum id de conversa
    expect(JSON.stringify(corpo)).not.toContain("movimentos");
    expect(corpo.leitura_antigos).toMatchObject({ lidas: 0 });
  });

  it("falha na leva dos antigos não derruba a varredura", async () => {
    lerEtapas.mockResolvedValueOnce(vazio).mockRejectedValueOnce(new Error("x"));
    const { POST } = await import("./route");
    const r = await POST(new Request("http://x/api/agente/varredura", { method: "POST", headers: { authorization: "Bearer segredo-de-teste" } }));
    expect(r.status).toBe(200);
    expect(((await r.json()) as { leitura_antigos: unknown }).leitura_antigos).toMatchObject({ motivo: "erro_interno" });
  });

  it("leva em que nada pôde ser lido não esconde a conversa legível atrás dela", async () => {
    lerEtapas
      .mockResolvedValueOnce(vazio)
      .mockResolvedValueOnce({ ...vazio, falhas: 10, proximo: "c-10" })
      .mockResolvedValueOnce({ ...vazio, lidas: 1, movidas: 1, proximo: "c-11" });
    const { POST } = await import("./route");
    const r = await POST(new Request("http://x/api/agente/varredura", { method: "POST", headers: { authorization: "Bearer segredo-de-teste" } }));
    expect(lerEtapas.mock.calls[2]![0]).toEqual({ backfill: true, aplicar: true, apos: "c-10" });
    expect(lerEtapas).toHaveBeenCalledTimes(3);
    expect(((await r.json()) as { leitura_antigos: unknown }).leitura_antigos).toMatchObject({ lidas: 1, movidas: 1, falhas: 10 });
  });

  it("leitura desligada: uma chamada só, sem seguir cursor", async () => {
    lerEtapas.mockResolvedValueOnce(vazio).mockResolvedValueOnce({ ...vazio, ativo: false, proximo: "c-1", motivo: "leitura_desligada" });
    const { POST } = await import("./route");
    await POST(new Request("http://x/api/agente/varredura", { method: "POST", headers: { authorization: "Bearer segredo-de-teste" } }));
    expect(lerEtapas).toHaveBeenCalledTimes(2);
  });

  it("sem o segredo, 401 e nada roda", async () => {
    const { POST } = await import("./route");
    const r = await POST(new Request("http://x/api/agente/varredura", { method: "POST" }));
    expect(r.status).toBe(401);
    expect(lerEtapas).not.toHaveBeenCalled();
  });
});
