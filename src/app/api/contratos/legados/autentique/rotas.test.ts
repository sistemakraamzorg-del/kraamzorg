// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sessao: vi.fn(),
  contratos: vi.fn(),
  maes: vi.fn(),
  anexar: vi.fn(),
  rpc: vi.fn(),
  remover: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    schema: () => ({ rpc: (nome: string, args: unknown) => m.rpc(nome, args) }),
    from: (tabela: string) => ({
      select: () =>
        tabela === "contrato"
          ? { in: async () => m.contratos() }
          : { eq: () => ({ in: async () => m.maes() }) },
    }),
  }),
}));
vi.mock("@/lib/armazenamento", async (original) => ({
  ...(await original<typeof import("@/lib/armazenamento")>()),
  obterArmazenamento: () => ({ remover: m.remover }),
}));
vi.mock("@/modules/crm/contrato/anexar-legado", () => ({ anexarPdfLegado: (...a: unknown[]) => m.anexar(...a) }));

import { pdfSintetico } from "@/lib/armazenamento/__fixtures__/pdf-sintetico";
import { LOTE_LEGADO_2012 } from "@/modules/crm/contrato/lote-legado-2012";
import { POST as aplicar } from "./aplicar/route";
import { POST as desfazer } from "./desfazer/route";
import { POST as revisar } from "./revisar/route";
import { POST as previa } from "./previa/route";

const DIRETORIA = { usuarioId: "u1", ativo: true, papeis: ["diretoria"], aal: "aal2" };
const DOC = "a".repeat(64);
const PDF = pdfSintetico("assinado sintetico");
const RESERVA = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const SIM = { titular: "sim", contrato: "sim", representante: "sim" };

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
let contaConectada: string | null = null;

function fetchFalso(url: string, init?: RequestInit): Promise<Response> {
  if (url.endsWith("/v2/graphql")) {
    const corpo = JSON.parse(String(init!.body));
    chamadasGraphQL.push(corpo.query);
    if (/\bme\s*\{/.test(corpo.query)) return Promise.resolve(Response.json({ data: { me: contaConectada ? { email: contaConectada } : null } }));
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
  m.rpc.mockImplementation(async (nome: string) =>
    nome === "reservar_pdf_legado_autentique"
      ? { data: { reserva_id: RESERVA, expira_em: "2026-12-21T12:15:00Z" }, error: null }
      : nome === "desfazer_pdf_legado_autentique"
        ? { data: "contratos/x-assinado.pdf", error: null }
        : { data: "ok", error: null },
  );
  m.remover.mockResolvedValue(undefined);
  indice = [docBruto(DOC, "Mae Sintetica 51")];
  chamadasGraphQL = [];
  totalInstavel = false;
  contaConectada = null;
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
    expect(corpo.resultados.find((x: { venda: number }) => x.venda === 51)).toMatchObject({ estado: "candidato", documento: DOC });
    expect(corpo.resultados.filter((x: { estado: string }) => x.estado === "nao_encontrado")).toHaveLength(13);
    expect(JSON.stringify(corpo)).not.toMatch(/Mae Sintetica|https:/);
    expect(chamadasGraphQL.every((q) => !/mutation/i.test(q))).toBe(true);
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("prévia devolve o diagnóstico só com números, lendo também signatures.user.name", async () => {
    const soUsuario = { ...docBruto("3".repeat(64), "x"), signatures: [{ public_id: "7", name: null, email: null, user: { name: "Mae Sintetica 52" }, action: { name: "SIGN" }, signed: { created_at: "2026-11-10T16:00:00Z" }, rejected: null }] };
    indice = [docBruto(DOC, "Mae Sintetica 51"), soUsuario as never];
    const r = await pedir(previa);
    const corpo = await r.json();
    expect(chamadasGraphQL.some((q) => /user\s*\{\s*name/.test(q))).toBe(true);
    expect(corpo.diagnostico).toMatchObject({ documentos: 2, signSoNomeUsuario: 1, coincidemNome: 1, coincidemNomeUsuario: 1, vendasPorNomeUsuario: 1 });
    expect(Object.values(corpo.diagnostico).every((v) => typeof v === "number")).toBe(true);
    // só a mãe assina (sem outra parte): conferência, não candidato
    expect(corpo.resultados.find((x: { venda: number }) => x.venda === 52)).toMatchObject({ estado: "conferir" });
    expect(JSON.stringify(corpo)).not.toMatch(/Mae Sintetica/);
  });

  it("prévia devolve as pendências dos incompletos só com números e consulta a conta conectada só por leitura", async () => {
    const d = docBruto(DOC, "Mae Sintetica 51");
    indice = [{ ...d, signatures: [d.signatures[0]!, { ...d.signatures[1]!, signed: null } as never] }];
    const r = await pedir(previa);
    const corpo = await r.json();
    expect(corpo.resultados.find((x: { venda: number }) => x.venda === 51)).toMatchObject({ estado: "incompleto" });
    expect(corpo.pendencias.vendas).toEqual([
      { venda: 51, assinaturas: 2, assinadas: 1, pendentesParte: 1, pendentesTestemunha: 0, pendentesAcaoIndefinida: 0, pendentesContaConectada: null, pendentesSemNome: 0, recusadas: 0 },
    ]);
    expect(corpo.pendencias.contaConectadaConhecida).toBe(0);
    expect(chamadasGraphQL.some((q) => /\bme\s*\{/.test(q))).toBe(true);
    expect(chamadasGraphQL.every((q) => !/mutation/i.test(q))).toBe(true);
    expect(JSON.stringify(corpo)).not.toMatch(/Mae Sintetica|@/);
  });

  it("consulta da conta conectada indisponível: prévia segue e a conta fica indeterminada", async () => {
    const d = docBruto(DOC, "Mae Sintetica 51");
    indice = [{ ...d, signatures: [d.signatures[0]!, { ...d.signatures[1]!, signed: null } as never] }];
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (/\bme\s*\{/.test(String(init?.body))) return Response.json({ errors: [{ message: "indisponivel" }] });
      return base(url, init);
    });
    const r = await pedir(previa);
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.pendencias.contaConectadaConhecida).toBe(0);
    expect(corpo.pendencias.vendas[0].pendentesContaConectada).toBeNull();
  });

  it("documento da conta com signatário sem nome, sem e-mail ou sem lista de assinaturas: prévia segue", async () => {
    const semNome = { ...docBruto("1".repeat(64), "x"), name: null, signatures: [{ public_id: "9", name: null, email: null, action: null, signed: null, rejected: null }] };
    const semLista = { ...docBruto("2".repeat(64), "x"), signatures: null };
    indice = [docBruto(DOC, "Mae Sintetica 51"), semNome as never, semLista as never];
    const r = await pedir(previa);
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.resultados.find((x: { venda: number }) => x.venda === 51)).toMatchObject({ estado: "candidato", documento: DOC });
  });

  it("erro inesperado: log só com categoria fixa e etapa, nada da exceção (marcadores fictícios)", async () => {
    const espiao = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const erro = new TypeError("mae.ficticia@exemplo.invalid token=MARCADOR_FICTICIO");
    erro.name = "Nome_MARCADOR_FICTICIO@exemplo.invalid";
    erro.stack = "TypeError: x\n    at f (/src/arquivo?token=MARCADOR_FICTICIO:1:1)";
    m.maes.mockRejectedValue(erro);
    const r = await pedir(previa);
    expect(r.status).toBe(500);
    const registrado = espiao.mock.calls.map((c) => c.map(String).join(" "));
    expect(registrado).toEqual(["[busca-autentique] falha_inesperada etapa=lote categoria=tipo"]);
    expect(registrado.join(" ")).not.toMatch(/MARCADOR|@|exemplo|src\//);
    espiao.mockRestore();
  });

  it("erro inesperado na lista da Autentique: etapa indice", async () => {
    const espiao = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { documents: { total: 1, data: [null] } } })));
    const r = await pedir(previa);
    expect(r.status).toBe(500);
    expect(espiao.mock.calls.map((c) => c.map(String).join(" "))).toEqual(["[busca-autentique] falha_inesperada etapa=indice categoria=tipo"]);
    espiao.mockRestore();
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

const outraTitularNoDetalhe = () =>
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const q = url.endsWith("/v2/graphql") ? String(JSON.parse(String(init!.body)).query) : "";
    if (/document\(/.test(q) && !/documents\(/.test(q)) {
      return Promise.resolve(Response.json({ data: { document: docBruto(DOC, "Outra Titular") } }));
    }
    return fetchFalso(url, init);
  }));

async function shaDoPdf(): Promise<string> {
  const r = await pedir(revisar, { venda: 51, documentoId: DOC });
  return r.headers.get("x-pdf-sha256")!;
}

describe("busca dos PDFs na Autentique: revisar um par", () => {
  it("desligada: 404", async () => {
    delete process.env.AUTENTIQUE_BUSCA_LEGADOS;
    expect((await pedir(revisar, { venda: 51, documentoId: DOC })).status).toBe(404);
  });

  it("assinatura sem nome e nome da mãe só em user.name: revisa, e o detalhe também lê user.name", async () => {
    const d = docBruto(DOC, "x");
    indice = [{ ...d, signatures: [{ ...d.signatures[0]!, name: null, user: { name: "Mae Sintetica 51" } } as never, d.signatures[1]!] }];
    const r = await pedir(revisar, { venda: 51, documentoId: DOC });
    expect(r.status).toBe(200);
    const detalhe = chamadasGraphQL.filter((q) => /document\(/.test(q));
    expect(detalhe.length).toBeGreaterThan(0);
    expect(detalhe.every((q) => /user\s*\{\s*name/.test(q))).toBe(true);
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("12ª rodada: só falta a assinatura sem ação da conta conectada: prévia candidato e revisar reserva", async () => {
    const d = docBruto(DOC, "Mae Sintetica 51");
    const criador = { public_id: "3", name: null, email: "conta@exemplo.invalid", user: { name: "Criador" }, action: null, signed: null, rejected: null };
    indice = [{ ...d, signatures: [...d.signatures, criador as never] }];
    contaConectada = "Conta@Exemplo.invalid";
    const p = await (await pedir(previa)).json();
    expect(p.resultados.find((x: { venda: number }) => x.venda === 51)).toMatchObject({ estado: "candidato", documento: DOC });
    const r = await pedir(revisar, { venda: 51, documentoId: DOC });
    expect(r.status).toBe(200);
    expect(r.headers.get("x-reserva-id")).toBe(RESERVA);
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("12ª rodada: sem a conta conectada, o mesmo documento não é revisado", async () => {
    const d = docBruto(DOC, "Mae Sintetica 51");
    const criador = { public_id: "3", name: null, email: "conta@exemplo.invalid", user: null, action: null, signed: null, rejected: null };
    indice = [{ ...d, signatures: [...d.signatures, criador as never] }];
    const r = await pedir(revisar, { venda: 51, documentoId: DOC });
    expect(r.status).toBe(409);
    expect(m.rpc).not.toHaveBeenCalledWith("reservar_pdf_legado_autentique", expect.anything());
  });

  it("candidato: reserva e devolve o PDF para conferência, sem ligar", async () => {
    const r = await pedir(revisar, { venda: 51, documentoId: DOC });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("x-reserva-id")).toBe(RESERVA);
    expect(r.headers.get("x-pdf-sha256")).toMatch(/^[0-9a-f]{64}$/);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PDF);
    const item = LOTE_LEGADO_2012.find((x) => x.venda === 51)!;
    expect(m.rpc).toHaveBeenCalledWith("reservar_pdf_legado_autentique", expect.objectContaining({
      p_contrato_id: item.contratoId, p_familia_id: item.familiaId, p_documento: DOC,
      p_detalhe_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    }));
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("outra titular no detalhe: não reserva", async () => {
    outraTitularNoDetalhe();
    const r = await pedir(revisar, { venda: 51, documentoId: DOC });
    expect((await r.json()).codigo).toBe("detalhe_divergente");
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("já reservado no banco: 409 com o código", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "reserva_pdf_legado: ja_reservado" } });
    const r = await pedir(revisar, { venda: 51, documentoId: DOC });
    expect(r.status).toBe(409);
    expect((await r.json()).codigo).toBe("ja_reservado");
  });
});

describe("busca dos PDFs na Autentique: aplicar um par", () => {
  it("sem as três conferências (só conferido=sim não basta): 400", async () => {
    const sha = "f".repeat(64);
    for (const corpo of [
      { venda: 51, documentoId: DOC, conferido: "sim" },
      { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: sha, conferencia: { titular: "sim", contrato: "sim" } },
      { venda: 51, documentoId: DOC, sha256: sha, conferencia: SIM },
    ]) {
      expect((await pedir(aplicar, corpo)).status).toBe(400);
    }
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("par conferido: confere a reserva no banco antes do upload e liga pela reserva", async () => {
    const sha = await shaDoPdf();
    m.rpc.mockClear();
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: sha, conferencia: SIM });
    expect(r.status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("ligar_pdf_legado_autentique", expect.objectContaining({ p_reserva_id: RESERVA, p_sha256: sha, p_so_conferir: true }));
    expect(m.rpc.mock.invocationCallOrder[0]!).toBeLessThan(m.anexar.mock.invocationCallOrder[0]!);
    const item = LOTE_LEGADO_2012.find((x) => x.venda === 51)!;
    expect(m.anexar).toHaveBeenCalledWith(expect.objectContaining({
      contratoId: item.contratoId, familiaId: item.familiaId, sha256: sha,
      reserva: expect.objectContaining({ id: RESERVA, documento: DOC }),
    }));
  });

  it("bytes diferentes dos revisados: nada grava", async () => {
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: "e".repeat(64), conferencia: SIM });
    expect((await r.json()).codigo).toBe("pdf_mudou");
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("revisão do Analisador: mesmo ID volta com outra titular no detalhe, nada grava", async () => {
    const sha = await shaDoPdf();
    outraTitularNoDetalhe();
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: sha, conferencia: SIM });
    expect((await r.json()).codigo).toBe("detalhe_divergente");
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("reserva vencida ou de outra sessão no banco: nada sobe", async () => {
    const sha = await shaDoPdf();
    m.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "reserva_pdf_legado: reserva_vencida" } });
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: sha, conferencia: SIM });
    expect(r.status).toBe(409);
    expect((await r.json()).codigo).toBe("reserva_vencida");
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("par que não é candidato (outro documento ou outra venda): nada grava", async () => {
    for (const corpo of [
      { venda: 51, documentoId: "b".repeat(64) },
      { venda: 52, documentoId: DOC },
      { venda: 999, documentoId: DOC },
    ]) {
      expect((await pedir(aplicar, { ...corpo, reservaId: RESERVA, sha256: "f".repeat(64), conferencia: SIM })).status).toBe(409);
    }
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("documento sem PDF assinado na releitura: nada grava", async () => {
    indice = [docBruto(DOC, "Mae Sintetica 51", false)];
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: "f".repeat(64), conferencia: SIM });
    expect((await r.json()).codigo).toBe("documento_incompleto");
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("PDF baixado que não abre: nada grava", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) =>
      url.endsWith("/v2/graphql") ? fetchFalso(url, init) : Promise.resolve(new Response("%PDF-1.7 truncado", { status: 200 })),
    ));
    const r = await pedir(aplicar, { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: "f".repeat(64), conferencia: SIM });
    expect((await r.json()).codigo).toBe("pdf_invalido");
    expect(m.anexar).not.toHaveBeenCalled();
  });

  it("nenhuma chamada de escrita à Autentique em todo o fluxo", async () => {
    const sha = await shaDoPdf();
    await pedir(aplicar, { venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: sha, conferencia: SIM });
    expect(chamadasGraphQL.length).toBeGreaterThan(0);
    expect(chamadasGraphQL.every((q) => !/mutation/i.test(q))).toBe(true);
  });
});

describe("busca dos PDFs na Autentique: desfazer", () => {
  it("corrida (Analisador): desliga no banco e preserva o objeto privado para reconciliação", async () => {
    const r = await pedir(desfazer, { reservaId: RESERVA });
    expect(r.status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("desfazer_pdf_legado_autentique", { p_reserva_id: RESERVA });
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("fora do manifesto: 409 e não apaga nada", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "reserva_pdf_legado: fora_do_manifesto" } });
    const r = await pedir(desfazer, { reservaId: RESERVA });
    expect((await r.json()).codigo).toBe("fora_do_manifesto");
    expect(m.remover).not.toHaveBeenCalled();
  });
});
