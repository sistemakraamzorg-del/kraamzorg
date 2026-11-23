import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { extrairPrompt } from "../../../../n8n/src/lib/prompts.mjs";
import type { Estado, GeradorTexto } from "./tipos";
import { texto } from "./tipos";

/**
 * [R7 proativos] Texto dos proativos pela API oficial da Anthropic (PRD D-31,
 * 11.15). O prompt é o de sempre (`n8n/prompts/isadora-followup.md`, aprovação
 * do Leonardo); o modelo só reescreve o texto-base aprovado, e o resultado
 * passa pelo mesmo validador do n8n antes de sair.
 *
 * Regras da API que esta peça cumpre: sem temperature nem top_p; sem
 * `thinking` (no Sonnet 5.5 o raciocínio é sempre ligado e conta no
 * max_tokens, por isso a folga); profundidade por `output_config.effort`
 * (baixa: é reescrita curta); saída estruturada por `output_config.format`;
 * sem `tool_choice`. `stop_reason: "refusal"` é falha: nada sai, e o banco
 * tenta de novo uma vez e depois abre tarefa para o comercial (proativo nunca
 * vira transferência).
 */

export const MODELO_PROATIVOS = "claude-sonnet-5-5";

/** Folga para o raciocínio do modelo mais o texto (duas ou três frases). */
const MAX_TOKENS = 8000;

const ESQUEMA_TEXTO = {
  type: "object",
  properties: { texto: { type: "string" } },
  required: ["texto"],
  additionalProperties: false,
} as const;

export type ClienteClaude = Pick<Anthropic, "messages">;

/** Uma chamada pendurada não pode comer a rodada inteira: prazo curto e uma nova tentativa só. */
const PRAZO_CLAUDE_MS = 45_000;
const TENTATIVAS_CLAUDE = 1;

let clienteUnico: ClienteClaude | null = null;

function cliente(): ClienteClaude {
  // ANTHROPIC_API_KEY só no servidor; o SDK lê da variável de ambiente.
  clienteUnico ??= new Anthropic({ timeout: PRAZO_CLAUDE_MS, maxRetries: TENTATIVAS_CLAUDE });
  return clienteUnico;
}

export function criarGeradorClaude(opcoes: { cliente?: ClienteClaude; modelo?: string } = {}): GeradorTexto {
  return async (prompt) => {
    try {
      const resposta = await (opcoes.cliente ?? cliente()).messages.create({
        model: opcoes.modelo ?? MODELO_PROATIVOS,
        max_tokens: MAX_TOKENS,
        output_config: { effort: "low", format: { type: "json_schema", schema: ESQUEMA_TEXTO } },
        messages: [{ role: "user", content: prompt }],
      });
      if (resposta.stop_reason === "refusal") return { texto: null, motivo: "recusa" };
      if (resposta.stop_reason !== "end_turn") return { texto: null, motivo: "geracao_falhou" };
      const bloco = resposta.content.find((b) => b.type === "text");
      if (!bloco || bloco.type !== "text") return { texto: null, motivo: "geracao_falhou" };
      const objeto: unknown = JSON.parse(bloco.text);
      const dito = objeto && typeof objeto === "object" ? (objeto as { texto?: unknown }).texto : undefined;
      return typeof dito === "string" ? { texto: dito } : { texto: null, motivo: "geracao_falhou" };
    } catch {
      return { texto: null, motivo: "geracao_falhou" };
    }
  };
}

/** Os validadores do n8n leem a resposta no formato de chat da OpenAI; o texto do Claude entra no mesmo formato. */
export function comoRespostaDoModelo(resultado: { texto: string | null }): Estado {
  return resultado.texto === null
    ? { error: "geracao_falhou" }
    : { choices: [{ message: { content: JSON.stringify({ texto: resultado.texto }) } }] };
}

const VARIAVEIS = ["texto_base", "nome", "data_hora", "ultimas_mensagens", "tempo_sem_resposta"] as const;

/** Troca `{{variavel}}` do prompt pelos dados do item. Variável sem dado vira vazio. */
export function preencherPrompt(modelo: string, estado: Estado): string {
  const valores: Record<(typeof VARIAVEIS)[number], string> = {
    texto_base: texto(estado.texto_base),
    nome: texto(estado.nome),
    data_hora: texto(estado.data_hora),
    ultimas_mensagens: texto(estado.ultimas_mensagens_texto),
    tempo_sem_resposta: texto(estado.tempo_sem_resposta),
  };
  return modelo.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_inteiro, nome: string) =>
    (VARIAVEIS as readonly string[]).includes(nome) ? valores[nome as (typeof VARIAVEIS)[number]] : "",
  );
}

/** Lê o prompt de follow-up do repositório (entre as marcas de início e fim). */
export async function carregarPromptFollowup(raiz: string = process.cwd()): Promise<string> {
  const arquivo = path.join(raiz, "n8n/prompts/isadora-followup.md");
  return extrairPrompt(await readFile(arquivo, "utf8"), arquivo);
}
