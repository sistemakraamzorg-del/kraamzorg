import "server-only";

/**
 * [R9, D-36] Transcrição do áudio da família pelo Whisper do Workers AI da
 * Cloudflare (`@cf/openai/whisper-large-v3-turbo`). A API da Anthropic não
 * recebe áudio: o texto transcrito é o que a Isadora lê.
 *
 * CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_AI_TOKEN (token com Workers AI) só no
 * servidor. Sem eles, `null`: quem chama usa a transcrição da própria UAZAPI.
 * Nunca lança e nunca registra o áudio nem o texto.
 */

const MODELO = "@cf/openai/whisper-large-v3-turbo";
const PRAZO_MS = 30_000;

export interface ConfigWhisper {
  contaId: string;
  token: string;
  fetchImpl?: typeof fetch;
}

export function configWhisperDoAmbiente(): ConfigWhisper | null {
  const contaId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_AI_TOKEN?.trim();
  if (!contaId || !token || !/^[a-f0-9]{32}$/i.test(contaId)) return null;
  return { contaId, token };
}

/** Texto transcrito, ou `null` se a Cloudflare recusou ou não respondeu. */
export async function transcreverComWhisper(
  audioBase64: string,
  config: ConfigWhisper,
): Promise<string | null> {
  const buscar = config.fetchImpl ?? fetch;
  try {
    const resposta = await buscar(
      `https://api.cloudflare.com/client/v4/accounts/${config.contaId}/ai/run/${MODELO}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ audio: audioBase64, language: "pt", vad_filter: true }),
        signal: AbortSignal.timeout(PRAZO_MS),
      },
    );
    if (!resposta.ok) return null;
    const corpo = (await resposta.json().catch(() => null)) as {
      success?: boolean;
      result?: { text?: unknown };
    } | null;
    const texto = corpo?.result?.text;
    return typeof texto === "string" && texto.trim() ? texto.trim() : null;
  } catch {
    return null;
  }
}
