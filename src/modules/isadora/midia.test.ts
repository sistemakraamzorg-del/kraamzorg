import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { montarMensagens } from "./modelo";
import { envioWhatsApp } from "./uazapi";
import type { PedidoConversa } from "./tipos";

const UAZAPI = { baseUrl: "https://uazapi.exemplo", token: "t", simulado: false };

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

describe("[R9] áudio pelo Whisper da Cloudflare", () => {
  it("baixa o áudio em mp3 da UAZAPI e manda o base64 ao Whisper em português", async () => {
    const chamadas: { url: string; corpo: Record<string, unknown> }[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      chamadas.push({ url: u, corpo: JSON.parse(String(init?.body ?? "{}")) });
      if (u.includes("/message/download")) return resposta({ base64Data: "QUJD", mimetype: "audio/mpeg" });
      return resposta({ success: true, result: { text: " Oi, queria saber dos planos " } });
    }) as unknown as typeof fetch;
    const whatsapp = envioWhatsApp({
      transcricao: { ...UAZAPI, fetchImpl },
      whisper: { contaId: "a".repeat(32), token: "cf", fetchImpl },
    });
    expect(await whatsapp.transcreverAudio("msg-1")).toEqual({ texto: "Oi, queria saber dos planos" });
    expect(chamadas[0]!.corpo).toMatchObject({ id: "msg-1", return_base64: true, generate_mp3: true, transcribe: false });
    expect(chamadas[1]!.url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${"a".repeat(32)}/ai/run/@cf/openai/whisper-large-v3-turbo`,
    );
    expect(chamadas[1]!.corpo).toMatchObject({ audio: "QUJD", language: "pt" });
  });

  it("Whisper recusou: sem texto (vira áudio não transcrito, a equipe é avisada)", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("/message/download")
        ? resposta({ base64Data: "QUJD", mimetype: "audio/mpeg" })
        : resposta({ success: false }, 500),
    ) as unknown as typeof fetch;
    const whatsapp = envioWhatsApp({
      transcricao: { ...UAZAPI, fetchImpl },
      whisper: { contaId: "a".repeat(32), token: "cf", fetchImpl },
    });
    expect(await whatsapp.transcreverAudio("msg-1")).toEqual({ texto: null });
  });

  it("transcrição simulada (homologação) não passa pelo Whisper", async () => {
    const fetchImpl = vi.fn(async () => resposta({ transcription: "simulada" })) as unknown as typeof fetch;
    const whatsapp = envioWhatsApp({
      transcricao: { ...UAZAPI, simulado: true, token: null, fetchImpl },
      whisper: { contaId: "a".repeat(32), token: "cf", fetchImpl },
    });
    expect(await whatsapp.transcreverAudio("msg-1")).toEqual({ texto: "simulada" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("sem a Cloudflare configurada, usa a transcrição da UAZAPI como antes", async () => {
    const fetchImpl = vi.fn(async () => resposta({ transcription: "texto da uazapi" })) as unknown as typeof fetch;
    const whatsapp = envioWhatsApp({ transcricao: { ...UAZAPI, fetchImpl }, whisper: null });
    expect(await whatsapp.transcreverAudio("msg-1")).toEqual({ texto: "texto da uazapi" });
  });
});

describe("[R9] imagem como contexto", () => {
  it("baixarMidia devolve base64 puro e o tipo sem parâmetros", async () => {
    const fetchImpl = vi.fn(async () =>
      resposta({ base64Data: "data:image/jpeg;base64,/9j/AA", mimetype: "image/jpeg; charset=binary" }),
    ) as unknown as typeof fetch;
    const whatsapp = envioWhatsApp({ transcricao: { ...UAZAPI, fetchImpl } });
    expect(await whatsapp.baixarMidia("img-1")).toEqual({ base64: "/9j/AA", mimetype: "image/jpeg" });
  });

  it("baixarMidia pede sem link público da UAZAPI (C-59)", async () => {
    const fetchImpl = vi.fn(async () => resposta({ base64Data: "/9j/AA", mimetype: "image/jpeg" })) as unknown as typeof fetch;
    const whatsapp = envioWhatsApp({ transcricao: { ...UAZAPI, fetchImpl } });
    await whatsapp.baixarMidia("img-1");
    const corpo = JSON.parse(String((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1]!.body));
    expect(corpo).toMatchObject({ return_base64: true, return_link: false });
  });

  it("a foto vai na última mensagem, antes do texto da família", () => {
    const pedido = {
      sistema: "s",
      base: "",
      contexto: "ctx",
      historico: [],
      entrada: "é esse plano?",
      tituloMensagensAnteriores: "t",
      imagens: [{ base64: "/9j/AA", mimetype: "image/jpeg" }],
    } as unknown as PedidoConversa;
    const ultima = montarMensagens(pedido).at(-1)!;
    expect(ultima.content).toEqual([
      { type: "text", text: "ctx" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "/9j/AA" } },
      { type: "text", text: "Mensagens novas da família, ainda sem resposta (responda a elas):\né esse plano?" },
    ]);
  });
});
