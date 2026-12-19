// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Janela de horário (08:00–20:00): às 21:00 o banco responde
// `fora_da_janela`. Só o envio manual da equipe, quando quem chama pede
// explicitamente, passa fora dela. Automático e Cloud API seguem barrados.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({}),
}));
const rpc = vi.fn();
vi.mock("@/lib/dados/supabase/comum", () => ({
  rpcPendente: (...args: unknown[]) => rpc(...args),
}));

const { criarVerificadorFreio } = await import("./verificador-freio");

const PEDIDO = { familiaId: "fam-teste-1", categoria: "operacional" as const };

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ pode: false, motivo: "fora_da_janela" });
});

describe("janela de horário: exceção manual vem do chamador", () => {
  it("21:00, envio manual da equipe com origem 'manual': liberado", async () => {
    const r = await criarVerificadorFreio({ origem: "manual" })({
      ...PEDIDO,
      canal: "manual",
    });
    expect(r.pode).toBe(true);
  });

  it("21:00, janela não configurada também não trava o manual explícito", async () => {
    rpc.mockResolvedValue({ pode: false, motivo: "janela_nao_configurada" });
    const r = await criarVerificadorFreio({ origem: "manual" })({
      ...PEDIDO,
      canal: "manual",
    });
    expect(r.pode).toBe(true);
  });

  it("21:00, envio automático (sem origem): barrado", async () => {
    const r = await criarVerificadorFreio()({ ...PEDIDO, canal: "manual" });
    expect(r).toMatchObject({ pode: false, codigo: "fora_da_janela" });
  });

  it("21:00, caminho da Cloud API (sem origem): barrado", async () => {
    const r = await criarVerificadorFreio()({ ...PEDIDO, canal: "cloud_api" });
    expect(r).toMatchObject({ pode: false, codigo: "fora_da_janela" });
  });

  it("origem 'manual' não abre nenhum outro freio", async () => {
    for (const motivo of [
      "freio_bloqueio_total",
      "nao_contatar",
      "conversa_nao_iniciada_pela_familia",
      "conteudo_ja_enviado_hoje",
    ]) {
      rpc.mockResolvedValue({ pode: false, motivo });
      const r = await criarVerificadorFreio({ origem: "manual" })({
        ...PEDIDO,
        canal: "manual",
      });
      expect(r).toMatchObject({ pode: false, codigo: motivo });
    }
  });

  it("resposta da Isadora a mensagem recebida: liberação do banco passa igual", async () => {
    rpc.mockResolvedValue({ pode: true });
    const r = await criarVerificadorFreio()({ ...PEDIDO, canal: "cloud_api" });
    expect(r).toEqual({ pode: true, motivo: "" });
    expect(rpc).toHaveBeenCalledWith(expect.anything(), "pode_enviar_mensagem", {
      familia_id: "fam-teste-1",
      categoria: "operacional",
      canal: "cloud_api",
    });
  });
});
