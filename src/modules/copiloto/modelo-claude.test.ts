// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { respostaClaude } from "@/lib/integracoes/claude-teste";
import { criarModeloClaude, modeloCopilotoDoAmbiente } from "./modelo-claude";

/**
 * Contrato com o Claude sem rede: o modelo só recebe a pergunta, a data de
 * hoje, o catálogo fechado de funções e os fatos já calculados. A chamada de
 * verdade (com chave) fica fora da suíte padrão.
 */

const lerPrompt = async (arquivo: string) => `prompt ${arquivo}`;

function cliente(fetchFalso: (...args: unknown[]) => Promise<Response>) {
  return new Anthropic({
    apiKey: "chave-de-teste",
    maxRetries: 0,
    fetch: fetchFalso as unknown as typeof fetch,
  });
}

function corpoDe(fetchFalso: ReturnType<typeof vi.fn>) {
  const [, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
  return JSON.parse(init.body as string);
}

describe("modelo Claude do copiloto (P48)", () => {
  it("sem a chave do Claude o copiloto está desligado", () => {
    const antes = { ...process.env };
    delete process.env.ANTHROPIC_API_KEY;
    expect(modeloCopilotoDoAmbiente()).toBeNull();
    process.env.ANTHROPIC_API_KEY = "x";
    expect(modeloCopilotoDoAmbiente()).not.toBeNull();
    process.env = antes;
  });

  it("envia só as cinco funções do catálogo, a pergunta e a data; lê a função escolhida", async () => {
    const fetchFalso = vi.fn(async () =>
      respostaClaude(
        [
          {
            type: "tool_use",
            id: "toolu_teste",
            name: "copiloto_conversao",
            input: { desde: "2026-09-01", ate: "2026-09-30" },
          },
        ],
        "tool_use",
      ),
    );
    const modelo = criarModeloClaude(cliente(fetchFalso), lerPrompt);
    const r = await modelo.escolher({
      pergunta: "Quantos leads em setembro?",
      hoje: "2026-09-30",
      papeis: ["diretoria"],
    });
    expect(r).toEqual({
      tipo: "ferramenta",
      ferramenta: "copiloto_conversao",
      parametros: { desde: "2026-09-01", ate: "2026-09-30" },
      uso: { entrada: 12, saida: 7 },
    });

    const corpo = corpoDe(fetchFalso);
    expect(corpo.model).toBe("claude-opus-5-5");
    expect(corpo.system).toBe("prompt copiloto-sistema.md");
    expect(corpo.tool_choice.type).toBe("auto");
    expect(corpo.tools.map((t: { name: string }) => t.name).sort()).toEqual([
      "copiloto_conversao",
      "copiloto_leads_origem",
      "copiloto_ocupacao",
      "copiloto_pipeline",
      "copiloto_receita",
    ]);
    const texto = JSON.stringify(corpo.messages);
    expect(texto).toContain("Quantos leads em setembro?");
    expect(texto).toContain("2026-09-30");
  });

  it("resposta sem função vira recusa", async () => {
    const modelo = criarModeloClaude(
      cliente(async () => respostaClaude("Não sei.")),
      lerPrompt,
    );
    expect(
      await modelo.escolher({ pergunta: "?", hoje: "2026-09-30", papeis: [] }),
    ).toMatchObject({ tipo: "recusa", motivo: "Não sei." });
  });

  it("a frase é escrita só sobre os fatos entregues", async () => {
    const fetchFalso = vi.fn(async () => respostaClaude("Entraram 8 leads."));
    const modelo = criarModeloClaude(cliente(fetchFalso), lerPrompt);
    const r = await modelo.redigir({
      pergunta: "Quantos?",
      hoje: "2026-09-30",
      fatos: ["8 leads entraram."],
    });
    expect(r).toEqual({
      texto: "Entraram 8 leads.",
      uso: { entrada: 12, saida: 7 },
    });
    const corpo = corpoDe(fetchFalso);
    expect(corpo.tools).toBeUndefined();
    expect(JSON.stringify(corpo.messages)).toContain("- 8 leads entraram.");
  });

  it("erro do serviço ou recusa vira exceção, que o orquestrador trata como erro sem detalhe", async () => {
    const comErro = criarModeloClaude(
      cliente(async () => new Response("{}", { status: 400 })),
      lerPrompt,
    );
    await expect(
      comErro.escolher({ pergunta: "?", hoje: "2026-09-30", papeis: [] }),
    ).rejects.toThrow();
    const recusou = criarModeloClaude(
      cliente(async () => respostaClaude([], "refusal")),
      lerPrompt,
    );
    await expect(
      recusou.redigir({ pergunta: "?", hoje: "2026-09-30", fatos: [] }),
    ).rejects.toThrow();
  });
});
