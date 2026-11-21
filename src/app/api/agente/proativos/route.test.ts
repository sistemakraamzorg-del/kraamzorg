// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const executarProativos = vi.fn(async (_deps: unknown, tarefa: string) => ({ tarefa, falhas: [] as string[] }));
vi.mock("@/modules/isadora/proativos/deps", () => ({ depsReais: vi.fn(async () => ({ deps: true })) }));
vi.mock("@/modules/isadora/proativos", () => ({
  TAREFAS_PROATIVAS: ["followup", "agenda", "transcricao"],
  executarProativos: (...args: [unknown, string]) => executarProativos(...args),
}));

// `after` do Next só existe dentro de uma requisição de verdade: aqui os callbacks ficam guardados e o teste os roda.
const depois: (() => Promise<void> | void)[] = [];
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => Promise<void> | void) => depois.push(fn),
}));
async function rodarDepois() {
  for (const fn of depois.splice(0)) await fn();
}

import { POST } from "./route";

function pedido(corpo: unknown, autorizacao?: string): Request {
  return new Request("http://localhost/api/agente/proativos", {
    method: "POST",
    headers: { "content-type": "application/json", ...(autorizacao ? { authorization: autorizacao } : {}) },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}

describe("POST /api/agente/proativos", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "segredo-de-teste";
    executarProativos.mockClear();
    depois.length = 0;
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("sem cabeçalho, com segredo errado ou sem CRON_SECRET no servidor: 401 e nada roda", async () => {
    expect((await POST(pedido({ tarefa: "followup" }) as never)).status).toBe(401);
    expect((await POST(pedido({ tarefa: "followup" }, "Bearer outro") as never)).status).toBe(401);
    expect((await POST(pedido({ tarefa: "followup" }, "segredo-de-teste") as never)).status).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await POST(pedido({ tarefa: "followup" }, "Bearer segredo-de-teste") as never)).status).toBe(401);
    await rodarDepois();
    expect(executarProativos).not.toHaveBeenCalled();
  });

  it("corpo inválido ou tarefa desconhecida: 400", async () => {
    expect((await POST(pedido("não é json", "Bearer segredo-de-teste") as never)).status).toBe(400);
    expect((await POST(pedido({ tarefa: "apagar_tudo" }, "Bearer segredo-de-teste") as never)).status).toBe(400);
    await rodarDepois();
    expect(executarProativos).not.toHaveBeenCalled();
  });

  it.each(["followup", "agenda", "transcricao"])("segredo certo aceita a tarefa %s e responde antes de rodar", async (tarefa) => {
    const r = await POST(pedido({ tarefa }, "Bearer segredo-de-teste") as never);
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ aceito: true, tarefa });
    // o pg_net não espera: a rodada só começa depois da resposta
    expect(executarProativos).not.toHaveBeenCalled();
    await rodarDepois();
    expect(executarProativos).toHaveBeenCalledWith({ deps: true }, tarefa);
  });

  it("erro dentro da rodada não derruba nada e não vaza detalhe no log", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    executarProativos.mockRejectedValueOnce(new Error("senha do banco: x"));
    const r = await POST(pedido({ tarefa: "followup" }, "Bearer segredo-de-teste") as never);
    expect(r.status).toBe(202);
    await rodarDepois();
    expect(erro).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(erro.mock.calls)).not.toContain("senha");
    erro.mockRestore();
  });
});
