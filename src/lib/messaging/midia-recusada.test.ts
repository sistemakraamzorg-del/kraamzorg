import { describe, expect, it, vi } from "vitest";
import { criarMensageiroCloudApi } from "./cloud-api";
import { criarMensageiroManual } from "./manual";
import type { PedidoEnvio } from "./tipos";

/** [R11, D-41] Só a UAZAPI envia mídia; os outros canais recusam em vez de mandar só a legenda. */
const pedido: PedidoEnvio = {
  familiaId: "familia-1",
  categoria: "conteudo",
  destinatario: "familia",
  telefoneOuJid: "+5511999998888",
  texto: "Legenda",
  midia: { tipo: "image", base64: "AAAA", mimetype: "image/jpeg" },
};

describe("mídia nos canais sem suporte", () => {
  it.each([
    ["manual", () => criarMensageiroManual()],
    ["cloud_api", () => criarMensageiroCloudApi()],
  ])("%s recusa com midia_nao_suportada, sem conferir o freio", async (_n, criar) => {
    const verificar = vi.fn(async () => ({ pode: true, motivo: "" }));
    const r = await criar().enviar(pedido, verificar);
    expect(r).toMatchObject({ ok: false, codigo: "midia_nao_suportada" });
    expect(verificar).not.toHaveBeenCalled();
  });
});
