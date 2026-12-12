// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any -- corpo da UAZAPI sem tipo publicado; o teste só lê os campos do envio */
import { afterEach, describe, expect, it, vi } from "vitest";
import { envioWhatsApp, type ConfigUazapiIsadora } from "./uazapi";

/**
 * Envio pela UAZAPI: o PDF (que a UAZAPI baixa pelo link) tem prazo próprio, maior que
 * o de texto, e um link que não é http(s) nem chega à API.
 */

function configFalsa() {
  const chamadas: { url: string; corpo: any }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, corpo: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ messageid: "wa-1" }), { status: 200 });
  }) as unknown as typeof fetch;
  const config: ConfigUazapiIsadora = {
    baseUrl: "https://uazapi.exemplo.invalid",
    token: "token-de-teste",
    simulado: false,
    fetchImpl,
  };
  return { config, chamadas };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("envio pela UAZAPI", () => {
  it("documento tem prazo de 45 s; texto segue com 15 s", async () => {
    const c = configFalsa();
    const envio = envioWhatsApp({ envio: c.config, transcricao: null, whisper: null });
    const prazo = vi.spyOn(AbortSignal, "timeout");

    await envio.texto("5511900000001", "Oi");
    expect(prazo).toHaveBeenLastCalledWith(15_000);

    const r = await envio.documento("5511900000001", "https://drive.exemplo.invalid/apresentacao.pdf", "Apresentação.pdf");
    expect(prazo).toHaveBeenLastCalledWith(45_000);
    expect(r).toEqual({ ok: true, messageId: "wa-1" });
    expect(c.chamadas[1]!.url).toBe("https://uazapi.exemplo.invalid/send/media");
    expect(c.chamadas[1]!.corpo).toMatchObject({ type: "document", file: "https://drive.exemplo.invalid/apresentacao.pdf" });
  });

  it("com digitando, fica online e pede a presença composing antes do texto; falha da presença não impede o envio", async () => {
    const c = configFalsa();
    const envio = envioWhatsApp({ envio: c.config, transcricao: null, whisper: null });
    expect(await envio.texto("5511900000001", "Oi", { digitandoMs: 3000 })).toEqual({ ok: true, messageId: "wa-1" });
    // A instância nasce offline na UAZAPI e o WhatsApp não repassa o "digitando" de conta
    // offline (teste de 12/12: nem o delay nem o composing apareceram no celular).
    expect(c.chamadas.map((x) => x.url)).toEqual([
      "https://uazapi.exemplo.invalid/instance/presence",
      "https://uazapi.exemplo.invalid/message/presence",
      "https://uazapi.exemplo.invalid/send/text",
    ]);
    expect(c.chamadas[0]!.corpo).toEqual({ presence: "available" });
    expect(c.chamadas[1]!.corpo).toEqual({ number: "5511900000001", presence: "composing", delay: 3000 });
    expect(c.chamadas[2]!.corpo).toMatchObject({ delay: 3000 });
    // fim da resposta: volta a offline (online, o celular do número pode parar de tocar)
    await envio.ficarOffline!();
    expect(c.chamadas[3]).toEqual({ url: "https://uazapi.exemplo.invalid/instance/presence", corpo: { presence: "unavailable" } });

    const falha = vi.fn(async (url: string) =>
      url.endsWith("/presence")
        ? new Response("erro", { status: 500 })
        : new Response(JSON.stringify({ messageid: "wa-2" }), { status: 200 }),
    ) as unknown as typeof fetch;
    const envio2 = envioWhatsApp({ envio: { ...c.config, fetchImpl: falha }, transcricao: null, whisper: null });
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await envio2.texto("5511900000001", "Oi", { digitandoMs: 3000 })).toEqual({ ok: true, messageId: "wa-2" });
    // a recusa vai ao log, sem número, texto nem token
    const linhas = log.mock.calls.map((x) => String(x[0]));
    expect(linhas).toHaveLength(2);
    expect(linhas.every((l) => l.includes("presenca_falhou") && l.includes("uazapi_http_500"))).toBe(true);
    expect(linhas.join("\n")).not.toMatch(/5511900000001|token-de-teste|"Oi"/);
  });

  it("envio simulado de homologação: sem presença (a rota de captura não tem), só o texto com delay", async () => {
    const c = configFalsa();
    const envio = envioWhatsApp({ envio: { ...c.config, simulado: true }, transcricao: null, whisper: null });
    await envio.texto("5511900000001", "Oi", { digitandoMs: 3000 });
    await envio.ficarOffline!();
    expect(c.chamadas.map((x) => x.url)).toEqual(["https://uazapi.exemplo.invalid/send/text"]);
    expect(c.chamadas[0]!.corpo).toMatchObject({ delay: 3000 });
  });

  it("documento sem link http(s) falha antes de chamar a UAZAPI", async () => {
    const c = configFalsa();
    const envio = envioWhatsApp({ envio: c.config, transcricao: null, whisper: null });
    expect(await envio.documento("5511900000001", "", "Apresentação.pdf")).toEqual({ ok: false, erro: "documento_url_invalida" });
    expect(await envio.documento("5511900000001", "ftp://arquivo.exemplo.invalid/a.pdf", "a.pdf")).toEqual({ ok: false, erro: "documento_url_invalida" });
    expect(c.chamadas).toHaveLength(0);
  });
});
