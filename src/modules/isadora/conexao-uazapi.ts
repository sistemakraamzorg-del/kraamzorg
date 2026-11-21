/* eslint-disable @typescript-eslint/no-explicit-any -- resposta da UAZAPI sem tipo publicado; cada campo é conferido na leitura */
import "server-only";
import { configUazapiDoAmbiente, type ConfigUazapi } from "@/lib/messaging/uazapi";

/**
 * [v4.9] Conexão do número da Isadora com a UAZAPI, pela tela de Configurações
 * (PRD 11.15, D-31). Só no servidor: o token da instância (UAZAPI_TOKEN) nunca
 * vai ao navegador, e o que volta para a tela é só estado, QR code, número e a
 * situação do webhook.
 *
 * Endpoints do uazapiGO v2 (cabeçalho `token`): GET /instance/status,
 * POST /instance/connect (sem `phone` devolve QR code), POST /instance/disconnect,
 * GET e POST /webhook. A documentação diverge sobre o formato da resposta do
 * connect, então a leitura aceita os dois formatos.
 */

export type EstadoInstancia = "conectado" | "conectando" | "desconectado" | "hibernado" | "desconhecido";

export interface WebhookInstancia {
  url: string;
  ativo: boolean;
  /** health.status da UAZAPI: ok, slow, very_slow, failing, disabled, unknown. */
  saude: string | null;
  /** O webhook aponta para a rota da Isadora neste app. */
  doApp: boolean;
}

export interface SituacaoConexao {
  ok: true;
  estado: EstadoInstancia;
  /** data:image/png;base64,... enquanto conectando. */
  qrcode: string | null;
  numero: string | null;
  perfil: string | null;
  webhook: WebhookInstancia | null;
}

export interface FalhaConexao {
  ok: false;
  erro: "nao_configurada" | "indisponivel" | "recusada";
  /** Status HTTP da UAZAPI, quando houve resposta. Nunca o corpo. */
  http?: number;
}

export type ResultadoConexao = SituacaoConexao | FalhaConexao;

export const CAMINHO_WEBHOOK_ISADORA = "/api/webhooks/uazapi";
const PRAZO_MS = 15_000;

type Resposta = { ok: true; corpo: any } | FalhaConexao;

async function chamar(
  config: ConfigUazapi,
  caminho: string,
  metodo: "GET" | "POST",
  corpo?: unknown,
): Promise<Resposta> {
  const buscar = config.fetchImpl ?? fetch;
  let r: Response;
  try {
    r = await buscar(`${config.baseUrl}${caminho}`, {
      method: metodo,
      headers: { "content-type": "application/json", token: config.token },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      cache: "no-store",
      signal: AbortSignal.timeout(PRAZO_MS),
    });
  } catch {
    return { ok: false, erro: "indisponivel" };
  }
  if (!r.ok) return { ok: false, erro: "recusada", http: r.status };
  return { ok: true, corpo: await r.json().catch(() => ({})) };
}

const ESTADOS: Record<string, EstadoInstancia> = {
  connected: "conectado",
  connecting: "conectando",
  disconnected: "desconectado",
  hibernated: "hibernado",
};

/** Só aceita imagem em base64; qualquer outra coisa vira null. */
function lerQrcode(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.length < 32) return null;
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(valor);
  if (m) return valor;
  return /^[A-Za-z0-9+/=]+$/.test(valor) ? `data:image/png;base64,${valor}` : null;
}

function lerNumero(jid: unknown): string | null {
  const bruto =
    typeof jid === "string" ? jid : jid && typeof jid === "object" ? (jid as any).user : null;
  if (typeof bruto !== "string") return null;
  const digitos = bruto.split(/[@:]/)[0]!.replace(/\D/g, "");
  return digitos ? `+${digitos}` : null;
}

export function lerSituacao(corpo: any): Omit<SituacaoConexao, "webhook"> {
  const inst = corpo?.instance ?? {};
  const st = corpo?.status && typeof corpo.status === "object" ? corpo.status : {};
  let estado = ESTADOS[String(inst.status ?? "")] ?? "desconhecido";
  if (estado === "desconhecido" && typeof st.connected === "boolean") {
    estado = st.connected && st.loggedIn !== false ? "conectado" : "desconectado";
  }
  return {
    ok: true,
    estado,
    qrcode: estado === "conectando" ? lerQrcode(inst.qrcode ?? corpo?.qrcode) : null,
    numero: lerNumero(st.jid ?? corpo?.jid ?? inst.owner),
    perfil: typeof inst.profileName === "string" && inst.profileName ? inst.profileName : null,
  };
}

export function lerWebhook(corpo: unknown): WebhookInstancia | null {
  const lista = Array.isArray(corpo) ? corpo : [];
  const doApp = lista.find((w) => typeof w?.url === "string" && w.url.endsWith(CAMINHO_WEBHOOK_ISADORA));
  const w = doApp ?? lista.find((x) => typeof x?.url === "string");
  if (!w) return null;
  return {
    url: w.url,
    ativo: w.enabled !== false,
    saude: typeof w.health?.status === "string" ? w.health.status : null,
    doApp: !!doApp,
  };
}

async function situacao(config: ConfigUazapi): Promise<ResultadoConexao> {
  const [st, wh] = await Promise.all([
    chamar(config, "/instance/status", "GET"),
    chamar(config, "/webhook", "GET"),
  ]);
  if (!st.ok) return st;
  return { ...lerSituacao(st.corpo), webhook: wh.ok ? lerWebhook(wh.corpo) : null };
}

export async function situacaoConexao(config = configUazapiDoAmbiente()): Promise<ResultadoConexao> {
  if (!config) return { ok: false, erro: "nao_configurada" };
  return situacao(config);
}

/** Pede o QR code. Já conectada ou já conectando, só devolve a situação. */
export async function conectarInstancia(config = configUazapiDoAmbiente()): Promise<ResultadoConexao> {
  if (!config) return { ok: false, erro: "nao_configurada" };
  const atual = await situacao(config);
  if (!atual.ok || atual.estado === "conectado" || (atual.estado === "conectando" && atual.qrcode)) {
    return atual;
  }
  const r = await chamar(config, "/instance/connect", "POST", {});
  // 409: a UAZAPI já tem um pareamento em andamento; a situação traz o QR dele.
  if (!r.ok && r.http !== 409) return r;
  return situacao(config);
}

export async function desconectarInstancia(config = configUazapiDoAmbiente()): Promise<ResultadoConexao> {
  if (!config) return { ok: false, erro: "nao_configurada" };
  const r = await chamar(config, "/instance/disconnect", "POST");
  if (!r.ok) return r;
  return situacao(config);
}

/**
 * Aponta o webhook da instância para a rota da Isadora deste app (modo simples:
 * um webhook por instância, criado ou trocado). Só o evento `messages`; nada é
 * excluído, porque a mensagem que a equipe digita no aparelho também precisa
 * chegar (o eco do próprio envio é reconhecido pelo track_source).
 */
export async function ligarWebhookIsadora(
  urlDoApp: string,
  config = configUazapiDoAmbiente(),
): Promise<ResultadoConexao> {
  if (!config) return { ok: false, erro: "nao_configurada" };
  const r = await chamar(config, "/webhook", "POST", {
    enabled: true,
    url: `${urlDoApp.replace(/\/+$/, "")}${CAMINHO_WEBHOOK_ISADORA}`,
    events: ["messages"],
    excludeMessages: [],
    addUrlEvents: false,
    addUrlTypesMessages: false,
  });
  if (!r.ok) return r;
  return situacao(config);
}
