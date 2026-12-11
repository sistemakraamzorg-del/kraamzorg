import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
const processar = vi.fn(async () => ({ ok: true }));
vi.mock("./pipeline", () => ({ processarConversa: (...a: unknown[]) => processar(...(a as [])) }));

import { refrescarIsadora, type DepRefresh } from "./refresh";
import type { BancoAgente } from "./contratos";

function montar(reabrir: Record<string, unknown>, motor = "nativo") {
  const tarefas: (() => Promise<void>)[] = [];
  const banco = {
    chamar: vi.fn(async (f: string) => (f === "config_motor" ? { ok: true, motor } : reabrir)),
  } as unknown as BancoAgente;
  const dep: DepRefresh = {
    banco: () => banco,
    bancoConfigurado: () => true,
    montarDep: async () => ({}) as never,
    agendar: (t) => tarefas.push(t),
    log: vi.fn(),
  };
  return { dep, tarefas };
}

describe("refresh da Isadora ao devolver (v5 7.6)", () => {
  it("com fala pendente, roda o pipeline na última mensagem da família", async () => {
    processar.mockClear();
    const { dep, tarefas } = montar({ ok: true, mensagem_id: "M1" });
    expect(await refrescarIsadora("C1", dep)).toBe("vai_responder");
    await tarefas[0]!();
    expect(processar).toHaveBeenCalledWith({}, { conversaId: "C1", mensagemId: "M1", esperarAgrupamento: false });
  });

  it("equipe já respondeu: não roda nada e espera a próxima mensagem", async () => {
    const { dep, tarefas } = montar({ ok: true, mensagem_id: null, motivo: "sem_fala_pendente" });
    expect(await refrescarIsadora("C1", dep)).toBe("sem_fala_pendente");
    expect(tarefas).toHaveLength(0);
  });

  it("motor n8n ou banco fora: não tenta", async () => {
    const { dep } = montar({ ok: true, mensagem_id: "M1" }, "n8n");
    expect(await refrescarIsadora("C1", dep)).toBe("indisponivel");
    const semBanco = { ...montar({}).dep, bancoConfigurado: () => false };
    expect(await refrescarIsadora("C1", semBanco)).toBe("indisponivel");
  });
});
