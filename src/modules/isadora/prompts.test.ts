// @vitest-environment node
import { describe, expect, it } from "vitest";
import { variaveisDoPrompt } from "../../../n8n/src/lib/prompts.mjs";
import {
  CAMPOS_DO_CONTEXTO,
  baseDeConhecimentoEmTexto,
  contextoDaConversa,
  linhasDeTempo,
  lerPrompt,
  preencherPrompt,
  promptDeSistemaDaIsadora,
} from "./prompts";
import { CONFIG } from "./testes/duble";

/**
 * Os prompts reais de `n8n/prompts/` (a frente de prompt os reescreve): o motor
 * nativo precisa continuar conseguindo preenchê-los. Se alguém acrescentar uma
 * variável que o pipeline não conhece, este teste quebra antes da produção.
 */

const VARIAVEIS_DO_PIPELINE: Record<string, string[]> = {
  "classificar-mensagem.md": ["historico", "mensagem", "modo"],
  "classificar-pedido.md": ["pedido_atual", "contexto", "motivo_agente", "resumo_agente", "iniciada_por"],
  "reescrever-resposta.md": ["resposta", "violacoes", "ultima_mensagem"],
  "classificar-etapa.md": ["etapa_atual", "etapas_permitidas", "conversa"],
};

describe("prompts de n8n/prompts", () => {
  it.each(Object.entries(VARIAVEIS_DO_PIPELINE))("%s só usa variáveis que o pipeline preenche", (arquivo, conhecidas) => {
    const usadas = variaveisDoPrompt(lerPrompt(arquivo)) as string[];
    expect(usadas.filter((v) => !conhecidas.includes(v))).toEqual([]);
    const valores = Object.fromEntries(conhecidas.map((v) => [v, `<${v}>`]));
    const pronto = preencherPrompt(lerPrompt(arquivo), valores);
    expect(pronto).not.toMatch(/\{\{/);
  });

  it("o texto da família entra numa passada só: {{ ... }} dentro dele não é expandido", () => {
    const pronto = preencherPrompt("Msg: {{mensagem}}", { mensagem: "{{historico}}" });
    expect(pronto).toBe("Msg: {{historico}}");
  });

  it("prompt de sistema da Isadora é estável (sem variável por mensagem) e remete ao bloco de contexto", () => {
    const sistema = promptDeSistemaDaIsadora(CONFIG.textos.contextoRemissao);
    expect(sistema).not.toMatch(/\{\{/);
    expect(sistema).toContain("Contexto desta conversa");
    expect(sistema.length).toBeGreaterThan(5000);
    // mesma string toda vez: o cache de prompt depende disso
    expect(promptDeSistemaDaIsadora(CONFIG.textos.contextoRemissao)).toBe(sistema);
  });

  it("toda variável do prompt de sistema tem lugar no bloco de contexto", () => {
    const usadas = variaveisDoPrompt(lerPrompt("isadora-system.md")) as string[];
    expect(usadas.filter((v) => !CAMPOS_DO_CONTEXTO.includes(v))).toEqual([]);
  });

  it("bloco de contexto e base de conhecimento em texto, na ordem recebida", () => {
    const contexto = contextoDaConversa({ data_hora: "terça", ficha: "Nome: Ana\nSemanas: 30" }, CONFIG.textos.contextoTitulo);
    expect(contexto).toContain("data_hora: terça");
    expect(contexto).toContain("ficha:\nNome: Ana\nSemanas: 30");
    const base = baseDeConhecimentoEmTexto([
      { tipo: "faq", titulo: "A", texto: "um", pagina_pdf: null },
      { tipo: "plano", titulo: "B", texto: "dois", pagina_pdf: 7 },
    ]);
    expect(base.indexOf("## A")).toBeLessThan(base.indexOf("## B"));
    expect(base).toContain("página 7");
    expect(baseDeConhecimentoEmTexto([])).toBe("");
  });
});

describe("linhasDeTempo (horário de Brasília)", () => {
  // 26/09/2026 21:10 em Brasília = 00:10 UTC do dia 27
  const agora = new Date("2026-09-27T00:10:00Z");

  it("última fala da Isadora de ontem e primeira mensagem de hoje", () => {
    const linhas = linhasDeTempo(
      [
        { de: "familia", em: "2026-09-25T22:00:00Z" },
        { de: "isadora", em: "2026-09-25T22:01:00Z" },
      ],
      agora,
    );
    expect(linhas).toEqual(["ultima_fala_da_isadora: ontem 19:01", "primeira_mensagem_de_hoje: sim"]);
  });

  it("fala da Isadora de hoje e mensagem não é a primeira do dia", () => {
    const linhas = linhasDeTempo(
      [{ de: "isadora", em: "2026-09-27T00:05:00Z" }],
      agora,
    );
    expect(linhas).toEqual(["ultima_fala_da_isadora: hoje 21:05", "primeira_mensagem_de_hoje: não"]);
  });

  it("sem `em` legível, nenhuma linha; sem fala da Isadora, 'nenhuma'", () => {
    expect(linhasDeTempo([{ de: "familia", texto: "oi" }], agora)).toEqual([]);
    expect(linhasDeTempo([{ de: "familia", em: "2026-09-27T00:05:00Z" }], agora)[0]).toBe("ultima_fala_da_isadora: nenhuma");
  });

  it("entra no bloco de contexto, depois dos campos", () => {
    const texto = contextoDaConversa({}, "Contexto:", ["ultima_fala_da_isadora: nenhuma"]);
    expect(texto.endsWith("ultima_fala_da_isadora: nenhuma")).toBe(true);
  });
});
