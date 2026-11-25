// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { CampoExtracao } from "@/lib/dados/tipos-transcricao";
import { respostaClaude } from "@/lib/integracoes/claude-teste";
import { extracaoIaLigada, extrairDadosIa } from "./ia";

const ORIGINAL = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY };

afterEach(() => {
  for (const [chave, valor] of Object.entries(ORIGINAL)) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
  vi.restoreAllMocks();
});

const CAMPOS: CampoExtracao[] = [
  {
    campo: "C.nome_do_bebe",
    bloco: "C",
    id: "nome_do_bebe",
    rotulo: "Nome do bebê",
    tipo: "texto",
    opcoes: [],
  },
];
const TRANSCRICAO = "Helena: O nome vai ser Lia, a gente decidiu ontem.";

describe("extração por IA (R6, ações 16 e 17)", () => {
  it("sem a chave do Claude fica desligada e não chama ninguém", async () => {
    const fetchImpl = vi.fn();
    delete process.env.ANTHROPIC_API_KEY;
    expect(extracaoIaLigada()).toBe(false);
    expect(await extrairDadosIa(TRANSCRICAO, CAMPOS, fetchImpl)).toEqual({
      ok: false,
      motivo: "desligado",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sem campo liberado ou sem transcrição, nada é enviado", async () => {
    process.env.ANTHROPIC_API_KEY = "chave-falsa-de-teste";
    const fetchImpl = vi.fn();
    expect(await extrairDadosIa(TRANSCRICAO, [], fetchImpl)).toEqual({
      ok: false,
      motivo: "desligado",
    });
    expect(await extrairDadosIa("   ", CAMPOS, fetchImpl)).toEqual({
      ok: false,
      motivo: "sem_transcricao",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("pede saída estruturada só com os campos permitidos e devolve o que a transcrição sustenta", async () => {
    process.env.ANTHROPIC_API_KEY = "chave-falsa-de-teste";
    const conteudo = JSON.stringify({
      sugestoes: [
        { campo: "C.nome_do_bebe", valor: "Lia", trecho: "O nome vai ser Lia" },
        {
          campo: "C.nome_do_bebe",
          valor: "Bia",
          trecho: "frase que ninguém disse",
        },
      ],
    });
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        respostaClaude(conteudo),
    );
    const resultado = await extrairDadosIa(
      TRANSCRICAO,
      CAMPOS,
      fetchImpl as unknown as typeof fetch,
      async () => "PROMPT DE TESTE",
    );
    expect(resultado).toEqual({
      ok: true,
      modelo: "claude-opus-5-5",
      sugestoes: [
        { campo: "C.nome_do_bebe", valor: "Lia", trecho: "O nome vai ser Lia" },
      ],
      descartadas: 1,
    });

    const corpo = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as {
      model: string;
      system: string;
      output_config: { format: { type: string; schema: unknown } };
      messages: { role: string; content: string }[];
    };
    expect(corpo.model).toBe("claude-opus-5-5");
    expect(corpo.output_config.format.type).toBe("json_schema");
    expect(JSON.stringify(corpo.output_config.format.schema)).toContain(
      "C.nome_do_bebe",
    );
    expect(corpo.system).toContain("PROMPT DE TESTE");
    expect(corpo.system).toContain("C.nome_do_bebe: Nome do bebê");
    expect(corpo.messages).toEqual([{ role: "user", content: TRANSCRICAO }]);
  });

  it("resposta com erro ou fora de JSON vira falha, sem estourar", async () => {
    process.env.ANTHROPIC_API_KEY = "chave-falsa-de-teste";
    const prompt = async () => "PROMPT";
    const erro500 = vi.fn(async () => new Response("x", { status: 400 }));
    expect(
      await extrairDadosIa(
        TRANSCRICAO,
        CAMPOS,
        erro500 as unknown as typeof fetch,
        prompt,
      ),
    ).toEqual({ ok: false, motivo: "falhou" });
    const lixo = vi.fn(
      async () =>
        respostaClaude("não é json"),
    );
    expect(
      await extrairDadosIa(
        TRANSCRICAO,
        CAMPOS,
        lixo as unknown as typeof fetch,
        prompt,
      ),
    ).toEqual({ ok: false, motivo: "falhou" });
  });

  it("o prompt do repositório proíbe idade gestacional, dado de saúde e travessão", () => {
    const prompt = readFileSync(
      path.join(
        process.cwd(),
        "src/modules/crm/prompts/extracao-transcricao.md",
      ),
      "utf8",
    );
    expect(prompt).toMatch(/idade gestacional/);
    expect(prompt).toMatch(/Nada de saúde/);
    expect(prompt).not.toMatch(/[—–]/);
  });
});
