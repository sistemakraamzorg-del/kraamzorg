import { describe, expect, it, vi } from "vitest";
import type { BancoAgente } from "../contratos";
import { enviadorDeModelo } from "./cloud";
import {
  MODELO_PROATIVOS,
  carregarPromptFollowup,
  comoRespostaDoModelo,
  criarGeradorClaude,
  preencherPrompt,
  type ClienteClaude,
} from "./gerar";

const MODELO = {
  conversaId: "c1",
  telefone: "5511900000001",
  nome: "kz_retorno_apresentacao",
  idioma: "pt_BR",
  texto: "Oi, Carla 😊 Conseguiu ver a apresentação com calma?",
  parametros: ["Carla"],
};

function bancoQuePode(pode: boolean): BancoAgente & { chamadas: unknown[][] } {
  const chamadas: unknown[][] = [];
  return {
    chamadas,
    async chamar(funcao, args) {
      chamadas.push([funcao, ...args]);
      return { ok: true, pode, motivo: pode ? "" : "pausado" } as never;
    },
  };
}

function respostaMeta(id: string | null = "wamid.ABC"): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(id ? { messages: [{ id }] } : {}), { status: id ? 200 : 400 })) as unknown as typeof fetch;
}

describe("retorno fora da janela de 24 horas (Cloud API)", () => {
  it("sai só o modelo aprovado, com os parâmetros, nunca texto livre, e devolve o wamid", async () => {
    const fetchImpl = respostaMeta();
    const banco = bancoQuePode(true);
    const r = await enviadorDeModelo(banco, { credenciais: { token: "t", phoneNumberId: "123" }, fetchImpl })(MODELO);

    expect(r).toEqual({ ok: true, idExterno: "wamid.ABC" });
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/123/messages");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.type).toBe("template");
    expect(corpo.text).toBeUndefined();
    expect(corpo.to).toBe("5511900000001");
    expect(corpo.template).toEqual({
      name: "kz_retorno_apresentacao",
      language: { code: "pt_BR" },
      components: [{ type: "body", parameters: [{ type: "text", text: "Carla" }] }],
    });
    // o freio é reconsultado imediatamente antes de chamar a Meta
    expect(banco.chamadas).toEqual([["pode_enviar", "c1", "conteudo", null]]);
  });

  it("freio recusando na hora: a Meta nem é chamada", async () => {
    const fetchImpl = respostaMeta();
    const r = await enviadorDeModelo(bancoQuePode(false), { credenciais: { token: "t", phoneNumberId: "123" }, fetchImpl })(MODELO);
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a Meta recusa: não conta como enviado", async () => {
    const r = await enviadorDeModelo(bancoQuePode(true), { credenciais: { token: "t", phoneNumberId: "123" }, fetchImpl: respostaMeta(null) })(MODELO);
    expect(r.ok).toBe(false);
    expect(r.idExterno).toBeUndefined();
  });

  it("parâmetro vazio: nada sai", async () => {
    const fetchImpl = respostaMeta();
    const r = await enviadorDeModelo(bancoQuePode(true), { credenciais: { token: "t", phoneNumberId: "123" }, fetchImpl })({
      ...MODELO,
      parametros: [" "],
    });
    expect(r).toMatchObject({ ok: false, erro: "parametro_sem_valor" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("texto pelo Claude", () => {
  function clienteQueResponde(resposta: Record<string, unknown>) {
    const create = vi.fn(async () => resposta);
    return { cliente: { messages: { create } } as unknown as ClienteClaude, create };
  }

  it("pede saída estruturada, esforço baixo e nenhum parâmetro que o Sonnet 5.5 recusa", async () => {
    const { cliente, create } = clienteQueResponde({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify({ texto: "Oi, Carla!" }) }],
    });
    const r = await criarGeradorClaude({ cliente })("prompt");

    expect(r).toEqual({ texto: "Oi, Carla!" });
    const params = create.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(params[0].model).toBe(MODELO_PROATIVOS);
    expect(MODELO_PROATIVOS).toBe("claude-sonnet-5-5");
    expect(params[0].output_config).toMatchObject({ effort: "low", format: { type: "json_schema" } });
    expect(params[0]).not.toHaveProperty("temperature");
    expect(params[0]).not.toHaveProperty("top_p");
    expect(params[0]).not.toHaveProperty("thinking");
    expect(params[0]).not.toHaveProperty("tool_choice");
    expect(params[0].messages).toEqual([{ role: "user", content: "prompt" }]);
  });

  it("recusa do modelo é falha, nunca texto", async () => {
    const { cliente } = clienteQueResponde({ stop_reason: "refusal", content: [] });
    expect(await criarGeradorClaude({ cliente })("p")).toEqual({ texto: null, motivo: "recusa" });
  });

  it.each([
    ["resposta cortada por max_tokens", { stop_reason: "max_tokens", content: [{ type: "text", text: "{}" }] }],
    ["JSON inválido", { stop_reason: "end_turn", content: [{ type: "text", text: "não é json" }] }],
    ["sem bloco de texto", { stop_reason: "end_turn", content: [] }],
    ["texto que não é string", { stop_reason: "end_turn", content: [{ type: "text", text: '{"texto":3}' }] }],
  ])("%s: geracao_falhou", async (_nome, resposta) => {
    const { cliente } = clienteQueResponde(resposta);
    expect(await criarGeradorClaude({ cliente })("p")).toEqual({ texto: null, motivo: "geracao_falhou" });
  });

  it("erro da API não vaza e vira geracao_falhou", async () => {
    const cliente = { messages: { create: vi.fn(async () => Promise.reject(new Error("401 chave sk-secreta"))) } } as unknown as ClienteClaude;
    expect(await criarGeradorClaude({ cliente })("p")).toEqual({ texto: null, motivo: "geracao_falhou" });
  });

  it("o texto do Claude entra no formato que o validador do n8n lê", () => {
    expect(comoRespostaDoModelo({ texto: "Oi" })).toEqual({ choices: [{ message: { content: '{"texto":"Oi"}' } }] });
    expect(comoRespostaDoModelo({ texto: null })).toEqual({ error: "geracao_falhou" });
  });
});

describe("prompt", () => {
  it("preenche só as variáveis conhecidas e não relê o que a família escreveu", () => {
    const prompt = preencherPrompt("A: {{texto_base}} B: {{nome}} C: {{outra}} D: {{ultimas_mensagens}}", {
      texto_base: "base {{nome}}",
      nome: "Carla",
      ultimas_mensagens_texto: "Família: oi {{texto_base}}",
    });
    expect(prompt).toBe("A: base {{nome}} B: Carla C:  D: Família: oi {{texto_base}}");
  });

  it("o prompt do repositório carrega entre as marcas e tem as variáveis que o servidor preenche", async () => {
    const modelo = await carregarPromptFollowup();
    for (const v of ["texto_base", "nome", "data_hora", "ultimas_mensagens", "tempo_sem_resposta"]) {
      expect(modelo).toContain(`{{${v}}}`);
    }
    expect(modelo).not.toContain("=== INÍCIO DO PROMPT ===");
    expect(modelo).toContain("Fato confirmado pela equipe");
    expect(modelo).toContain("nunca cite número de vagas");
    expect(modelo).not.toMatch(/[—–]/);
  });
});
