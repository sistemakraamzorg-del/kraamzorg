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

    await envio.texto("5543988376610", "Oi");
    expect(prazo).toHaveBeenLastCalledWith(15_000);

    const r = await envio.documento("5543988376610", "https://drive.exemplo.invalid/apresentacao.pdf", "Apresentação.pdf");
    expect(prazo).toHaveBeenLastCalledWith(45_000);
    expect(r).toEqual({ ok: true, messageId: "wa-1" });
    expect(c.chamadas[1]!.url).toBe("https://uazapi.exemplo.invalid/send/media");
    expect(c.chamadas[1]!.corpo).toMatchObject({ type: "document", file: "https://drive.exemplo.invalid/apresentacao.pdf" });
  });

  it("documento sem link http(s) falha antes de chamar a UAZAPI", async () => {
    const c = configFalsa();
    const envio = envioWhatsApp({ envio: c.config, transcricao: null, whisper: null });
    expect(await envio.documento("5543988376610", "", "Apresentação.pdf")).toEqual({ ok: false, erro: "documento_url_invalida" });
    expect(await envio.documento("5543988376610", "ftp://arquivo.exemplo.invalid/a.pdf", "a.pdf")).toEqual({ ok: false, erro: "documento_url_invalida" });
    expect(c.chamadas).toHaveLength(0);
  });
});
