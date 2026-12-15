import "server-only";
import type { EnvioWhatsApp, MidiaBaixada, ResultadoEnvio } from "./contratos";
import { configWhisperDoAmbiente, transcreverComWhisper, type ConfigWhisper } from "./transcricao-cloudflare";

/**
 * [v4.9] Envio e leitura pela UAZAPI, só no servidor (PRD D-31, D-33, 11.15).
 *
 * - `/message/presence` (`composing`) e `/send/text` com `delay`, para a família ver
 *   "digitando" pelo tempo pedido, e
 *   `track_source` próprio (`kraamzorg-isadora`), que `extrair-dados.js` reconhece
 *   como eco do próprio envio;
 * - `/send/media` para a apresentação em PDF;
 * - `/message/download` com `transcribe` para o áudio recebido; [R9] com
 *   `return_base64` para baixar a imagem (contexto da Isadora) e o áudio que o
 *   Whisper da Cloudflare transcreve.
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
// A presença volta na hora (a UAZAPI cuida dela em segundo plano).
const PRAZO_PRESENCA_MS = 5_000;
// ponytail: o PDF é baixado pela própria UAZAPI (`file: url`), então leva mais tempo que
// uma mensagem de texto. Subir isso a 45 s é o ajuste até o PDF ficar no storage do app.
const PRAZO_DOCUMENTO_MS = 45_000;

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
  base64Data?: string;
  mimetype?: string;
}

async function postar(
  config: ConfigUazapiIsadora | null,
  caminho: string,
  corpo: Record<string, unknown>,
  prazoMs: number = PRAZO_MS,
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
      signal: AbortSignal.timeout(prazoMs),
    });
  } catch {
    return { ok: false, erro: "uazapi_sem_resposta" };
  }
  if (!resposta.ok) return { ok: false, erro: `uazapi_http_${resposta.status}` };
  const lido = (await resposta.json().catch(() => null)) as RespostaUazapi | null;
  return { ok: true, corpo: lido ?? {} };
}

// A presença é cortesia (o texto sai sem ela), mas a recusa fica no log, no formato do
// motor (sem número nem texto), para o "digitando" que some não passar em silêncio.
function avisarSeFalhou(caminho: string, r: Awaited<ReturnType<typeof postar>>): void {
  if (!r.ok) console.info(JSON.stringify({ modulo: "isadora", evento: "presenca_falhou", caminho, erro: r.erro }));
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
    whisper: ConfigWhisper | null;
  }>,
): EnvioWhatsApp {
  const whisper = () =>
    sobrescrita && "whisper" in sobrescrita ? (sobrescrita.whisper ?? null) : configWhisperDoAmbiente();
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
        // O "digitando" não apareceu no celular nem com `delay` nem com `composing` (teste
        // de 12/12). Pela documentação da UAZAPI, a instância nasce `unavailable` e o
        // "digitando" só circula com a conta online: a instância fica online antes e volta
        // a offline no fim da resposta (`ficarOffline`, chamado por executarPlano). As duas
        // presenças vão juntas, para a espera não somar; a `composing` some quando o texto
        // sai. A rota de captura de homologação não tem presença: no envio simulado, só o
        // texto. Se a presença falhar, o texto sai mesmo assim.
        const config = envio();
        if (config && !config.simulado) {
          const [online, digitando] = await Promise.all([
            postar(config, "/instance/presence", { presence: "available" }, PRAZO_PRESENCA_MS),
            postar(config, "/message/presence", { number: numero, presence: "composing", delay: corpo.delay }, PRAZO_PRESENCA_MS),
          ]);
          avisarSeFalhou("/instance/presence", online);
          avisarSeFalhou("/message/presence", digitando);
        }
      }
      return resultado(await postar(envio(), "/send/text", corpo));
    },

    // Online, o celular do número pode parar de tocar as notificações, como com o
    // WhatsApp Web aberto (doc da UAZAPI): online só enquanto a Isadora digita.
    async ficarOffline() {
      const config = envio();
      if (!config || config.simulado) return;
      avisarSeFalhou("/instance/presence", await postar(config, "/instance/presence", { presence: "unavailable" }, PRAZO_PRESENCA_MS));
    },

    async documento(numero, url, nomeArquivo) {
      // Sem link http(s) a UAZAPI não tem o que baixar: falha aqui, sem chamar a API.
      if (!/^https?:\/\//.test(url)) return { ok: false, erro: "documento_url_invalida" };
      return resultado(
        await postar(
          envio(),
          "/send/media",
          {
            number: numero,
            type: "document",
            file: url,
            docName: nomeArquivo,
            track_source: TRACK_SOURCE_ISADORA,
          },
          PRAZO_DOCUMENTO_MS,
        ),
      );
    },

    async baixarMidia(messageId, opcoes) {
      const r = await postar(transcricao(), "/message/download", {
        id: messageId,
        return_base64: true,
        // Sem link: a UAZAPI deixaria o arquivo numa URL pública dela por 2 dias (C-59).
        return_link: false,
        generate_mp3: opcoes?.mp3 === true,
        transcribe: false,
      });
      if (!r.ok) return null;
      const base64 = typeof r.corpo.base64Data === "string" ? r.corpo.base64Data.replace(/^data:[^,]*,/, "") : "";
      const tipo = typeof r.corpo.mimetype === "string" ? r.corpo.mimetype.split(";")[0]!.trim().toLowerCase() : "";
      return base64 && tipo ? ({ base64, mimetype: tipo } satisfies MidiaBaixada) : null;
    },

    async transcreverAudio(messageId) {
      // [R9, D-36] Com a Cloudflare configurada, o Whisper dela transcreve; sem
      // ela, a transcrição da própria UAZAPI, como antes.
      // A captura de homologação não devolve o arquivo: aí vale a transcrição simulada.
      const cf = transcricao()?.simulado ? null : whisper();
      if (cf) {
        const midia = await this.baixarMidia(messageId, { mp3: true });
        if (!midia) return { texto: null };
        return { texto: await transcreverComWhisper(midia.base64, cf) };
      }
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
