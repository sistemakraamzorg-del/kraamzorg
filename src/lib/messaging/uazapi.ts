import { ErroMensageiro } from "./erros";
import type {
  Mensageiro,
  PedidoEnvio,
  ResultadoEnvio,
  VerificadorFreio,
} from "./tipos";

/**
 * Canal `uazapi` (PRD 4.1 D-08, 1966 e 2115; P18 item 1): só para conversa
 * já iniciada pela família (checado por `pode_enviar_mensagem`, que é a
 * mesma regra da UAZAPI) e para os grupos internos da equipe (23.3), que
 * nunca passam pelo freio (categoria "interna" sempre executa, 8.2).
 * `track_source: "kraamzorg-app"` identifica que a mensagem saiu do app,
 * não do fluxo n8n da Isadora (que usa "kraamzorg-agente", PRD 2115).
 *
 * Configuração só por variável de ambiente (nunca no código): URL base em
 * `UAZAPI_BASE_URL`, token do cabeçalho `token` em `UAZAPI_TOKEN`. Faltando
 * uma das duas, `enviar` devolve `{ ok: false }` em vez de lançar: uma
 * tarefa sem canal configurado não pode derrubar a tela de tarefas.
 */
export interface ConfigUazapi {
  baseUrl: string;
  token: string;
  /** Injeção para teste; padrão é o `fetch` global. */
  fetchImpl?: typeof fetch;
}

// Subir um arquivo leva mais que um texto; o texto segue sem prazo, como antes.
const PRAZO_MIDIA_MS = 45_000;

/**
 * [R11, D-41] Corpo do `/send/media` para a mídia da equipe. O `file` vai em
 * base64 puro, como o cartão do R8. ponytail: se a UAZAPI recusar o base64
 * puro (T-23), o formato `data:<mimetype>;base64,` se troca só aqui.
 */
function corpoDaMidia(pedido: PedidoEnvio): Record<string, unknown> {
  const m = pedido.midia!;
  return {
    number: pedido.telefoneOuJid,
    type: m.tipo,
    file: m.base64,
    mimetype: m.mimetype,
    ...(pedido.texto ? { text: pedido.texto } : {}),
    ...(m.tipo === "document" && m.nomeArquivo
      ? { docName: m.nomeArquivo }
      : {}),
    track_source: "kraamzorg-app",
  };
}

export function configUazapiDoAmbiente(): ConfigUazapi | null {
  const baseUrl = process.env.UAZAPI_BASE_URL;
  const token = process.env.UAZAPI_TOKEN;
  if (!baseUrl || !token) return null;
  return { baseUrl: baseUrl.replace(/\/+$/, ""), token };
}

export function criarMensageiroUazapi(
  config: ConfigUazapi | null = configUazapiDoAmbiente(),
): Mensageiro {
  return {
    canal: "uazapi",

    async enviar(
      pedido: PedidoEnvio,
      verificar: VerificadorFreio,
    ): Promise<ResultadoEnvio> {
      if (!config) {
        return {
          ok: false,
          motivo:
            "A UAZAPI não está configurada neste ambiente (faltam UAZAPI_BASE_URL e UAZAPI_TOKEN).",
        };
      }

      if (pedido.destinatario === "familia") {
        const verificacao = await verificar({
          familiaId: pedido.familiaId,
          categoria: pedido.categoria,
          canal: "uazapi",
        });
        if (!verificacao.pode) {
          return { ok: false, motivo: verificacao.motivo };
        }
      }
      // destinatario "equipe" (grupo interno): categoria "interna", nunca
      // checa o freio (PRD 8.2: "interna" fala com a equipe mesmo com a
      // família em bloqueio_total ou encerrado_sensivel).

      const buscar = config.fetchImpl ?? fetch;
      let resposta: Response;
      try {
        // Imagem vai por /send/media com o texto como legenda (D-35).
        const [caminho, corpo] = pedido.midia
          ? ["/send/media", corpoDaMidia(pedido)]
          : pedido.imagemBase64
          ? [
              "/send/media",
              {
                number: pedido.telefoneOuJid,
                type: "image",
                file: pedido.imagemBase64,
                text: pedido.texto,
                track_source: "kraamzorg-app",
              },
            ]
          : [
              "/send/text",
              {
                number: pedido.telefoneOuJid,
                text: pedido.texto,
                track_source: "kraamzorg-app",
              },
            ];
        resposta = await buscar(`${config.baseUrl}${caminho}`, {
          method: "POST",
          headers: { "content-type": "application/json", token: config.token },
          body: JSON.stringify(corpo),
          ...(pedido.midia
            ? { signal: AbortSignal.timeout(PRAZO_MIDIA_MS) }
            : {}),
        });
      } catch {
        return {
          ok: false,
          motivo:
            "Não deu para falar com o WhatsApp agora. Tente de novo em instantes.",
        };
      }

      if (!resposta.ok) {
        return {
          ok: false,
          motivo: `A UAZAPI recusou o envio (HTTP ${resposta.status}).`,
        };
      }

      const corpo = (await resposta.json().catch(() => null)) as {
        id?: string;
        messageid?: string;
      } | null;

      return {
        ok: true,
        canal: "uazapi",
        modo: "enviado",
        texto: pedido.texto,
        // `messageid` primeiro: é o id que o webhook grava e que o
        // `/message/download` recebe (src/modules/isadora/uazapi.ts).
        idExterno: corpo?.messageid ?? corpo?.id,
      };
    },
  };
}

/** Erro explícito para quem tentar montar uma config inválida na mão. */
export function exigirConfigUazapi(config: ConfigUazapi | null): ConfigUazapi {
  if (!config) {
    throw new ErroMensageiro(
      "nao_configurado",
      "UAZAPI_BASE_URL e UAZAPI_TOKEN precisam estar definidos",
    );
  }
  return config;
}
