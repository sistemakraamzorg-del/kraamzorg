import { describe, expect, it } from "vitest";
import { mascararDocumentos } from "../../../n8n/src/code/mascarar-documentos.js";
import { montarLinkWhatsApp } from "./link-whatsapp";
import { criarMensageiroUazapi } from "./uazapi";

/**
 * [R11, D-41] Prova de que nada no caminho da equipe quebra emoji: sequência
 * com ZWJ (família), tom de pele, tecla (dígito + U+FE0F + U+20E3) e bandeira.
 */
const EMOJIS = "Oi 👨‍👩‍👧 👍🏽 1️⃣ 🇧🇷 ❤️ tudo bem?";

describe("emoji de ponta a ponta", () => {
  it("a máscara de CPF e cartão não toca em emoji", () => {
    expect(mascararDocumentos(EMOJIS)).toBe(EMOJIS);
  });

  it("o link do WhatsApp leva o texto inteiro", () => {
    const link = montarLinkWhatsApp("+5511900000000", EMOJIS);
    expect(new URL(link!).searchParams.get("text")).toBe(EMOJIS);
  });

  it("a UAZAPI recebe o texto igual ao digitado", async () => {
    let corpo = "";
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      corpo = String(init?.body);
      return new Response(JSON.stringify({ messageid: "m1" }), { status: 200 });
    }) as typeof fetch;
    const r = await criarMensageiroUazapi({
      baseUrl: "https://uazapi.exemplo",
      token: "t",
      fetchImpl,
    }).enviar(
      {
        familiaId: "f1",
        categoria: "conteudo",
        destinatario: "familia",
        telefoneOuJid: "+5511900000000",
        texto: EMOJIS,
      },
      async () => ({ pode: true, motivo: "" }),
    );
    expect(r.ok).toBe(true);
    expect(JSON.parse(corpo).text).toBe(EMOJIS);
  });
});
