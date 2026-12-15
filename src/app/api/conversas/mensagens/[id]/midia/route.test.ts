// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sessao: vi.fn(),
  rpc: vi.fn(),
  baixar: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
// Sem `from`: a rota não lê `mensagem` direto. O id do provedor só chega por
// `api.abrir_midia_mensagem` (0121), que confere papel, MFA, limite e grava o log.
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    schema: () => ({ rpc: async (...a: unknown[]) => m.rpc(...a) }),
  }),
}));
vi.mock("@/modules/isadora/uazapi", () => ({
  envioWhatsApp: () => ({ baixarMidia: m.baixar }),
}));

import { GET } from "./route";

const ID = "0b6f7f0e-1c1b-4f0a-9d53-1f7a3c1a2b3c";
const abrir = (id = ID) =>
  GET(new Request(`https://app.exemplo.invalid/api/conversas/mensagens/${id}/midia`), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.sessao.mockResolvedValue({
    usuarioId: "u1",
    ativo: true,
    papeis: ["comercial"],
    aal: "aal1",
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.rpc.mockResolvedValue({
    data: { ok: true, tipo: "audio", wa_message_id: "wa-9" },
    error: null,
  });
  m.baixar.mockResolvedValue({
    base64: Buffer.from("som").toString("base64"),
    mimetype: "audio/mpeg",
  });
});

describe("GET /api/conversas/mensagens/[id]/midia (R11, D-41)", () => {
  it("sem sessão 401; papel que não abre conversas 403; nada é baixado", async () => {
    m.sessao.mockResolvedValue(null);
    expect((await abrir()).status).toBe(401);
    m.sessao.mockResolvedValue({ usuarioId: "u2", ativo: true, papeis: ["enfermeira"], aal: "aal2" });
    expect((await abrir()).status).toBe(403);
    expect(m.baixar).not.toHaveBeenCalled();
  });

  it("id que não é uuid 400; mensagem sem arquivo para abrir 404", async () => {
    expect((await abrir("../../etc")).status).toBe(400);
    expect(m.rpc).not.toHaveBeenCalled();
    m.rpc.mockResolvedValue({ data: { ok: false, motivo: "indisponivel" }, error: null });
    expect((await abrir()).status).toBe(404);
    expect(m.baixar).not.toHaveBeenCalled();
  });

  it("[R13] sem a verificação em duas etapas: 403 que diz o que fazer e onde, sem baixar", async () => {
    m.rpc.mockResolvedValue({ data: { ok: false, motivo: "exige_mfa" }, error: null });
    const r = await abrir();
    expect(r.status).toBe(403);
    const corpo = await r.json();
    expect(corpo.erro).toMatch(/fotos, áudios e documentos da família/);
    expect(corpo.erro).toMatch(/verificação em duas etapas/);
    expect(corpo.erro).not.toMatch(/[—–]/);
    expect(corpo.mfa).toBe("/mfa/cadastro");
    // Quem já tem o fator cadastrado e está em AAL1 é barrado antes, pela regra
    // de /conversas, com a frase do código (e não a de papel, sem o que fazer).
    m.sessao.mockResolvedValue({
      usuarioId: "u1", ativo: true, papeis: ["comercial"], aal: "aal1", aalPossivel: "aal2",
    });
    m.rpc.mockClear();
    const desafio = await abrir();
    expect(desafio.status).toBe(403);
    const corpoDesafio = await desafio.json();
    expect(corpoDesafio.erro).toBe(
      "Entre de novo com o código do aplicativo autenticador e abra o arquivo outra vez.",
    );
    expect(corpoDesafio.mfa).toBeUndefined();
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.baixar).not.toHaveBeenCalled();
  });

  it("[R13] acima do limite por minuto: 429 pedindo para esperar, sem baixar", async () => {
    m.rpc.mockResolvedValue({ data: { ok: false, motivo: "limite" }, error: null });
    const r = await abrir();
    expect(r.status).toBe(429);
    expect((await r.json()).erro).toMatch(/Espere um pouco/);
    expect(m.baixar).not.toHaveBeenCalled();
  });

  it("[R13] o banco recusa o papel: 403; falha ao conferir (função ausente, log, limite): recusa sem baixar", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "acesso negado" } });
    expect((await abrir()).status).toBe(403);
    for (const resposta of [
      { data: null, error: { code: "PGRST202", message: "função não existe" } },
      { data: null, error: { code: "55000", message: "teto ausente" } },
      { data: null, error: { code: "", message: "rede" } },
      { data: null, error: null },
      { data: { ok: true, tipo: "audio" }, error: null },
      { data: { ok: false, motivo: "outro" }, error: null },
    ]) {
      m.rpc.mockResolvedValue(resposta);
      const r = await abrir();
      expect(r.status).toBe(503);
      expect((await r.json()).erro).toMatch(/Tente de novo/);
    }
    m.rpc.mockRejectedValue(new Error("rede caiu"));
    expect((await abrir()).status).toBe(503);
    expect(m.baixar).not.toHaveBeenCalled();
  });

  it("áudio: pede MP3 pelo id do provedor e devolve os bytes sem cache", async () => {
    const r = await abrir();
    expect(m.rpc).toHaveBeenCalledWith("abrir_midia_mensagem", { mensagem_id: ID });
    expect(m.baixar).toHaveBeenCalledWith("wa-9", { mp3: true });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("audio/mpeg");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-disposition")).toBe('inline; filename="kraamzorg-arquivo.mp3"');
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe("som");
  });

  it("HTML ou SVG mandado pela família nunca abre no navegador: sai como arquivo genérico", async () => {
    m.rpc.mockResolvedValue({
      data: { ok: true, tipo: "documento", wa_message_id: "wa-9" },
      error: null,
    });
    for (const mimetype of ["text/html", "image/svg+xml"]) {
      m.baixar.mockResolvedValue({ base64: "PGI+", mimetype });
      const r = await abrir();
      expect(r.headers.get("content-type")).toBe("application/octet-stream");
      expect(r.headers.get("content-disposition")).toMatch(/^attachment/);
    }
    expect(m.baixar).toHaveBeenLastCalledWith("wa-9", { mp3: false });
  });

  it("o WhatsApp não devolveu o arquivo: 502 com o que fazer", async () => {
    m.baixar.mockResolvedValue(null);
    const r = await abrir();
    expect(r.status).toBe(502);
    expect((await r.json()).erro).toMatch(/abra no WhatsApp/);
  });

  it("arquivo maior que o teto: 413 sem decodificar", async () => {
    m.baixar.mockResolvedValue({ base64: "A".repeat(6_000_000), mimetype: "audio/mpeg" });
    const decodificar = vi.spyOn(Buffer, "from");
    const r = await abrir();
    expect(r.status).toBe(413);
    expect(decodificar).not.toHaveBeenCalledWith(expect.any(String), "base64");
    decodificar.mockRestore();
  });
});
