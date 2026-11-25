// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { respostaClaude } from "@/lib/integracoes/claude-teste";
import { gerarResumoIa, resumoIaLigado } from "./ia";

const ORIGINAL = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY };

afterEach(() => {
  for (const [chave, valor] of Object.entries(ORIGINAL)) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
  vi.restoreAllMocks();
});

const TRANSCRICAO = "Juliana: A gente ficou com medo da amamentação, sabe?";

describe("resumo por IA", () => {
  it("sem a chave do Claude fica desligado e não chama ninguém", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const fetchImpl = vi.fn();
    expect(resumoIaLigado()).toBe(false);
    expect(await gerarResumoIa(TRANSCRICAO, fetchImpl)).toEqual({
      ok: false,
      motivo: "desligado",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    process.env.ANTHROPIC_API_KEY = "chave-falsa-de-teste";
    expect(resumoIaLigado()).toBe(true);
  });

  it("manda o prompt do arquivo e a transcrição, e devolve só o que a transcrição sustenta", async () => {
    process.env.ANTHROPIC_API_KEY = "chave-falsa-de-teste";
    const conteudo = JSON.stringify({
      duvidas: [],
      objecoes: [
        {
          texto: "Medo da amamentação.",
          trecho: "ficou com medo da amamentação",
        },
        { texto: "Achou caro.", trecho: "achou o valor alto" },
      ],
      plano_interesse: null,
      proximos_passos: [],
    });
    const fetchImpl = vi.fn(async () => respostaClaude(conteudo));
    const resultado = await gerarResumoIa(TRANSCRICAO, fetchImpl);
    expect(resultado).toMatchObject({
      ok: true,
      modelo: "claude-opus-5-5",
      descartados: 1,
    });
    if (resultado.ok) {
      expect(resultado.resumo.objecoes.map((i) => i.texto)).toEqual([
        "Medo da amamentação.",
      ]);
    }

    const [url, pedido] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(String(url)).toContain("https://api.anthropic.com/v1/messages");
    const corpo = JSON.parse(String(pedido.body));
    const prompt = readFileSync(
      path.join(process.cwd(), "src/modules/crm/prompts/resumo-sessao.md"),
      "utf8",
    );
    expect(corpo.system).toBe(prompt);
    expect(corpo.messages).toEqual([{ role: "user", content: TRANSCRICAO }]);
    expect(corpo.model).toBe("claude-opus-5-5");
    expect(corpo.fallbacks).toBe("default");
    expect(corpo.output_config.format.type).toBe("json_schema");
  });

  it("falha da API vira 'falhou' e nada da transcrição vai para o console", async () => {
    process.env.ANTHROPIC_API_KEY = "chave-falsa-de-teste";
    const espioes = [
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
    ];
    expect(
      await gerarResumoIa(
        TRANSCRICAO,
        vi.fn(async () => new Response("erro", { status: 400 })),
      ),
    ).toEqual({ ok: false, motivo: "falhou" });
    expect(
      await gerarResumoIa(
        TRANSCRICAO,
        vi.fn(async () => respostaClaude("não é json")),
      ),
    ).toEqual({ ok: false, motivo: "falhou" });
    expect(
      await gerarResumoIa(
        TRANSCRICAO,
        vi.fn(async () => respostaClaude([], "refusal")),
      ),
    ).toEqual({ ok: false, motivo: "falhou" });
    for (const espiao of espioes) expect(espiao).not.toHaveBeenCalled();
  });

  it("o prompt proíbe inventar e pede o trecho de prova", () => {
    const prompt = readFileSync(
      path.join(process.cwd(), "src/modules/crm/prompts/resumo-sessao.md"),
      "utf8",
    );
    expect(prompt).toMatch(/Nada inventado/);
    expect(prompt).toMatch(/"trecho"/);
    expect(prompt).not.toMatch(/[\u2014\u2013]/);
  });
});
