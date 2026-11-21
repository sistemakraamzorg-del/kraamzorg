import "server-only";
import type { EnvioWhatsApp, ResultadoEnvio } from "./contratos";

/**
 * [v4.9] Envio e leitura pela UAZAPI, só no servidor (PRD D-31, D-33, 11.15).
 *
 * - `/send/text` com `delay` (a UAZAPI mostra "digitando" pelo tempo pedido) e
 *   `track_source` próprio (`kraamzorg-isadora`), que `extrair-dados.js` reconhece
 *   como eco do próprio envio;
 * - `/send/media` para a apresentação em PDF;
 * - `/message/download` com `transcribe` para o áudio recebido.
 *
 * UAZAPI_BASE_URL e UAZAPI_TOKEN só existem no servidor. Em homologação, com
 * UAZAPI_ENVIO_SIMULADO ligado, o envio vai para a rota de captura do app
 * (UAZAPI_URL_CAPTURA, `/api/teste/uazapi`), sem token, como o n8n faz com
 * `envioSimulado`; UAZAPI_TRANSCRICAO_SIMULADA faz o mesmo com a transcrição.
 * Fora de homologação a simulação não vale: o envio falha, nunca captura em
 * silêncio nem fala com a UAZAPI de verdade por engano.
 */

export const TRACK_SOURCE_ISADORA = "kraamzorg-isadora";

const PRAZO_MS = 15_000;

export interface ConfigUazapiIsadora {
  baseUrl: string;
  token: string | null;
  simulado: boolean;
  fetchImpl?: typeof fetch;
}

function ligado(nome: string): boolean {
  return process.env[nome] === "true";
}

// Mesmo sinal de ambiente da rota de captura (src/app/api/teste/uazapi/_lib/guarda.ts).
function emHomologacao(): boolean {
  return (
    process.env.NEXT_PUBLIC_APP_ENV === "homologacao" &&
    process.env.VERCEL_ENV !== "production"
  );
}

/**
 * Configuração de um caminho: o simulado (captura) ou o real. `null` quando não
 * dá para enviar (sem variáveis, ou simulação fora de homologação).
 */
export function configUazapiDoAmbiente(
  simulacao: "envio" | "transcricao",
): ConfigUazapiIsadora | null {
  const pedido = ligado(
    simulacao === "envio"
      ? "UAZAPI_ENVIO_SIMULADO"
      : "UAZAPI_TRANSCRICAO_SIMULADA",
  );
  if (pedido) {
    const captura = process.env.UAZAPI_URL_CAPTURA;
    if (!emHomologacao() || !captura) return null;
    return { baseUrl: captura.replace(/\/+$/, ""), token: null, simulado: true };
  }
  const baseUrl = process.env.UAZAPI_BASE_URL;
  const token = process.env.UAZAPI_TOKEN;
  if (!baseUrl || !token) return null;
  return { baseUrl: baseUrl.replace(/\/+$/, ""), token, simulado: false };
}

interface RespostaUazapi {
  id?: string;
  messageid?: string;
  key?: { id?: string };
  transcription?: string;
  transcricao?: string;
  text?: string;
}

async function postar(
  config: ConfigUazapiIsadora | null,
  caminho: string,
  corpo: Record<string, unknown>,
): Promise<{ ok: true; corpo: RespostaUazapi } | { ok: false; erro: string }> {
  if (!config) return { ok: false, erro: "uazapi_nao_configurada" };
  const buscar = config.fetchImpl ?? fetch;
  const cabecalhos: Record<string, string> = {
    "content-type": "application/json",
  };
  if (config.token) cabecalhos.token = config.token;
  let resposta: Response;
  try {
    resposta = await buscar(`${config.baseUrl}${caminho}`, {
      method: "POST",
      headers: cabecalhos,
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(PRAZO_MS),
    });
  } catch {
    return { ok: false, erro: "uazapi_sem_resposta" };
  }
  if (!resposta.ok) return { ok: false, erro: `uazapi_http_${resposta.status}` };
  const lido = (await resposta.json().catch(() => null)) as RespostaUazapi | null;
  return { ok: true, corpo: lido ?? {} };
}

function resultado(
  r: Awaited<ReturnType<typeof postar>>,
): ResultadoEnvio {
  if (!r.ok) return { ok: false, erro: r.erro };
  return {
    ok: true,
    messageId: r.corpo.messageid ?? r.corpo.id ?? r.corpo.key?.id,
  };
}

export function envioWhatsApp(
  sobrescrita?: Partial<{
    envio: ConfigUazapiIsadora | null;
    transcricao: ConfigUazapiIsadora | null;
  }>,
): EnvioWhatsApp {
  const envio = () =>
    sobrescrita && "envio" in sobrescrita
      ? (sobrescrita.envio ?? null)
      : configUazapiDoAmbiente("envio");
  const transcricao = () =>
    sobrescrita && "transcricao" in sobrescrita
      ? (sobrescrita.transcricao ?? null)
      : configUazapiDoAmbiente("transcricao");

  return {
    async texto(numero, texto, opcoes) {
      const corpo: Record<string, unknown> = {
        number: numero,
        text: texto,
        track_source: TRACK_SOURCE_ISADORA,
      };
      if (opcoes?.digitandoMs && opcoes.digitandoMs > 0) {
        corpo.delay = Math.round(opcoes.digitandoMs);
      }
      return resultado(await postar(envio(), "/send/text", corpo));
    },

    async documento(numero, url, nomeArquivo) {
      return resultado(
        await postar(envio(), "/send/media", {
          number: numero,
          type: "document",
          file: url,
          docName: nomeArquivo,
          track_source: TRACK_SOURCE_ISADORA,
        }),
      );
    },

    async transcreverAudio(messageId) {
      const r = await postar(transcricao(), "/message/download", {
        id: messageId,
        transcribe: true,
        return_base64: false,
        return_link: false,
      });
      if (!r.ok) return { texto: null };
      const texto = r.corpo.transcription ?? r.corpo.transcricao ?? r.corpo.text;
      return { texto: typeof texto === "string" && texto.trim() ? texto.trim() : null };
    },
  };
}
