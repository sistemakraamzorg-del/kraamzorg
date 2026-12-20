// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sessao: vi.fn(),
  rpc: vi.fn(),
  situacao: vi.fn(),
  salvar: vi.fn(),
  remover: vi.fn(),
  ler: vi.fn(),
  contrato: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    schema: () => ({ rpc: async (...a: unknown[]) => m.rpc(...a) }),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => m.contrato() }) }),
    }),
  }),
}));
vi.mock("@/lib/dados/fabrica", () => ({
  obterRepositorios: async () => ({ contratos: { obterSituacao: m.situacao } }),
}));
vi.mock("@/lib/armazenamento", async (original) => ({
  ...(await original<typeof import("@/lib/armazenamento")>()),
  obterArmazenamento: () => ({
    salvar: m.salvar,
    remover: m.remover,
    ler: m.ler,
  }),
}));

import { sha256Hex } from "@/lib/armazenamento/caminhos";
import { pdfSintetico } from "@/lib/armazenamento/__fixtures__/pdf-sintetico";
import { POST } from "./route";

const CONTRATO = "c1720000-0000-4000-8000-000000000001";
const FAMILIA = "f1720000-0000-4000-8000-000000000001";
const CAMINHO = `contratos/${CONTRATO}-assinado.pdf`;
const PDF = pdfSintetico("assinado sintetico");
const DIRETORIA = {
  usuarioId: "u1",
  ativo: true,
  papeis: ["diretoria"],
  aal: "aal2",
};

function pedido(campos: Record<string, string> = {}, conteudo: BlobPart = PDF) {
  const dados = new FormData();
  dados.set("familiaId", FAMILIA);
  dados.set("conferido", "sim");
  for (const [k, v] of Object.entries(campos)) dados.set(k, v);
  dados.set(
    "arquivo",
    new File([conteudo], "contrato.pdf", { type: "application/pdf" }),
  );
  return POST(
    new Request(
      `https://app.exemplo.invalid/api/contratos/${CONTRATO}/assinado`,
      {
        method: "POST",
        headers: { host: "app.exemplo.invalid" },
        body: dados,
      },
    ),
    { params: Promise.resolve({ id: CONTRATO }) },
  );
}

const recusa = (codigo: string) => ({
  data: null,
  error: { code: "22023", message: `anexar_pdf_contrato_legado: ${codigo}` },
});

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.sessao.mockResolvedValue(DIRETORIA);
  m.situacao.mockResolvedValue({
    contrato: { id: CONTRATO, status: "assinado", pdfGerado: false },
  });
  m.salvar.mockResolvedValue(undefined);
  m.remover.mockResolvedValue(undefined);
  m.ler.mockResolvedValue(null);
  m.contrato.mockResolvedValue({
    data: { pdf_path: null, pdf_assinado_sha256: null },
    error: null,
  });
  m.rpc.mockResolvedValue({ data: CONTRATO, error: null });
});

describe("POST /api/contratos/[id]/assinado (0172, caminho manual)", () => {
  it("concluído: confere o contrato da família, grava contratos/<id>-assinado.pdf sem sobrescrever e liga com o sha256", async () => {
    const r = await pedido();
    expect(r.status).toBe(200);
    expect(m.situacao).toHaveBeenCalledWith(FAMILIA);
    expect(m.salvar).toHaveBeenCalledWith(
      CAMINHO,
      PDF,
      "application/pdf",
      false,
    );
    expect(m.rpc).toHaveBeenCalledWith("anexar_pdf_contrato_legado", {
      p_contrato_id: CONTRATO,
      p_familia_id: FAMILIA,
      p_sha256: await sha256Hex(PDF),
    });
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("permissão: sem sessão 401, sem AAL2 403, comercial 403; banco recusa 403; nada gravado", async () => {
    m.sessao.mockResolvedValue(null);
    expect((await pedido()).status).toBe(401);
    m.sessao.mockResolvedValue({ ...DIRETORIA, aal: "aal1" });
    expect((await pedido()).status).toBe(403);
    m.sessao.mockResolvedValue({ ...DIRETORIA, papeis: ["comercial"] });
    expect((await pedido()).status).toBe(403);
    expect(m.salvar).not.toHaveBeenCalled();
    m.sessao.mockResolvedValue(DIRETORIA);
    m.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "acesso negado" },
    });
    expect((await pedido()).status).toBe(403);
    expect(m.remover).not.toHaveBeenCalled(); // caminho fixo: fica para reconciliar
  });

  it("sem conferir assinaturas e titular: 400 e nada gravado", async () => {
    const r = await pedido({ conferido: "" });
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toMatch(/assinaturas/);
    expect(m.salvar).not.toHaveBeenCalled();
  });

  it("PDF inválido (falso) e grande demais: 400 antes de qualquer gravação", async () => {
    expect((await pedido({}, "não é pdf")).status).toBe(400);
    const grande = new Uint8Array(4 * 1024 * 1024 + 1);
    grande.set(PDF);
    expect((await pedido({}, grande)).status).toBe(400);
    expect(m.salvar).not.toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("contrato de outra família ou não assinado: 409 antes de gravar", async () => {
    m.situacao.mockResolvedValue({
      contrato: {
        id: "c0000000-0000-4000-8000-000000000009",
        status: "assinado",
      },
    });
    expect((await pedido()).status).toBe(409);
    m.situacao.mockResolvedValue({
      contrato: { id: CONTRATO, status: "enviado" },
    });
    expect((await pedido()).status).toBe(409);
    expect(m.salvar).not.toHaveBeenCalled();
  });

  it("falha parcial: o banco recusa (contrato comum); caminho fixo, o objeto fica para reconciliar", async () => {
    m.rpc.mockResolvedValue(recusa("contrato_nao_legado"));
    const r = await pedido();
    expect(r.status).toBe(409);
    expect((await r.json()).erro).toMatch(/Autentique/);
    expect(m.remover).not.toHaveBeenCalled(); // caminho fixo: fica para reconciliar
  });

  it("repetição: o objeto já existe com o mesmo arquivo, liga (o banco devolve sucesso) sem apagar nem trocar", async () => {
    m.salvar.mockRejectedValue(
      new Error("armazenamento: não gravou o arquivo"),
    );
    m.ler.mockResolvedValue(PDF);
    expect((await pedido()).status).toBe(200);
    expect(m.rpc).toHaveBeenCalledTimes(1);
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("objeto já existe com outro arquivo: 409 para revisão, sem chamar o banco nem apagar", async () => {
    m.salvar.mockRejectedValue(
      new Error("armazenamento: não gravou o arquivo"),
    );
    m.ler.mockResolvedValue(pdfSintetico("outro"));
    const r = await pedido();
    expect(r.status).toBe(409);
    expect((await r.json()).erro).toMatch(/outro PDF/);
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("storage fora: 500, sem banco", async () => {
    m.salvar.mockRejectedValue(
      new Error("armazenamento: não gravou o arquivo"),
    );
    expect((await pedido()).status).toBe(500);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("o banco gravou e a resposta se perdeu: confere o contrato, mantém o PDF e dá sucesso", async () => {
    m.rpc.mockResolvedValue({
      data: null,
      error: { code: "", message: "fetch failed" },
    });
    m.contrato.mockResolvedValue({
      data: { pdf_path: CAMINHO, pdf_assinado_sha256: await sha256Hex(PDF) },
      error: null,
    });
    expect((await pedido()).status).toBe(200);
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("falhou e não deu para conferir o contrato: erro, mas o PDF fica", async () => {
    m.rpc.mockResolvedValue({
      data: null,
      error: { code: "", message: "fetch failed" },
    });
    m.contrato.mockResolvedValue({ data: null, error: { message: "rede" } });
    expect((await pedido()).status).toBe(500);
    expect(m.remover).not.toHaveBeenCalled();
  });
});
