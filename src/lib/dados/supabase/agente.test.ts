// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado neste teste");
  },
  headers: async () => new Headers(),
}));

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { USUARIOS } from "../demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "../demonstracao/loja";
import { criarRepositorios } from "../fabrica";
import { criarAgenteSupabase } from "./agente";
import type { ContextoSupabase } from "./comum";

/**
 * Respostas Camila 18/12, item 1: a conversa que o Leonardo começou (só
 * mensagem enviada) entra na ordem da última mensagem, antes do limite.
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};
afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("lista de conversas ordenada pela última mensagem", () => {
  it("Supabase: ordena por ultima_mensagem_em antes do limit", async () => {
    const chamadas: string[] = [];
    const consulta: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown) => ok({ data: [], error: null }),
    };
    const proxy: unknown = new Proxy(consulta, {
      get: (t, chave: string) =>
        chave in t
          ? t[chave]
          : (...args: unknown[]) => {
              chamadas.push(`${chave}:${String(args[0])}`);
              return proxy;
            },
    });
    const cliente = { from: () => proxy };
    await criarAgenteSupabase({
      cliente,
      usuarioId: "u",
    } as unknown as ContextoSupabase).listarConversas({ limite: 200 });
    const ordem = chamadas.findIndex((c) => c.startsWith("order:"));
    expect(chamadas[ordem]).toBe("order:ultima_mensagem_em");
    expect(ordem).toBeLessThan(chamadas.findIndex((c) => c.startsWith("limit:")));
  });

  it("demonstração: conversa só com mensagem enviada agora vem primeiro", async () => {
    process.env.KZ_DADOS = "demonstracao";
    process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
    reiniciarLoja();
    obterLoja().conversas.push({
      id: "c1812-leo",
      familiaId: null,
      nomeContato: null,
      telefoneE164: "+5511900001601",
      classificacao: "nao_classificado",
      agentePausadoAte: null,
      agenteEncerradoEm: null,
      agenteEncerradoMotivo: null,
      ultimaEntradaEm: null,
      ultimaSaidaEm: new Date(Date.now() + 60_000).toISOString(),
    });
    const usuario = USUARIOS.find((u) => u.nome === "Perfil Teste Comercial")!;
    const sessao: SessaoUsuario = {
      usuarioId: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      papeis: [...usuario.papeis],
      ativo: true,
      aal: "aal1",
      aalPossivel: "aal2",
    };
    const repos = await criarRepositorios("demonstracao", sessao);
    const lista = await repos.agente.listarConversas({ limite: 1 });
    expect(lista.map((c) => c.id)).toEqual(["c1812-leo"]);
  });
});
