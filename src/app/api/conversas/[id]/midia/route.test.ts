// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ sessao: vi.fn(), enviar: vi.fn() }));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: () => m.sessao() }));
vi.mock("@/modules/agente/conversa-detalhe/enviar-midia", () => ({
  enviarMidiaDaConversa: (...a: unknown[]) => m.enviar(...a),
}));

import { POST } from "./route";

const ID = "0b6f7f0e-1c1b-4f0a-9d53-1f7a3c1a2b3c";
function pedido(cabecalhos: Record<string, string> = {}, comArquivo = true) {
  const dados = new FormData();
  if (comArquivo) {
    dados.set("arquivo", new File(["x"], "arquivo", { type: "image/png" }));
  }
  dados.set("legenda", "Legenda fictícia");
  return POST(
    new Request(`https://app.exemplo.invalid/api/conversas/${ID}/midia`, {
      method: "POST",
      headers: { host: "app.exemplo.invalid", ...cabecalhos },
      body: dados,
    }),
    { params: Promise.resolve({ id: ID }) },
  );
}

beforeEach(() => {
  m.sessao.mockReset();
  m.enviar.mockReset();
  m.sessao.mockResolvedValue({
    usuarioId: "u1",
    ativo: true,
    papeis: ["comercial"],
    aal: "aal1",
  });
  m.enviar.mockResolvedValue({ status: 200, sucesso: "Enviado." });
});

describe("POST /api/conversas/[id]/midia (R11, D-41)", () => {
  it("sem sessão 401; papel que não abre conversas 403; outra origem 403; nada é enviado", async () => {
    m.sessao.mockResolvedValue(null);
    expect((await pedido()).status).toBe(401);
    m.sessao.mockResolvedValue({ usuarioId: "u2", ativo: true, papeis: ["enfermeira"], aal: "aal2" });
    expect((await pedido()).status).toBe(403);
    m.sessao.mockResolvedValue({ usuarioId: "u1", ativo: true, papeis: ["comercial"], aal: "aal1" });
    expect((await pedido({ origin: "https://outro.exemplo.invalid" })).status).toBe(403);
    expect((await pedido({ origin: "isto não é url" })).status).toBe(403);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("sem arquivo 400", async () => {
    expect((await pedido({}, false)).status).toBe(400);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("da própria origem, entrega a conversa, o arquivo e a legenda ao envio e devolve o resultado", async () => {
    const r = await pedido({ origin: "https://app.exemplo.invalid" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ sucesso: "Enviado." });
    const [conversaId, arquivo, legenda] = m.enviar.mock.calls[0]!;
    expect(conversaId).toBe(ID);
    expect((arquivo as File).type).toBe("image/png");
    expect(legenda).toBe("Legenda fictícia");
  });

  it("a recusa do envio (freio, tamanho) sai com o status e a frase", async () => {
    m.enviar.mockResolvedValue({ status: 422, erro: "O arquivo é grande." });
    const r = await pedido();
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ erro: "O arquivo é grande." });
  });

  it("erro inesperado vira 500 com frase de tela, sem detalhe técnico", async () => {
    m.enviar.mockRejectedValue(new Error("detalhe interno"));
    const r = await pedido();
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("detalhe interno");
  });
});
