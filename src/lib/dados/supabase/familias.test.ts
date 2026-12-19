// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { criarFamiliasSupabase } from "./familias";
import type { ContextoSupabase } from "./comum";

/** Consulta encadeável falsa: todo método devolve ela mesma; await resolve `resultado`. */
function consulta(resultado: Promise<unknown>) {
  const alvo: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown, erro: (e: unknown) => unknown) =>
      resultado.then(ok, erro),
  };
  const proxy: unknown = new Proxy(alvo, {
    get: (t, chave: string) => (chave in t ? t[chave] : () => proxy),
  });
  return proxy;
}

describe("lentidão (respostas Camila 18/12)", () => {
  it("pipeline busca transferências e origens em paralelo, não em fila", async () => {
    let soltarHandoff: (v: unknown) => void = () => {};
    const handoff = new Promise((r) => (soltarHandoff = r));
    const rpc = vi.fn(() => consulta(Promise.resolve({ data: [], error: null })));
    const cliente = {
      from: (tabela: string) =>
        tabela === "handoff"
          ? consulta(handoff)
          : consulta(
              Promise.resolve({
                data: [{ id: "o1", familia_id: "f1", familia: {} }],
                error: null,
              }),
            ),
      schema: () => ({ rpc }),
    };
    const repo = criarFamiliasSupabase({ cliente } as unknown as ContextoSupabase);
    const lista = repo.listarPipeline({ pipeline: 1 } as never).catch(() => null);
    await new Promise((r) => setTimeout(r, 0));
    // handoff ainda pendente: com Promise.all a origem já foi pedida
    expect(rpc).toHaveBeenCalledWith("lead_origem", { familias: ["f1"] });
    soltarHandoff({ data: [], error: null });
    await lista;
  });

  it("funções da Vercel rodam em São Paulo (gru1), perto do Supabase", () => {
    const config = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8"));
    expect(config.regions).toEqual(["gru1"]);
  });

  it.each(["pipeline/(lista)", "inicio", "painel", "agente", "conversas", "tarefas"])(
    "rota %s tem loading.tsx",
    (rota) => {
      expect(existsSync(join(process.cwd(), "src/app/(app)", rota, "loading.tsx"))).toBe(true);
    },
  );
});
