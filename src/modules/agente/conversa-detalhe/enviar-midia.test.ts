// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroRepositorio } from "@/lib/dados/erros";
import type { PedidoEnvio } from "@/lib/messaging";

const m = vi.hoisted(() => ({
  porta: vi.fn(),
  enviar: vi.fn(),
  rpc: vi.fn(),
  registrarTexto: vi.fn(),
  criarFreio: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({}),
}));
vi.mock("@/lib/dados/supabase/comum", () => ({
  rpcPendente: (_c: unknown, funcao: string, args: unknown) => m.rpc(funcao, args),
}));
vi.mock("@/lib/messaging", () => ({
  criarMensageiro: (canal: string) => ({ canal, enviar: m.enviar }),
}));
vi.mock("@/modules/mensageria/tarefas/verificador-freio", () => ({
  criarVerificadorFreio: (opcoes?: unknown) => {
    m.criarFreio(opcoes);
    return async () => ({ pode: true, motivo: "" });
  },
}));
vi.mock("./porta-envio", () => ({
  ERRO_RESPOSTA_DESLIGADA: "desligada",
  conferirEnvioDaConversa: () => m.porta(),
}));
vi.mock("../atendimento", () => ({ registrarAutorDemonstracao: vi.fn() }));
vi.mock("@/lib/auth/sessao", () => ({ obterSessao: async () => null }));
vi.mock("@/lib/dados/demonstracao/loja", () => ({ obterLoja: vi.fn() }));

import { enviarMidiaDaConversa } from "./enviar-midia";

const PORTA = {
  canal: "uazapi",
  familiaId: "familia-1",
  telefoneE164: "+5511900000000",
  ultimaEntradaEm: null,
};
const arquivo = (tipo: string, bytes = 10, nome = "exame-da-paciente-ficticia") =>
  new File([new Uint8Array(bytes)], nome, { type: tipo });

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.porta.mockResolvedValue(PORTA);
  m.enviar.mockResolvedValue({
    ok: true,
    canal: "uazapi",
    modo: "enviado",
    texto: "",
    idExterno: "wa-1",
  });
  m.rpc.mockImplementation(async (funcao: string) =>
    funcao === "conversa_midia_limites" ? { max_bytes: 1000 } : { ok: true },
  );
});

describe("enviarMidiaDaConversa (R11, D-41)", () => {
  it("as conferências do texto valem para a mídia: recusa da porta não envia nada", async () => {
    m.porta.mockResolvedValue({ erro: "Assuma a conversa antes." });
    const r = await enviarMidiaDaConversa("c1", arquivo("image/png"), "");
    expect(r).toEqual({ status: 409, erro: "Assuma a conversa antes." });
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("canal manual e Cloud API não levam mídia", async () => {
    for (const canal of ["manual", "cloud_api"]) {
      m.porta.mockResolvedValue({ ...PORTA, canal });
      const r = await enviarMidiaDaConversa("c1", arquivo("image/png"), "");
      expect(r.status).toBe(409);
      expect(r.erro).toBeTruthy();
    }
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("tamanho acima do parâmetro e tipo fora da lista são recusados antes de enviar", async () => {
    expect((await enviarMidiaDaConversa("c1", arquivo("image/png", 1001), "")).status).toBe(422);
    expect((await enviarMidiaDaConversa("c1", arquivo("text/html"), "")).status).toBe(422);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("documento sai pelo adaptador como conteúdo à família, com nome neutro, e fica registrado com o tipo", async () => {
    const r = await enviarMidiaDaConversa("c1", arquivo("application/pdf"), "  Segue 😊  ");
    expect(r).toEqual({ status: 200, sucesso: "Enviado." });
    const pedido = m.enviar.mock.calls[0]![0] as PedidoEnvio;
    expect(pedido).toMatchObject({
      familiaId: "familia-1",
      categoria: "conteudo",
      destinatario: "familia",
      telefoneOuJid: "+5511900000000",
      texto: "Segue 😊",
      midia: { tipo: "document", mimetype: "application/pdf" },
    });
    expect(pedido.midia!.nomeArquivo).toMatch(/^kraamzorg-\d{8}-\d{4}\.pdf$/);
    expect(pedido.midia!.base64).toBe(Buffer.alloc(10).toString("base64"));
    // O nome original do arquivo não vai a lugar nenhum.
    expect(JSON.stringify([m.enviar.mock.calls, m.rpc.mock.calls])).not.toContain("paciente");
    expect(m.rpc).toHaveBeenCalledWith("registrar_midia_conversa", {
      conversa_id: "c1",
      tipo: "documento",
      legenda: "Segue 😊",
      wa_message_id: "wa-1",
    });
  });

  it("nota de voz do Chrome e do iPhone sai como ptt, sem legenda", async () => {
    for (const tipo of ["audio/webm;codecs=opus", "audio/mp4"]) {
      await enviarMidiaDaConversa("c1", arquivo(tipo), "texto do campo");
    }
    const pedidos = m.enviar.mock.calls.map((c) => c[0] as PedidoEnvio);
    expect(pedidos.map((p) => [p.midia!.tipo, p.midia!.mimetype, p.texto])).toEqual([
      ["ptt", "audio/webm", ""],
      ["ptt", "audio/mp4", ""],
    ]);
  });

  it("mídia enviada pela equipe é envio manual: passa fora da janela 08–20, os outros freios seguem", async () => {
    await enviarMidiaDaConversa("c1", arquivo("image/png"), "");
    expect(m.criarFreio).toHaveBeenCalledWith({ origem: "manual" });
  });

  it("o freio fechado no adaptador vira recusa, sem registro", async () => {
    m.enviar.mockResolvedValue({ ok: false, motivo: "Família com o freio ligado." });
    const r = await enviarMidiaDaConversa("c1", arquivo("image/jpeg"), "");
    expect(r).toEqual({ status: 409, erro: "Família com o freio ligado." });
    expect(m.rpc).not.toHaveBeenCalledWith("registrar_midia_conversa", expect.anything());
  });

  it("sem a 0115 no banco: usa o teto técnico e registra pelo caminho de texto", async () => {
    m.rpc.mockImplementation(async (funcao: string) => {
      if (funcao === "registrar_resposta_conversa") return { ok: true };
      throw new ErroRepositorio("funcao_pendente", funcao);
    });
    const r = await enviarMidiaDaConversa("c1", arquivo("image/jpeg", 3_000_000), "Legenda");
    expect(r).toEqual({ status: 200, sucesso: "Enviado." });
    expect(m.rpc).toHaveBeenCalledWith("registrar_resposta_conversa", {
      conversa_id: "c1",
      texto: "Foto enviada pelo sistema: Legenda",
      wa_message_id: "wa-1",
    });
  });

  it("saiu mas o registro falhou: sucesso com o aviso de não enviar de novo", async () => {
    m.rpc.mockImplementation(async (funcao: string) => {
      if (funcao === "conversa_midia_limites") return { max_bytes: 1000 };
      throw new ErroRepositorio("indisponivel", "banco fora");
    });
    const r = await enviarMidiaDaConversa("c1", arquivo("image/jpeg"), "");
    expect(r.status).toBe(200);
    expect(r.sucesso).toMatch(/Não envie de novo/);
  });
});
