// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.8" }),
}));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
}));

const verificarTurnstile = vi.fn();
vi.mock("@/lib/integracoes/turnstile/cliente", () => ({
  verificarTurnstile: (...args: unknown[]) => verificarTurnstile(...args),
}));

import type { Json } from "@/lib/db/types";
import {
  obterLojaRelacao,
  reiniciarLojaRelacao,
} from "@/lib/dados/demonstracao/relacao-loja";
import { acaoPedirLinkPortal } from "./acoes";

/**
 * Pedido do link do portal (P49) com o acesso externo fechado (Revisão 1,
 * 0055): fechado responde "fechado" e não manda link; aberto, a mesma resposta
 * de sempre (enviado, com o link de demonstração para quem tem acesso).
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLojaRelacao();
  verificarTurnstile.mockReset();
  verificarTurnstile.mockResolvedValue({ ok: true });
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

function acessoExternoPortal(ativo: boolean) {
  (
    obterLojaRelacao().parametros.portal_familia as Record<string, Json>
  ).externo_ativo = ativo;
}

const pedido = {
  email: "aurora.teste@exemplo.invalid",
  verificacao: "token",
};

describe("acaoPedirLinkPortal com o acesso externo fechado (Revisão 1)", () => {
  it("nasce fechado: responde fechado, sem link", async () => {
    expect(await acaoPedirLinkPortal(pedido)).toEqual({ situacao: "fechado" });
  });

  it("com o Turnstile não confirmado, a verificação vem antes e nada muda", async () => {
    verificarTurnstile.mockResolvedValue({ ok: false });
    expect(await acaoPedirLinkPortal({ ...pedido, verificacao: null })).toEqual(
      {
        situacao: "verificacao",
      },
    );
  });

  it("aberto, quem tem acesso recebe o link de demonstração", async () => {
    acessoExternoPortal(true);
    const r = await acaoPedirLinkPortal(pedido);
    expect(r.situacao).toBe("enviado");
    if (r.situacao !== "enviado") return;
    expect(r.linkDemonstracao).toMatch(/^\/familia\/confirmar\?demo=/);
  });
});
