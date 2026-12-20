// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sessao: vi.fn(),
  rpc: vi.fn(),
  salvar: vi.fn(),
  remover: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    schema: () => ({ rpc: async (...a: unknown[]) => m.rpc(...a) }),
  }),
}));
vi.mock("@/lib/armazenamento", async (original) => ({
  ...(await original<typeof import("@/lib/armazenamento")>()),
  obterArmazenamento: () => ({ salvar: m.salvar, remover: m.remover }),
}));

import { textoPdfSintetico } from "@/lib/armazenamento/__fixtures__/pdf-sintetico";
import { POST } from "./route";

const FAMILIA = "b1710000-0000-4000-8000-000000000001";
const PDF = textoPdfSintetico();
const DIRETORIA = {
  usuarioId: "u1",
  ativo: true,
  papeis: ["diretoria"],
  aal: "aal2",
};

function pedido(
  conteudo: BlobPart = PDF,
  cabecalhos: Record<string, string> = {},
) {
  const dados = new FormData();
  dados.set(
    "arquivo",
    new File([conteudo], "ficha.pdf", { type: "application/pdf" }),
  );
  return POST(
    new Request(`https://app.exemplo.invalid/api/familias/${FAMILIA}/anexos`, {
      method: "POST",
      headers: { host: "app.exemplo.invalid", ...cabecalhos },
      body: dados,
    }),
    { params: Promise.resolve({ id: FAMILIA }) },
  );
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.sessao.mockResolvedValue(DIRETORIA);
  m.salvar.mockResolvedValue(undefined);
  m.remover.mockResolvedValue(undefined);
  m.rpc.mockImplementation(async (nome: string, args: { anexo_id?: string }) =>
    nome === "listar_familia_anexos"
      ? { data: [], error: null }
      : { data: args.anexo_id, error: null },
  );
});

describe("POST /api/familias/[id]/anexos (0171)", () => {
  it("permissão: sem sessão 401; sem AAL2, outro papel ou outra origem 403; nada gravado", async () => {
    m.sessao.mockResolvedValue(null);
    expect((await pedido()).status).toBe(401);
    m.sessao.mockResolvedValue({ ...DIRETORIA, aal: "aal1" });
    expect((await pedido()).status).toBe(403);
    m.sessao.mockResolvedValue({ ...DIRETORIA, papeis: ["comercial"] });
    expect((await pedido()).status).toBe(403);
    m.sessao.mockResolvedValue(DIRETORIA);
    expect(
      (await pedido(PDF, { origin: "https://outro.exemplo.invalid" })).status,
    ).toBe(403);
    expect(m.salvar).not.toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("o banco recusa a diretoria (42501): 403 e nada gravado", async () => {
    m.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "acesso negado" },
    });
    expect((await pedido()).status).toBe(403);
    expect(m.salvar).not.toHaveBeenCalled();
  });

  it("PDF falso: 400 antes de falar com o banco ou o storage", async () => {
    const r = await pedido("<html>não é pdf</html>");
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toBe("Envie um arquivo PDF.");
    expect(m.salvar).not.toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("arquivo grande demais: 400, nada gravado", async () => {
    const grande = new Uint8Array(4 * 1024 * 1024 + 1);
    grande.set(new TextEncoder().encode(PDF));
    const r = await pedido(grande);
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toMatch(/grande demais/);
    expect(m.salvar).not.toHaveBeenCalled();
  });

  it("concluído: grava em familias/<família>/<anexo>.pdf sem sobrescrever e registra com bytes e sha256", async () => {
    const r = await pedido();
    expect(r.status).toBe(200);
    expect((await r.json()).sucesso).toMatch(/anexado/);
    const [caminho, , tipo, substituir] = m.salvar.mock.calls[0]!;
    expect(caminho).toMatch(
      new RegExp(`^familias/${FAMILIA}/[0-9a-f-]{36}\\.pdf$`),
    );
    expect([tipo, substituir]).toEqual(["application/pdf", false]);
    const registro = m.rpc.mock.calls.find(
      (c) => c[0] === "registrar_familia_anexo",
    )!;
    expect(registro[1]).toEqual({
      familia_id: FAMILIA,
      anexo_id: caminho.split("/")[2].replace(".pdf", ""),
      bytes: PDF.length,
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("falha parcial: gravou e o banco recusou (duplicata): apaga só o objeto novo e explica", async () => {
    m.rpc.mockImplementation(async (nome: string) =>
      nome === "listar_familia_anexos"
        ? { data: [], error: null }
        : {
            data: null,
            error: {
              code: "22023",
              message: "registrar_familia_anexo: anexo_duplicado",
            },
          },
    );
    const r = await pedido();
    expect(r.status).toBe(409);
    expect((await r.json()).erro).toMatch(/já está anexado/);
    expect(m.remover).toHaveBeenCalledWith(m.salvar.mock.calls[0]![0]);
  });

  it("storage falhou: 500 e o banco não registra", async () => {
    m.salvar.mockRejectedValue(
      new Error("armazenamento: não gravou o arquivo"),
    );
    expect((await pedido()).status).toBe(500);
    expect(
      m.rpc.mock.calls.some((c) => c[0] === "registrar_familia_anexo"),
    ).toBe(false);
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("o banco registrou e a resposta se perdeu: confere a lista, mantém o PDF e dá sucesso", async () => {
    let gravado: { id: string; sha256: string } | null = null;
    m.rpc.mockImplementation(
      async (nome: string, args: { anexo_id?: string; sha256?: string }) => {
        if (nome === "listar_familia_anexos") {
          return {
            data: gravado
              ? [
                  {
                    ...gravado,
                    categoria: "ficha_entrevista",
                    bytes: 1,
                    criado_em: "",
                  },
                ]
              : [],
            error: null,
          };
        }
        gravado = { id: args.anexo_id!, sha256: args.sha256! };
        return { data: null, error: { code: "", message: "fetch failed" } };
      },
    );
    expect((await pedido()).status).toBe(200);
    expect(m.remover).not.toHaveBeenCalled();
  });
});
