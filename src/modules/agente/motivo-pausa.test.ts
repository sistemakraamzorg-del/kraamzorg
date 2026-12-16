import { describe, expect, it } from "vitest";
import { textoMotivoPausa } from "./motivo-pausa";

describe("textoMotivoPausa", () => {
  it("traduz handoff conhecido para a frase da transferência, sem o código", () => {
    expect(textoMotivoPausa("handoff:saude")).toBe(
      "Pausada pela transferência: Relato de saúde.",
    );
    expect(textoMotivoPausa("handoff:duvida_sem_resposta")).toBe(
      "Pausada pela transferência: Pergunta sem resposta na base.",
    );
  });

  it("não mostra código de handoff desconhecido", () => {
    const texto = textoMotivoPausa("handoff:codigo_novo");
    expect(texto).toBe("Pausada pela transferência aberta.");
    expect(texto).not.toContain("codigo_novo");
  });

  it("não cai em propriedade herdada do objeto de rótulos", () => {
    expect(textoMotivoPausa("handoff:constructor")).toBe(
      "Pausada pela transferência aberta.",
    );
  });

  it("traduz os códigos de sistema", () => {
    expect(textoMotivoPausa("humano_digitou")).toBe(
      "Alguém da equipe respondeu pelo WhatsApp.",
    );
    expect(textoMotivoPausa("envio_do_sistema")).toBe(
      "O sistema enviou uma mensagem à família (link, formulário ou aviso).",
    );
  });

  it("passa a pausa manual digitada por pessoa como está", () => {
    expect(textoMotivoPausa("Aguardando retorno do Leonardo")).toBe(
      "Aguardando retorno do Leonardo",
    );
  });
});
