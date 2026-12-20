// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ sessao: vi.fn(), rpc: vi.fn(), ler: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    schema: () => ({ rpc: async (...a: unknown[]) => m.rpc(...a) }),
  }),
}));
vi.mock("@/lib/armazenamento", () => ({
  obterArmazenamento: () => ({ ler: m.ler }),
}));
vi.mock("@/lib/armazenamento/resposta", () => ({
  TEXTO_SEM_SESSAO: "Entre para abrir o arquivo.",
}));

import { GET } from "./route";

const FAMILIA = "b1710000-0000-4000-8000-000000000001";
const ANEXO = "b1710000-0000-4000-8000-000000000002";
const BYTES = new TextEncoder().encode("%PDF-1.7\n%%EOF\n");

const abrir = (familia = FAMILIA, anexo = ANEXO) =>
  GET(
    new Request(
      `https://app.exemplo.invalid/api/familias/${familia}/anexos/${anexo}`,
    ),
    {
      params: Promise.resolve({ id: familia, anexoId: anexo }),
    },
  );

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.sessao.mockResolvedValue({
    usuarioId: "u1",
    ativo: true,
    papeis: ["diretoria"],
    aal: "aal2",
  });
  m.rpc.mockResolvedValue({
    data: `familias/${FAMILIA}/${ANEXO}.pdf`,
    error: null,
  });
  m.ler.mockResolvedValue(BYTES);
});

describe("GET /api/familias/[id]/anexos/[anexoId] (0171)", () => {
  it("download: bytes pelo servidor, PDF, sem cache, nome pelo id", async () => {
    const r = await abrir();
    expect(r.status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("obter_familia_anexo", {
      familia_id: FAMILIA,
      anexo_id: ANEXO,
    });
    expect(m.ler).toHaveBeenCalledWith(`familias/${FAMILIA}/${ANEXO}.pdf`);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(r.headers.get("location")).toBeNull();
    expect(r.headers.get("content-disposition")).toBe(
      `inline; filename="anexo-${ANEXO}.pdf"`,
    );
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(BYTES);
  });

  it("permissão: sem sessão 401, sem AAL2 403, banco recusa o papel 403; o storage não é lido", async () => {
    m.sessao.mockResolvedValue(null);
    expect((await abrir()).status).toBe(401);
    m.sessao.mockResolvedValue({
      usuarioId: "u1",
      ativo: true,
      papeis: ["diretoria"],
      aal: "aal1",
    });
    expect((await abrir()).status).toBe(403);
    m.sessao.mockResolvedValue({
      usuarioId: "u1",
      ativo: true,
      papeis: ["comercial"],
      aal: "aal2",
    });
    m.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "acesso negado" },
    });
    expect((await abrir()).status).toBe(403);
    expect(m.ler).not.toHaveBeenCalled();
  });

  it("família trocada (anexo de outra família): 404 sem ler o storage", async () => {
    m.rpc.mockResolvedValue({
      data: null,
      error: {
        code: "22023",
        message: "obter_familia_anexo: anexo_inexistente",
      },
    });
    expect((await abrir()).status).toBe(404);
    expect(m.ler).not.toHaveBeenCalled();
  });

  it("id fora do formato: 404; objeto sumiu do storage: 404", async () => {
    expect((await abrir("nao-e-uuid")).status).toBe(404);
    m.ler.mockResolvedValue(null);
    expect((await abrir()).status).toBe(404);
  });
});
