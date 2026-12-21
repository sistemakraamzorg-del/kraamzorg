// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sessao: vi.fn(),
  contratos: vi.fn(),
  maes: vi.fn(),
  anexar: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    from: (tabela: string) => ({
      select: () =>
        tabela === "contrato"
          ? { in: async () => m.contratos() }
          : { eq: () => ({ in: async () => m.maes() }) },
    }),
  }),
}));
vi.mock("@/modules/crm/contrato/anexar-legado", () => ({ anexarPdfLegado: (...a: unknown[]) => m.anexar(...a) }));

import { pdfSintetico } from "@/lib/armazenamento/__fixtures__/pdf-sintetico";
import { LOTE_LEGADO_2012 } from "@/modules/crm/contrato/lote-legado-2012";
import { POST as aplicar } from "./aplicar/route";
import { POST as previa } from "./previa/route";

const DIRETORIA = { usuarioId: "u1", ativo: true, papeis: ["diretoria"], aal: "aal2" };
const DOC = "a".repeat(64);
const PDF = pdfSintetico("assinado sintetico");

const contratosOk = () =>
  LOTE_LEGADO_2012.map((x) => ({
    id: x.contratoId,
    familia_id: x.familiaId,
    status: "assinado",
    assinado_fora_do_sistema: true,
    autentique_doc_id: null,
    pdf_path: null,
    pdf_assinado_sha256: null,
    assinado_em: "2026-11-10T15:00:00Z",
  }));
const maesOk = () =>
  LOTE_LEGADO_2012.map((x) => ({ familia_id: x.familiaId, nome: `Mae Sintetica ${x.venda}`, email: null }));

const docBruto = (id: string, mae: string, signed = true) => ({
  id,
  name: "Contrato",
  created_at: "2026-11-09T12:00:00Z",
  files: { signed: signed ? "https://api.autentique.com.br/arquivo.pdf" : null },
  signatures: [
    { public_id: "1", name: mae, email: null, action: { name: "SIGN" }, signed: { created_at: "2026-11-10T16:00:00Z" }, rejected: null },
    { public_id: "2", name: "Representante", email: null, action: { name: "SIGN" }, signed: { created_at: "2026-11-10T17:00:00Z" }, rejected: null },
  ],
});

let indice: ReturnType<typeof docBruto>[] = [];
let chamadasGraphQL: string[] = [];
let totalInstavel = false;

function fetchFalso(url: string, init?: RequestInit): Promise<Response> {
  if (url.endsWith("/v2/graphql")) {
    const corpo = JSON.parse(String(init!.body));
    chamadasGraphQL.push(corpo.query);
    if (/documents\(/.test(corpo.query)) {
      const total = totalInstavel && chamadasGraphQL.length > 1 ? indice.length + 1 : indice.length;
      const ini = (corpo.variables.page - 1) * corpo.variables.limit;
      return Promise.resolve(Response.json({ data: { documents: { total, data: indice.slice(ini, ini + corpo.variables.limit) } } }));
    }
    const d = indice.find((x) => x.id === corpo.variables.id);
    return Promise.resolve(Response.json({ data: { document: d } }));
  }
  return Promise.resolve(new Response(PDF, { status: 200 }));
}

const pedir = (rota: typeof previa, corpo?: unknown) =>
  rota(
    new Request("https://app.exemplo.invalid/api/x", {
      method: "POST",
      headers: { host: "app.exemplo.invalid", "content-type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }),
  );

beforeEach(() => {
  process.env.AUTENTIQUE_BUSCA_LEGADOS = "ligada";
  process.env.AUTENTIQUE_API_TOKEN = "tk-sintetico";
  m.sessao.mockResolvedValue(DIRETORIA);
  m.contratos.mockResolvedValue({ data: contratosOk(), error: null });
  m.maes.mockResolvedValue({ data: maesOk(), error: null });
  m.anexar.mockResolvedValue(undefined);
  indice = [docBruto(DOC, "Mae Sintetica 51")];
  chamadasGraphQL = [];
  totalInstavel = false;
  vi.stubGlobal("fetch", vi.fn(fetchFalso));
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.AUTENTIQUE_BUSCA_LEGADOS;
});

describe("busca dos PDFs na Autentique: prévia", () => {
  it("desligada: 404 sem ler nada", async () => {
    delete process.env.AUTENTIQUE_BUSCA_LEGADOS;
    expect((await pedir(previa)).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sem diretoria AAL2: recusa antes da Autentique", async () => {
    m.sessao.mockResolvedValue({ ...DIRETORIA, aal: "aal1" });
    expect((await pedir(previa)).status).toBe(403);
    m.sessao.mockResolvedValue({ ...DIRETORIA, papeis: ["financeiro"] });
    expect((await pedir(previa)).status).toBe(403);
    m.sessao.mockResolvedValue(null);
    expect((await pedir(previa)).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("14 resultados, sem nome nem link, só leitura", async () => {
    const r = await pedir(previa);
    const corpo = await r.json();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(corpo.total).toBe(14);
    expect(corpo.resultados.find((x: { venda: number }) => x.venda === 51)).toMatchObject({ estado: "pronto", documento: DOC });
    expect(corpo.resultados.filter((x: { estado: string }) => x.estado === "nao_encontrado")).toHaveLength(13);
    expect(JSON.stringify(corpo)).not.toMatch(/Mae Sintetica|https:/);
    expect(chamadasGraphQL.every((q) => !/mutation/i.test(q))).toBe(true);
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("lote fora do esperado (contrato com documento da Autentique): recusa", async () => {
    m.contratos.mockResolvedValue({ data: contratosOk().map((k, i) => (i === 0 ? { ...k, autentique_doc_id: "x" } : k)), error: null });
    const r = await pedir(previa);
    expect(r.status).toBe(409);
    expect((await r.json()).codigo).toBe("lote_divergente");
  });

  it("lista que muda durante a leitura: recusa", async () => {
    indice = Array.from({ length: 61 }, (_, i) => docBruto(String(i).padStart(64, "0"), `Outra ${i}`));
    totalInstavel = true;
    const r = await pedir(previa);
    expect((await r.json()).codigo).toBe("indice_instavel");
  });

  it("id repetido entre páginas: recusa", async () => {
    indice = [...Array.from({ length: 60 }, (_, i) => docBruto(String(i).padStart(64, "0"), `Outra ${i}`)), docBruto("0".repeat(64), "Outra 0")];
    const r = await pedir(previa);
    expect((await r.json()).codigo).toBe("indice_instavel");
  });
});

describe("busca dos PDFs na Autentique: aplicar um par", () => {
  it("sem conferido=sim: 400", async () => {
    expect((await pedir(aplicar, { venda: 51, documentoId: DOC })).status).toBe(400);
  });

  it("par pronto: refaz a prévia, baixa, confere e liga pelo caminho manual", async () => {
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, conferido: "sim" });
    expect(r.status).toBe(200);
    expect(m.anexar).toHaveBeenCalledTimes(1);
    const [entrada] = m.anexar.mock.calls[0]! as [{ contratoId: string; familiaId: string; sha256: string }];
    const item = LOTE_LEGADO_2012.find((x) => x.venda === 51)!;
    expect(entrada).toMatchObject({ contratoId: item.contratoId, familiaId: item.familiaId });
    expect(entrada.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("par que não é pronto (outro documento ou outra venda): nada grava", async () => {
    for (const corpo of [
      { venda: 51, documentoId: "b".repeat(64), conferido: "sim" },
      { venda: 52, documentoId: DOC, conferido: "sim" },
      { venda: 999, documentoId: DOC, conferido: "sim" },
    ]) {
      expect((await pedir(aplicar, corpo)).status).toBe(409);
    }
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("documento sem PDF assinado na releitura: nada grava", async () => {
    indice = [docBruto(DOC, "Mae Sintetica 51", false)];
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, conferido: "sim" });
    expect((await r.json()).codigo).toBe("documento_incompleto");
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("PDF baixado que não abre: nada grava", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) =>
      url.endsWith("/v2/graphql") ? fetchFalso(url, init) : Promise.resolve(new Response("%PDF-1.7 truncado", { status: 200 })),
    ));
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, conferido: "sim" });
    expect((await r.json()).codigo).toBe("pdf_invalido");
    expect(m.anexar).not.toHaveBeenCalled();
  });
});
