// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: async () => null }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({}),
}));
const rpcPendente = vi.fn(async () => ({}));
vi.mock("@/lib/dados/supabase/comum", () => ({
  rpcPendente: (...args: unknown[]) => rpcPendente(...(args as [])),
}));

import { marcarNotificacoesLidas } from "./central";

const UUID = "0b9a6f0e-6c0e-4f3a-9a53-0d7a1f5f7c11";

describe("marcarNotificacoesLidas no banco", () => {
  beforeEach(() => rpcPendente.mockClear());

  it("descarta id que não é uuid e manda só os válidos", async () => {
    await marcarNotificacoesLidas(["demo-aviso-1", UUID]);
    expect(rpcPendente).toHaveBeenCalledWith({}, "marcar_notificacoes_lidas", {
      p_ids: [UUID],
    });
  });

  it("lista pedida sem nenhum uuid não marca nada (nunca vira todas)", async () => {
    await marcarNotificacoesLidas(["x"]);
    await marcarNotificacoesLidas([]);
    expect(rpcPendente).not.toHaveBeenCalled();
  });

  it("sem lista marca todas", async () => {
    await marcarNotificacoesLidas();
    expect(rpcPendente).toHaveBeenCalledWith({}, "marcar_notificacoes_lidas", {
      p_ids: null,
    });
  });
});
