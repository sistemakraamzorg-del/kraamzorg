// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Json } from "@/lib/db/types";
import type { ContextoSupabase } from "./comum";
import { criarVendaSupabase } from "./venda";

/**
 * R6d no caminho Supabase, sem banco: api.sessao_venda_gravacao (0091)
 * devolve a origem e se a transcrição chega sozinha; a origem só vai ao
 * banco quando é arquivo (colada é o padrão da função, e "Guardar" segue
 * funcionando num banco sem a 0091).
 */

function clienteFalso(resposta: Json) {
  const chamadas: { funcao: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (funcao: string, args: Record<string, unknown>) => {
        chamadas.push({ funcao, args });
        return { data: resposta, error: null };
      },
    }),
  };
  return { chamadas, venda: criarVendaSupabase({ cliente, usuarioId: "u" } as unknown as ContextoSupabase) };
}

const SESSAO = "33333333-3333-4333-8333-333333333333";

describe("gravação da sessão no Supabase", () => {
  it("lê a origem e o aviso; origem desconhecida vira nula", async () => {
    const { venda } = clienteFalso({
      consentimento_gravacao: true,
      transcricao: "Fala de teste.",
      transcricao_origem: "google",
      transcricao_google_ativa: true,
    });
    const g = await venda.obterGravacao(SESSAO);
    expect(g?.transcricaoOrigem).toBe("google");
    expect(g?.transcricaoChegaSozinha).toBe(true);

    const antigo = await clienteFalso({ consentimento_gravacao: true, transcricao_origem: "gemini" }).venda.obterGravacao(SESSAO);
    expect(antigo?.transcricaoOrigem).toBeNull();
    expect(antigo?.transcricaoChegaSozinha).toBe(false);
  });

  it("manda origem só quando é arquivo", async () => {
    const { venda, chamadas } = clienteFalso({ ok: true });
    await venda.registrarGravacao(SESSAO, true, "Texto.", "arquivo");
    await venda.registrarGravacao(SESSAO, true, "Texto.", "colada");
    await venda.registrarGravacao(SESSAO, true, "Texto.");
    expect(chamadas.map((c) => c.args.origem)).toEqual(["arquivo", undefined, undefined]);
    expect(chamadas.every((c) => c.funcao === "registrar_gravacao_sessao_venda")).toBe(true);
  });
});
