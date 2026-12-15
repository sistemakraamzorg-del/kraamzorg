// @vitest-environment node
import { describe, expect, it } from "vitest";
import { detectarAnuncio } from "./anuncio";

/** Corpo do webhook da UAZAPI com o contexto do anúncio onde o teste pedir. */
function corpo(mensagem: Record<string, unknown>) {
  return {
    EventType: "messages",
    instanceName: "kraamzorg-teste",
    message: { chatid: "5511900000001@s.whatsapp.net", text: "Olá! Quero saber mais", messageType: "ExtendedTextMessage", ...mensagem },
    chat: { phone: "5511900000001" },
  };
}

const AD_REPLY = {
  title: "Cuidado no pós-parto em casa",
  body: "Fale com a nossa equipe",
  sourceType: "ad",
  sourceId: "120210000000000001",
  sourceUrl: "https://fb.me/abc123",
  ctwaClid: "ARAkLkA8rmlFeiCktEJQ-QTwRiyYHAFDLMNDBH0CD3qpjd0HR4irJ6LEkR7JwLF4XvnO2E4Nx0-eM-GABDLOPaOdRMv-_zfUQ2a",
};

describe("detectarAnuncio", () => {
  it("mensagem comum não é anúncio", () => {
    expect(detectarAnuncio(corpo({}))).toBeNull();
    expect(detectarAnuncio(null)).toBeNull();
    expect(detectarAnuncio("texto")).toBeNull();
    expect(detectarAnuncio(corpo({ content: "Olá, vi vocês no Instagram" }))).toBeNull();
  });

  it("lê externalAdReply dentro de content.contextInfo", () => {
    expect(detectarAnuncio(corpo({ content: { text: "Olá", contextInfo: { externalAdReply: AD_REPLY } } }))).toEqual({
      anuncio_id: "120210000000000001",
      anuncio_url: "https://fb.me/abc123",
      anuncio_titulo: "Cuidado no pós-parto em casa",
      anuncio_fonte: "ad",
      ctwa_clid: AD_REPLY.ctwaClid,
    });
  });

  it("acha os campos em outro nível, com outra caixa e com sublinhado", () => {
    const direto = detectarAnuncio(corpo({ contextInfo: { ExternalAdReply: { SourceType: "AD", SourceID: 987654321, SourceURL: "https://www.instagram.com/p/xyz/" } } }));
    expect(direto).toMatchObject({ anuncio_id: "987654321", anuncio_url: "https://www.instagram.com/p/xyz/", anuncio_fonte: "ad" });

    const fundo = detectarAnuncio({ dados: [{ evento: { message: { extendedTextMessage: { context_info: { external_ad_reply: { source_id: "77", ctwa_clid: "clid-1" } } } } } }] });
    expect(fundo).toEqual({ anuncio_id: "77", ctwa_clid: "clid-1" });
  });

  it("texto que a família digitou nunca vira anúncio, mesmo imitando os campos", () => {
    const digitado = JSON.stringify({ contextInfo: { externalAdReply: AD_REPLY, conversionSource: "FB_Ads" } });
    expect(detectarAnuncio(corpo({ text: digitado, content: digitado }))).toBeNull();
    expect(detectarAnuncio(corpo({ content: { text: digitado } }))).toBeNull();
  });

  it("conversionSource de anúncio basta, mesmo sem externalAdReply", () => {
    expect(detectarAnuncio(corpo({ content: { contextInfo: { conversionSource: "FB_Ads" } } }))).toEqual({ anuncio_fonte: "FB_Ads" });
    expect(detectarAnuncio(corpo({ content: { contextInfo: { entryPointConversionSource: "ctwa_ad" } } }))).toEqual({ anuncio_fonte: "ctwa_ad" });
  });

  it("prévia de link e outras origens de conversa não são anúncio", () => {
    const previa = { title: "Matéria sobre puerpério", sourceUrl: "https://exemplo.invalid/materia", thumbnailUrl: "https://exemplo.invalid/t.jpg" };
    expect(detectarAnuncio(corpo({ content: { contextInfo: { externalAdReply: previa } } }))).toBeNull();
    expect(detectarAnuncio(corpo({ content: { contextInfo: { entryPointConversionSource: "click_to_chat_link" } } }))).toBeNull();
    expect(detectarAnuncio(corpo({ content: { contextInfo: { entryPointConversionSource: "global_search_new_chat" } } }))).toBeNull();
    expect(detectarAnuncio(corpo({ content: { contextInfo: { externalAdReply: { ...previa, sourceType: "post" } } } }))).toBeNull();
  });

  it("anúncio da mensagem citada não vale para esta mensagem", () => {
    expect(detectarAnuncio(corpo({ content: { contextInfo: { quotedMessage: { contextInfo: { externalAdReply: AD_REPLY } } } } }))).toBeNull();
  });

  it("nunca devolve o texto da conversa nem o corpo do anúncio", () => {
    const r = detectarAnuncio(corpo({ text: "Meu nome é Ana e estou de 30 semanas", content: { text: "Meu nome é Ana", contextInfo: { externalAdReply: AD_REPLY } } }));
    expect(Object.keys(r ?? {}).sort()).toEqual(["anuncio_fonte", "anuncio_id", "anuncio_titulo", "anuncio_url", "ctwa_clid"]);
    expect(JSON.stringify(r)).not.toMatch(/Ana|semanas|Fale com/);
  });

  it("corpo fundo demais ou enorme não quebra", () => {
    let fundo: Record<string, unknown> = { ctwaClid: "x" };
    for (let i = 0; i < 40; i += 1) fundo = { a: fundo };
    expect(detectarAnuncio(fundo)).toBeNull();
    const ciclo: Record<string, unknown> = {};
    ciclo.eu = ciclo;
    expect(() => detectarAnuncio(ciclo)).not.toThrow();
  });

  it("id numérico que já perdeu dígitos é descartado", () => {
    const r = detectarAnuncio(corpo({ contextInfo: { externalAdReply: { sourceType: "ad", sourceId: 120210000000000002 } } }));
    expect(r).toEqual({ anuncio_fonte: "ad" });
  });

  it("corta o título longo", () => {
    const r = detectarAnuncio(corpo({ contextInfo: { externalAdReply: { sourceType: "ad", title: "t".repeat(500) } } }));
    expect(r?.anuncio_titulo).toHaveLength(80);
  });
});
