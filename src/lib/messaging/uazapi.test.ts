import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarMensageiroUazapi, type ConfigUazapi } from "./uazapi";
import type { PedidoEnvio, VerificadorFreio } from "./tipos";

const pedidoFamilia: PedidoEnvio = {
  familiaId: "familia-1",
  categoria: "conteudo",
  destinatario: "familia",
  telefoneOuJid: "5511999998888",
  texto: "Oi!",
};

const pedidoGrupo: PedidoEnvio = {
  categoria: "interna",
  destinatario: "equipe",
  telefoneOuJid: "12036@g.us",
  texto: "🚨 SAÚDE",
};

function config(fetchImpl: typeof fetch): ConfigUazapi {
  return {
    baseUrl: "https://uazapi.exemplo.com",
    token: "token-teste",
    fetchImpl,
  };
}

describe("criarMensageiroUazapi", () => {
  let verificar: VerificadorFreio;

  beforeEach(() => {
    verificar = vi.fn(async () => ({ pode: true, motivo: "" }));
  });

  it("sem configuração, devolve falha sem tentar a rede", async () => {
    const buscar = vi.fn();
    const resultado = await criarMensageiroUazapi(null).enviar(
      pedidoFamilia,
      verificar,
    );
    expect(resultado.ok).toBe(false);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("checa o freio antes de enviar para a família", async () => {
    verificar = vi.fn(async () => ({
      pode: false,
      motivo: "Essa família ainda não escreveu para a Kraamzorg.",
    }));
    const buscar = vi.fn();
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      pedidoFamilia,
      verificar,
    );
    expect(resultado.ok).toBe(false);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("envia para a família com a URL, o cabeçalho e o track_source certos", async () => {
    const buscar = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: "abc123" }), { status: 200 }),
    );
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      pedidoFamilia,
      verificar,
    );

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("esperava sucesso");
    expect(resultado.modo).toBe("enviado");
    expect(resultado.idExterno).toBe("abc123");
    expect(verificar).toHaveBeenCalledOnce();

    expect(buscar).toHaveBeenCalledOnce();
    const [url, init] = buscar.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://uazapi.exemplo.com/send/text");
    expect((init.headers as Record<string, string>).token).toBe("token-teste");
    const corpo = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(corpo.track_source).toBe("kraamzorg-app");
    expect(corpo.number).toBe("5511999998888");
  });

  it("grupo interno nunca checa o freio, mesmo em bloqueio_total", async () => {
    verificar = vi.fn(async () => ({
      pode: false,
      motivo: "não importa aqui",
    }));
    const buscar = vi.fn(async () => new Response("{}", { status: 200 }));
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      pedidoGrupo,
      verificar,
    );
    expect(resultado.ok).toBe(true);
    expect(verificar).not.toHaveBeenCalled();
    expect(buscar).toHaveBeenCalledOnce();
  });

  it("HTTP de erro vira resultado sem sucesso, com o status na mensagem", async () => {
    const buscar = vi.fn(async () => new Response("erro", { status: 500 }));
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      pedidoFamilia,
      verificar,
    );
    expect(resultado.ok).toBe(false);
    if (resultado.ok) throw new Error("esperava falha");
    expect(resultado.motivo).toMatch(/500/);
  });

  it("falha de rede vira resultado sem sucesso, sem lançar", async () => {
    const buscar = vi.fn(async () => {
      throw new Error("rede fora do ar");
    });
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      pedidoFamilia,
      verificar,
    );
    expect(resultado.ok).toBe(false);
  });

  it("[R8] imagem sai por /send/media com o texto como legenda", async () => {
    const buscar = vi.fn(
      async () => new Response(JSON.stringify({ id: "m1" }), { status: 200 }),
    );
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      { ...pedidoFamilia, texto: "Legenda", imagemBase64: "iVBORw0KGgo=" },
      verificar,
    );
    expect(resultado.ok).toBe(true);
    const [url, init] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://uazapi.exemplo.com/send/media");
    expect(JSON.parse(String(init.body))).toEqual({
      number: "5511999998888",
      type: "image",
      file: "iVBORw0KGgo=",
      text: "Legenda",
      track_source: "kraamzorg-app",
    });
    expect(verificar).toHaveBeenCalledOnce();
  });
});

describe("[R11, D-41] mídia da equipe pelo /send/media", () => {
  const verificar: VerificadorFreio = async () => ({ pode: true, motivo: "" });
  const resposta = () =>
    new Response(JSON.stringify({ id: "dono:m9", messageid: "m9" }), {
      status: 200,
    });

  it("foto sai como image, com a legenda e sem docName", async () => {
    const buscar = vi.fn(async () => resposta());
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      {
        ...pedidoFamilia,
        texto: "Olha só 😊",
        midia: { tipo: "image", base64: "AAAA", mimetype: "image/jpeg" },
      },
      verificar,
    );
    expect(resultado).toMatchObject({ ok: true, idExterno: "m9" });
    const [url, init] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://uazapi.exemplo.com/send/media");
    expect(JSON.parse(String(init.body))).toEqual({
      number: "5511999998888",
      type: "image",
      file: "AAAA",
      mimetype: "image/jpeg",
      text: "Olha só 😊",
      track_source: "kraamzorg-app",
    });
  });

  it("documento leva o nome neutro; nota de voz sai como ptt, sem legenda", async () => {
    const buscar = vi.fn(async () => resposta());
    const mensageiro = criarMensageiroUazapi(config(buscar));
    await mensageiro.enviar(
      {
        ...pedidoFamilia,
        texto: "",
        midia: {
          tipo: "document",
          base64: "JVBERi0=",
          mimetype: "application/pdf",
          nomeArquivo: "kraamzorg-documento.pdf",
        },
      },
      verificar,
    );
    await mensageiro.enviar(
      {
        ...pedidoFamilia,
        texto: "",
        midia: { tipo: "ptt", base64: "T2dn", mimetype: "audio/webm" },
      },
      verificar,
    );
    const corpos = buscar.mock.calls.map((c) =>
      JSON.parse(String((c as unknown as [string, RequestInit])[1].body)),
    );
    expect(corpos[0]).toEqual({
      number: "5511999998888",
      type: "document",
      file: "JVBERi0=",
      mimetype: "application/pdf",
      docName: "kraamzorg-documento.pdf",
      track_source: "kraamzorg-app",
    });
    expect(corpos[1]).toEqual({
      number: "5511999998888",
      type: "ptt",
      file: "T2dn",
      mimetype: "audio/webm",
      track_source: "kraamzorg-app",
    });
  });

  it("com o freio fechado a mídia não sai", async () => {
    const buscar = vi.fn(async () => resposta());
    const resultado = await criarMensageiroUazapi(config(buscar)).enviar(
      {
        ...pedidoFamilia,
        texto: "",
        midia: { tipo: "image", base64: "AAAA", mimetype: "image/png" },
      },
      async () => ({ pode: false, motivo: "Família com o freio ligado." }),
    );
    expect(resultado.ok).toBe(false);
    expect(buscar).not.toHaveBeenCalled();
  });
});
