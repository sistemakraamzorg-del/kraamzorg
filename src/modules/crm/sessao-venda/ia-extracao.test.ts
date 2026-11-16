// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { CampoExtracao } from "@/lib/dados/tipos-transcricao";
import { configuracaoExtracaoIa, extrairDadosIa } from "./ia";

const ORIGINAL = {
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_MODELO_EXTRACAO: process.env.OPENAI_MODELO_EXTRACAO,
  OPENAI_MODELO_RESUMO: process.env.OPENAI_MODELO_RESUMO,
};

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
  it("sem chave ou sem o modelo próprio fica desligada e não chama ninguém", async () => {
    const fetchImpl = vi.fn();
    delete process.env.OPENAI_API_KEY;
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
    expect(configuracaoExtracaoIa()).toBeNull();
    expect(await extrairDadosIa(TRANSCRICAO, CAMPOS, fetchImpl)).toEqual({
      ok: false,
      motivo: "desligado",
    });
    // o modelo do resumo não serve de atalho para a extração
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    delete process.env.OPENAI_MODELO_EXTRACAO;
    process.env.OPENAI_MODELO_RESUMO = "modelo-do-resumo";
    expect(configuracaoExtracaoIa()).toBeNull();
    expect((await extrairDadosIa(TRANSCRICAO, CAMPOS, fetchImpl)).ok).toBe(
      false,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sem campo liberado ou sem transcrição, nada é enviado", async () => {
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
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
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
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
        new Response(
          JSON.stringify({ choices: [{ message: { content: conteudo } }] }),
          { status: 200 },
        ),
    );
    const resultado = await extrairDadosIa(
      TRANSCRICAO,
      CAMPOS,
      fetchImpl as unknown as typeof fetch,
      async () => "PROMPT DE TESTE",
    );
    expect(resultado).toEqual({
      ok: true,
      modelo: "modelo-teste",
      sugestoes: [
        { campo: "C.nome_do_bebe", valor: "Lia", trecho: "O nome vai ser Lia" },
      ],
      descartadas: 1,
    });

    const corpo = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as {
      model: string;
      response_format: {
        type: string;
        json_schema: { strict: boolean; schema: unknown };
      };
      messages: { role: string; content: string }[];
    };
    expect(corpo.model).toBe("modelo-teste");
    expect(corpo.response_format.type).toBe("json_schema");
    expect(corpo.response_format.json_schema.strict).toBe(true);
    expect(JSON.stringify(corpo.response_format.json_schema.schema)).toContain(
      "C.nome_do_bebe",
    );
    expect(corpo.messages[0]?.content).toContain("PROMPT DE TESTE");
    expect(corpo.messages[0]?.content).toContain(
      "C.nome_do_bebe: Nome do bebê",
    );
    expect(corpo.messages[1]).toEqual({ role: "user", content: TRANSCRICAO });
  });

  it("resposta com erro ou fora de JSON vira falha, sem estourar", async () => {
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
    const prompt = async () => "PROMPT";
    const erro500 = vi.fn(async () => new Response("x", { status: 500 }));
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
        new Response(
          JSON.stringify({ choices: [{ message: { content: "não é json" } }] }),
          { status: 200 },
        ),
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
