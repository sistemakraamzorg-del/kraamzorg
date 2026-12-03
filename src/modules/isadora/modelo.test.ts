// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any --
   Corpo das requisições à API, lido como objeto livre. */
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { criarFerramentas } from "./ferramentas";
import { MODELO_DA_ISADORA, criarModeloIA, montarMensagens } from "./modelo";
import type { PedidoConversa } from "./tipos";
import { CONFIG, CONVERSA, criarBancoFalso, criarEventos } from "./testes/duble";

/**
 * O SDK de verdade (`@anthropic-ai/sdk`), com o `fetch` roteirizado: o Tool Runner
 * passa por tool_use, tool_result e end_turn de verdade, e o teste confere o que
 * foi para a API (modelo, esforço, cache, ferramentas) e o que voltou.
 */

function resposta(content: unknown[], stopReason: string) {
  return {
    id: "msg_teste",
    type: "message",
    role: "assistant",
    model: MODELO_DA_ISADORA,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}

function clienteRoteirizado(respostas: ({ corpo: unknown; status?: number } | ((n: number) => { corpo: unknown; status?: number }))[]) {
  const requisicoes: { url: string; corpo: any }[] = [];
  const buscar = (async (url: any, init: any) => {
    requisicoes.push({ url: String(url), corpo: JSON.parse(init.body) });
    const n = requisicoes.length - 1;
    const item = respostas[Math.min(n, respostas.length - 1)]!;
    const { corpo, status } = typeof item === "function" ? item(n) : item;
    return new Response(JSON.stringify(corpo), { status: status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const client = new Anthropic({ apiKey: "chave-de-teste", fetch: buscar, maxRetries: 0 });
  return { client, requisicoes };
}

function pedidoBase(ferramentas: PedidoConversa["ferramentas"], extra: Partial<PedidoConversa> = {}): PedidoConversa {
  return {
    sistema: "Você é a Isadora.",
    base: "# Base\nTexto aprovado.",
    contexto: "Contexto desta conversa agora:\ndata_hora: terça",
    historico: [
      { papel: "user", texto: "Oi" },
      { papel: "assistant", texto: "Oi, tudo bem?" },
      { papel: "user", texto: "Quero saber dos planos" },
    ],
    entrada: "Estou com 30 semanas",
    ferramentas,
    tituloMensagensAnteriores: CONFIG.textos.historicoAnteriorTitulo,
    maxIteracoes: 10,
    maxTokens: 4096,
    esforco: "medium",
    ...extra,
  };
}

describe("conversar (Tool Runner do SDK)", () => {
  it("roda a ferramenta, devolve o texto final e manda a API só o que o modelo aceita", async () => {
    const eventos = criarEventos();
    const { banco, chamadas } = criarBancoFalso(eventos);
    const { ferramentas } = criarFerramentas({
      conversaId: CONVERSA,
      banco,
      agenda: async () => ({ origem: "agenda_isadora", estado: "indisponivel" }),
      handoff: async () => {
        throw new Error("não deveria transferir");
      },
      instrucaoAposSaude: CONFIG.textos.instrucaoAposSaude,
      jid: "000000000001@s.whatsapp.net",
      telefone: "+5500000000001",
      nome: "Ana",
      textoFamilia: "Estou com 30 semanas",
      modo: "vendas",
      ativacao: { alerta_internacao_ativo: false, alerta_emocional_ativo: false },
    });
    const { client, requisicoes } = clienteRoteirizado([
      {
        corpo: resposta(
          [
            { type: "text", text: "Vou anotar." },
            { type: "tool_use", id: "toolu_1", name: "atualizar_ficha", input: { dados: { semanas: "30" }, conversa_id: "99999999-9999-4999-8999-999999999999" } },
          ],
          "tool_use",
        ),
      },
      { corpo: resposta([{ type: "text", text: "Que bom, Ana! Anotei aqui." }], "end_turn") },
    ]);

    const r = await criarModeloIA({ client }).conversar(pedidoBase(ferramentas));

    expect(r).toMatchObject({ falhou: false, motivo: null, texto: "Que bom, Ana! Anotei aqui." });
    // o texto da volta com a ferramenta não é a resposta, mas fica disponível para o pipeline
    expect(r.textosIntermediarios).toEqual(["Vou anotar."]);
    expect(r.voltas?.map((v) => v.stop_reason)).toEqual(["tool_use", "end_turn"]);
    expect(r.voltas?.[0]?.ferramentas).toEqual(["atualizar_ficha"]);
    expect(requisicoes).toHaveLength(2);
    // a ferramenta rodou com o conversa_id do servidor, nunca o do modelo
    expect(chamadas.find((c) => c.funcao === "atualizar_lead")?.args).toEqual([CONVERSA, { semanas: "30" }]);

    const primeira = requisicoes[0]!.corpo;
    expect(primeira.model).toBe("claude-sonnet-5-5");
    expect(primeira).not.toHaveProperty("temperature");
    expect(primeira).not.toHaveProperty("top_p");
    expect(primeira).not.toHaveProperty("tool_choice");
    expect(primeira).not.toHaveProperty("thinking");
    expect(primeira.output_config).toEqual({ effort: "medium" });
    expect(primeira.max_tokens).toBe(4096);
    expect(primeira.tools.map((t: any) => t.name)).toContain("atualizar_ficha");

    // cache: o sistema e a base vêm primeiro, o ponto de cache fecha a base
    expect(primeira.system).toEqual([
      { type: "text", text: "Você é a Isadora." },
      { type: "text", text: "# Base\nTexto aprovado.", cache_control: { type: "ephemeral" } },
    ]);
    // o que varia fica depois: histórico alternado e, na última fala, contexto e mensagem nova
    expect(primeira.messages.map((m: any) => m.role)).toEqual(["user", "assistant", "user"]);
    const ultima = primeira.messages.at(-1).content;
    expect(ultima[0].text).toContain("data_hora: terça");
    expect(ultima[1].text).toContain("Quero saber dos planos");
    expect(ultima[1].text.endsWith("Estou com 30 semanas")).toBe(true);

    // a segunda chamada leva o histórico inteiro (sem conversa guardada no servidor)
    const segunda = requisicoes[1]!.corpo;
    expect(segunda.messages.map((m: any) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    expect(segunda.messages.at(-1).content[0].type).toBe("tool_result");
    expect(JSON.stringify(primeira)).not.toContain("previous_message_id");
    expect(requisicoes[0]!.url).toContain("/v1/messages");
  });

  it("recusa (refusal) é falha, não resposta", async () => {
    const { client } = clienteRoteirizado([{ corpo: resposta([{ type: "text", text: "Não posso ajudar." }], "refusal") }]);
    const r = await criarModeloIA({ client }).conversar(pedidoBase([]));
    expect(r).toMatchObject({ falhou: true, motivo: "recusa", texto: "" });
  });

  it("modelo que não para de pedir ferramenta, passado o limite de iterações, é falha", async () => {
    const { ferramentas } = criarFerramentas({
      conversaId: CONVERSA,
      banco: criarBancoFalso(criarEventos()).banco,
      agenda: async () => ({ origem: "agenda_isadora", estado: "indisponivel" }),
      handoff: async () => {
        throw new Error("não");
      },
      instrucaoAposSaude: CONFIG.textos.instrucaoAposSaude,
      jid: "x",
      telefone: "",
      nome: "",
      textoFamilia: "",
      modo: "vendas",
      ativacao: { alerta_internacao_ativo: false, alerta_emocional_ativo: false },
    });
    const { client, requisicoes } = clienteRoteirizado([
      (n) => ({ corpo: resposta([{ type: "tool_use", id: `toolu_${n}`, name: "consultar_planos", input: {} }], "tool_use") }),
    ]);
    const r = await criarModeloIA({ client }).conversar(pedidoBase(ferramentas, { maxIteracoes: 2 }));
    expect(r).toMatchObject({ falhou: true, motivo: "limite_de_iteracoes" });
    expect(requisicoes.length).toBeLessThanOrEqual(3);
  });

  it("erro da API vira falha com o código HTTP, sem texto", async () => {
    const { client } = clienteRoteirizado([{ corpo: { type: "error", error: { type: "api_error", message: "x" } }, status: 500 }]);
    const r = await criarModeloIA({ client }).conversar(pedidoBase([]));
    expect(r).toEqual({ falhou: true, motivo: "erro_api_500", texto: "" });
  });

  it("sem a chave da Anthropic: falha limpa, sem chamar nada", async () => {
    const r = await criarModeloIA({ client: null }).conversar(pedidoBase([]));
    expect(r).toEqual({ falhou: true, motivo: "sem_chave", texto: "" });
  });

  it("o histórico sempre começa pela família e termina com a mensagem nova", () => {
    const m = montarMensagens(
      pedidoBase([], {
        historico: [
          { papel: "assistant", texto: "Mensagem solta da Isadora" },
          { papel: "user", texto: "Oi" },
          { papel: "user", texto: "tem alguém aí?" },
          { papel: "assistant", texto: "Oi!" },
          { papel: "user", texto: "mensagem nova que já é a entrada" },
        ],
      }),
    );
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
    expect(m[0]!.content).toBe("Oi\n\ntem alguém aí?");
    // a fala solta da Kraamzorg que abria a conversa não some: vai no contexto da mensagem nova
    const ultima = m.at(-1)!.content as { text: string }[];
    expect(ultima[0]!.text).toContain("Mensagem solta da Isadora");
    expect(ultima[0]!.text).toContain("data_hora: terça");
    // a fala da família sem resposta que estava no fim do histórico vai junto da mensagem nova, no mesmo bloco
    expect(ultima[1]!.text).toContain("mensagem nova que já é a entrada");
    expect(ultima[1]!.text.endsWith("Estou com 30 semanas")).toBe(true);
    expect(m.filter((x) => x.role === "user")).toHaveLength(2);
  });

  it("o aviso do sistema da segunda chance vai em bloco próprio, fora da fala da família", () => {
    const m = montarMensagens(pedidoBase([], { avisoDoSistema: "[Aviso do sistema: responda.]" }));
    const ultima = m.at(-1)!.content as { text: string }[];
    expect(ultima.at(-1)!.text).toBe("[Aviso do sistema: responda.]");
    expect(ultima.at(-2)!.text.endsWith("Estou com 30 semanas")).toBe(true);
  });
});

describe("estruturado (classificadores)", () => {
  const esquema = { type: "object", properties: { x: { type: "string" } }, required: ["x"], additionalProperties: false };

  it("usa saída estruturada e esforço baixo, sem tool_choice, temperature nem thinking", async () => {
    const { client, requisicoes } = clienteRoteirizado([{ corpo: resposta([{ type: "text", text: '{"x":"a"}' }], "end_turn") }]);
    const r = await criarModeloIA({ client }).estruturado({ prompt: "classifique", esquema, esforco: "low", maxTokens: 4096 });
    expect(r).toEqual({ ok: true, texto: '{"x":"a"}' });
    const corpo = requisicoes[0]!.corpo;
    expect(corpo.output_config).toEqual({ effort: "low", format: { type: "json_schema", schema: esquema } });
    for (const proibido of ["tool_choice", "temperature", "top_p", "thinking"]) expect(corpo).not.toHaveProperty(proibido);
    expect(corpo.messages).toEqual([{ role: "user", content: "classifique" }]);
  });

  it("refusal é recusa; erro de rede e corte por tamanho são falha", async () => {
    const recusa = clienteRoteirizado([{ corpo: resposta([{ type: "text", text: "" }], "refusal") }]);
    expect(await criarModeloIA({ client: recusa.client }).estruturado({ prompt: "p", esquema, esforco: "low", maxTokens: 10 })).toEqual({
      ok: false,
      motivo: "recusa",
    });
    const corte = clienteRoteirizado([{ corpo: resposta([{ type: "text", text: '{"x":' }], "max_tokens") }]);
    expect(await criarModeloIA({ client: corte.client }).estruturado({ prompt: "p", esquema, esforco: "low", maxTokens: 10 })).toMatchObject({
      ok: false,
      motivo: "falha",
    });
    // [revisão 2, achado 8] o sinal do prazo corta a chamada: sem folga, nada chega à API
    const cortado = clienteRoteirizado([{ corpo: resposta([{ type: "text", text: "Oi" }], "end_turn") }]);
    const sinalCortado = AbortSignal.abort();
    expect(await criarModeloIA({ client: cortado.client }).estruturado({ prompt: "p", esquema, esforco: "low", maxTokens: 10, sinal: sinalCortado })).toMatchObject({
      ok: false,
      motivo: "falha",
    });
    expect(cortado.requisicoes).toHaveLength(0);
    const erro = clienteRoteirizado([{ corpo: { type: "error", error: { type: "api_error", message: "x" } }, status: 529 }]);
    expect(await criarModeloIA({ client: erro.client }).estruturado({ prompt: "p", esquema, esforco: "low", maxTokens: 10 })).toMatchObject({
      ok: false,
      motivo: "falha",
      erro: "erro_api_529",
    });
  });

  it("sem a chave: falha com o motivo sem_chave", async () => {
    expect(await criarModeloIA({ client: null }).estruturado({ prompt: "p", esquema, esforco: "low", maxTokens: 10 })).toEqual({
      ok: false,
      motivo: "falha",
      erro: "sem_chave",
    });
  });
});
