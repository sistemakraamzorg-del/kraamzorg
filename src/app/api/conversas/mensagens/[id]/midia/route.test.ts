// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sessao: vi.fn(),
  mensagem: vi.fn(),
  baixar: vi.fn(),
}));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: m.mensagem() }) }),
      }),
    }),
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
  m.mensagem.mockReturnValue({ tipo: "audio", wa_message_id: "wa-9" });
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

  it("id que não é uuid 400; mensagem que a RLS não devolve, sem id do provedor ou de texto 404", async () => {
    expect((await abrir("../../etc")).status).toBe(400);
    for (const linha of [null, { tipo: "audio", wa_message_id: null }, { tipo: "texto", wa_message_id: "wa-1" }]) {
      m.mensagem.mockReturnValue(linha);
      expect((await abrir()).status).toBe(404);
    }
    expect(m.baixar).not.toHaveBeenCalled();
  });

  it("áudio: pede MP3 pelo id do provedor e devolve os bytes sem cache", async () => {
    const r = await abrir();
    expect(m.baixar).toHaveBeenCalledWith("wa-9", { mp3: true });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("audio/mpeg");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-disposition")).toBe('inline; filename="kraamzorg-arquivo.mp3"');
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe("som");
  });

  it("HTML ou SVG mandado pela família nunca abre no navegador: sai como arquivo genérico", async () => {
    m.mensagem.mockReturnValue({ tipo: "documento", wa_message_id: "wa-9" });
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
