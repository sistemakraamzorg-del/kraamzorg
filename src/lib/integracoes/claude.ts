import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaContentBlock,
  BetaMessage,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";

/**
 * Cliente do Claude para as funções de IA fora da Isadora: resumo e extração
 * da sessão de venda e o Copiloto. Só no servidor, com a mesma chave da
 * Isadora (`ANTHROPIC_API_KEY`). Sem a chave, quem chama fica desligado e a
 * tela diz isso com calma.
 *
 * Com `fallbacks: "default"`, se o modelo recusar o pedido por uma regra de
 * segurança, a própria API tenta de novo num modelo reserva na mesma chamada.
 */
export const MODELO_CLAUDE = "claude-opus-5-5";
const BETA_RESERVA = "server-side-fallback-2026-07-01";

export function clienteClaude(fetchImpl?: typeof fetch): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return null;
  return new Anthropic({ maxRetries: 2, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
}

export type PedidoClaude = Omit<
  Anthropic.Beta.Messages.MessageCreateParamsNonStreaming,
  "model" | "betas" | "fallbacks" | "max_tokens"
> & { max_tokens?: number };

/** Uma chamada ao Claude. Devolve null quando a cadeia inteira recusa. */
export async function chamarClaude(
  cliente: Anthropic,
  pedido: PedidoClaude,
  timeoutMs = 90_000,
): Promise<BetaMessage | null> {
  const resposta = await cliente.beta.messages.create(
    {
      max_tokens: 16_000,
      ...pedido,
      model: MODELO_CLAUDE,
      betas: [BETA_RESERVA],
      fallbacks: "default",
    },
    { timeout: timeoutMs },
  );
  return resposta.stop_reason === "refusal" ? null : resposta;
}

export function textoDaResposta(conteudo: BetaContentBlock[]): string {
  return conteudo
    .flatMap((bloco) => (bloco.type === "text" ? [bloco.text] : []))
    .join("")
    .trim();
}
