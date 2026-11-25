import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { chamarClaude, clienteClaude, textoDaResposta } from "@/lib/integracoes/claude";
import { CATALOGO } from "./catalogo";
import type {
  EscolhaDoModelo,
  ModeloCopiloto,
  UsoDeTokens,
} from "./orquestrador";

/**
 * O modelo do copiloto (P48): Claude, chamado só no servidor. Desligado
 * quando falta ANTHROPIC_API_KEY: `modeloCopilotoDoAmbiente()` devolve null e
 * a tela diz isso com calma. As instruções moram em src/modules/copiloto/prompts/
 * (mudança de texto passa pela mesma aprovação dos textos da Isadora). O modelo
 * só escolhe entre as funções do catálogo e escreve uma frase sobre fatos já
 * calculados. Nenhum dado de família vai ao modelo: só a pergunta, a data de
 * hoje e os números agregados.
 */

const PASTA_PROMPTS = path.join(
  process.cwd(),
  "src",
  "modules",
  "copiloto",
  "prompts",
);

const usoDe = (r: BetaMessage): UsoDeTokens => ({
  entrada: r.usage.input_tokens ?? 0,
  saida: r.usage.output_tokens ?? 0,
});

export function criarModeloClaude(
  cliente: Anthropic,
  lerPrompt: (arquivo: string) => Promise<string> = (arquivo) =>
    readFile(path.join(PASTA_PROMPTS, arquivo), "utf8"),
): ModeloCopiloto {
  async function chamar(
    pedido: Parameters<typeof chamarClaude>[1],
  ): Promise<BetaMessage> {
    const resposta = await chamarClaude(cliente, pedido, 45_000);
    if (!resposta) throw new Error("copiloto: o modelo recusou a pergunta");
    return resposta;
  }

  return {
    async escolher({ pergunta, hoje }): Promise<EscolhaDoModelo> {
      const r = await chamar({
        system: await lerPrompt("copiloto-sistema.md"),
        messages: [
          { role: "user", content: `Hoje é ${hoje}.\n\nPergunta: ${pergunta}` },
        ],
        tools: Object.values(CATALOGO).map((f) => ({
          name: f.nome,
          description: f.descricao,
          input_schema: f.parametrosJson as Anthropic.Beta.Messages.BetaTool.InputSchema,
        })),
        tool_choice: { type: "auto", disable_parallel_tool_use: true },
      });
      const uso = usoDe(r);
      const chamada = r.content.find((bloco) => bloco.type === "tool_use");
      if (chamada && chamada.type === "tool_use") {
        return {
          tipo: "ferramenta",
          ferramenta: chamada.name,
          parametros: chamada.input ?? {},
          uso,
        };
      }
      return {
        tipo: "recusa",
        motivo: textoDaResposta(r.content).slice(0, 200),
        uso,
      };
    },

    async redigir({ pergunta, hoje, fatos }) {
      const r = await chamar({
        system: await lerPrompt("copiloto-resposta.md"),
        messages: [
          {
            role: "user",
            content: `Hoje é ${hoje}.\n\nPergunta: ${pergunta}\n\nFatos:\n${fatos.map((f) => `- ${f}`).join("\n")}`,
          },
        ],
      });
      return { texto: textoDaResposta(r.content), uso: usoDe(r) };
    },
  };
}

export function modeloCopilotoDoAmbiente(): ModeloCopiloto | null {
  const cliente = clienteClaude();
  return cliente ? criarModeloClaude(cliente) : null;
}
