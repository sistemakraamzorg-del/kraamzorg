// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const executarProativos = vi.fn(async (_deps: unknown, tarefa: string) => ({ tarefa, falhas: [] as string[] }));
vi.mock("@/modules/isadora/proativos/deps", () => ({ depsReais: vi.fn(async () => ({ deps: true })) }));
vi.mock("@/modules/isadora/proativos", () => ({
  TAREFAS_PROATIVAS: ["followup", "agenda", "transcricao"],
  executarProativos: (...args: [unknown, string]) => executarProativos(...args),
}));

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
    expect(executarProativos).not.toHaveBeenCalled();
  });

  it("corpo inválido ou tarefa desconhecida: 400", async () => {
    expect((await POST(pedido("não é json", "Bearer segredo-de-teste") as never)).status).toBe(400);
    expect((await POST(pedido({ tarefa: "apagar_tudo" }, "Bearer segredo-de-teste") as never)).status).toBe(400);
    expect(executarProativos).not.toHaveBeenCalled();
  });

  it.each(["followup", "agenda", "transcricao"])("segredo certo roda a tarefa %s", async (tarefa) => {
    const r = await POST(pedido({ tarefa }, "Bearer segredo-de-teste") as never);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ tarefa, falhas: [] });
    expect(executarProativos).toHaveBeenCalledWith({ deps: true }, tarefa);
  });

  it("erro interno responde 500 sem detalhe", async () => {
    executarProativos.mockRejectedValueOnce(new Error("senha do banco: x"));
    const r = await POST(pedido({ tarefa: "followup" }, "Bearer segredo-de-teste") as never);
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("senha");
  });
});
