import "server-only";
import { bancoAgente } from "./banco";
import { lerConfigMotor } from "./config";
import type { ResultadoEnvio } from "./contratos";
import { chamarNo } from "./no";
import { lerPodeEnviar, prepararEnvio, tempoDeDigitacao } from "./regras";
import type { ConfigMotor } from "./config";
import type { DepMotor } from "./tipos";
import { envioWhatsApp } from "./uazapi";

export interface EnvioDaIsadora {
  conversaId: string;
  jid: string;
  numero: string;
  texto: string;
  /** "resposta" (conversa) ou "conteudo"/"operacional" (proativos), como agente.pode_enviar. */
  tipo: "resposta" | "conteudo" | "operacional";
  handoffId?: string | null;
  pdf?: { url: string; nomeArquivo: string } | null;
  /**
   * [núcleo] Padrão verdadeiro. Quem fecha o envio por outra função do banco que já
   * grava a mensagem (`agente.registrar_followup`) passa falso, para a mensagem
   * não ser gravada duas vezes. A memória (`sincronizar_memoria`) sempre sai daqui.
   */
  registrarMensagem?: boolean;
  /** Telefone E.164, só para o registro da mensagem (a conversa já existe). */
  telefone?: string;
}

/**
 * [v4.9] Envia um texto da Isadora em mensagens curtas (D-33): até `max_blocos`
 * (parametro.agente_envio), uma ideia por mensagem, "digitando" proporcional ao
 * tamanho, pausa entre elas, a apresentação em PDF antes da mensagem que cita
 * valor. Reconsulta `agente.pode_enviar` IMEDIATAMENTE ANTES de cada mensagem
 * (uma sequência humanizada dura o bastante para alguém da equipe assumir no
 * meio) e registra o que de fato saiu (`registrar_mensagem`,
 * `sincronizar_memoria`). Usado pelo pipeline e pelos proativos.
 */

type DepEnvio = Pick<
  DepMotor,
  "banco" | "whatsapp" | "config" | "esperar" | "agora" | "log"
>;

export interface PlanoDeEnvio {
  silencio: boolean;
  temEnvio: boolean;
  faltouApresentacao: boolean;
  blocos: string[];
  envios: {
    tipo: "texto" | "documento";
    texto?: string;
    arquivo?: string;
    nome_arquivo?: string;
    delay_ms?: number;
  }[];
}

/** Quebra o texto em mensagens curtas e decide onde entra o PDF. Função pura. */
export function planejarEnvio(
  texto: string,
  pdf: Record<string, unknown>,
  config: ConfigMotor,
  agora: Date,
): PlanoDeEnvio {
  const preparo = prepararEnvio({
    texto,
    pdf,
    agora: agora.toISOString(),
    digitacao: {
      minimoMs: config.envio.digitacaoMinMs,
      maximoMs: config.envio.digitacaoMaxMs,
    },
    intervaloSegundos: 0,
    tamanhoAlvo: config.envio.tamanhoAlvo,
    maxBlocos: config.envio.maxBlocos,
  });
  return {
    silencio: preparo.silencio === true,
    temEnvio: preparo.tem_envio === true,
    faltouApresentacao: preparo.faltou_apresentacao === true,
    blocos: preparo.blocos,
    envios: preparo.envios as PlanoDeEnvio["envios"],
  };
}

export interface ResumoDoEnvio {
  resultados: ResultadoEnvio[];
  textosEnviados: string[];
  pdfSaiu: boolean;
  /** `pode_enviar` fechou no meio (ou um envio falhou): o resto não saiu. */
  interrompido: boolean;
  /**
   * Por que parou: "negado" é intencional (a equipe assumiu, pausa); "falhou" é a
   * UAZAPI que não entregou, e quem chama decide entre tentar de novo (nada saiu)
   * e avisar a equipe (saiu parte, reenviar duplicaria).
   */
  motivo: "negado" | "falhou" | null;
}

export async function executarPlano(
  dep: DepEnvio,
  plano: PlanoDeEnvio,
  envio: Omit<EnvioDaIsadora, "texto" | "pdf">,
): Promise<ResumoDoEnvio> {
  const resumo: ResumoDoEnvio = {
    resultados: [],
    textosEnviados: [],
    pdfSaiu: false,
    interrompido: false,
    motivo: null,
  };
  const registrar = envio.registrarMensagem !== false;

  for (let i = 0; i < plano.envios.length; i += 1) {
    const item = plano.envios[i]!;

    // Imediatamente antes de cada mensagem, não só da primeira.
    const pode = lerPodeEnviar(
      {},
      await chamarNo(dep.banco, "pode_enviar", [
        envio.conversaId,
        envio.tipo,
        envio.handoffId ?? null,
      ]),
    );
    if (pode.pode_enviar !== true) {
      resumo.resultados.push({
        ok: false,
        erro: `pode_enviar: ${pode.pode_enviar_motivo ?? "negado"}`,
      });
      resumo.interrompido = true;
      resumo.motivo = "negado";
      break;
    }

    let resultado: ResultadoEnvio;
    try {
      resultado =
        item.tipo === "documento"
          ? await dep.whatsapp.documento(envio.numero, item.arquivo ?? "", item.nome_arquivo ?? "")
          : await dep.whatsapp.texto(envio.numero, item.texto ?? "", {
              digitandoMs: item.delay_ms,
            });
    } catch {
      resultado = { ok: false, erro: "envio_lancou" };
    }
    resumo.resultados.push(resultado);
    if (!resultado.ok) {
      // A ordem da conversa importa: se uma mensagem não saiu, as seguintes não saem.
      dep.log("envio_falhou", { erro: resultado.erro });
      resumo.interrompido = true;
      resumo.motivo = "falhou";
      break;
    }

    if (registrar) {
      await chamarNo(dep.banco, "registrar_mensagem", [
        envio.jid,
        "saida",
        "ia",
        item.tipo === "documento" ? (item.nome_arquivo ?? "") : (item.texto ?? ""),
        item.tipo,
        resultado.messageId ?? null,
        null,
        envio.telefone || null,
        null,
        null,
      ]);
    }
    if (item.tipo === "documento") {
      resumo.pdfSaiu = true;
      await chamarNo(dep.banco, "registrar_marco", [envio.conversaId, "pdf_enviado", null]);
    } else {
      resumo.textosEnviados.push(item.texto ?? "");
    }

    if (i < plano.envios.length - 1) {
      await dep.esperar(
        tempoDeDigitacao(item.texto ?? "", {
          minimoMs: dep.config.envio.pausaMinMs,
          maximoMs: dep.config.envio.pausaMaxMs,
          tamanhoAlvo: dep.config.envio.tamanhoAlvo,
        }),
      );
    }
  }

  if (resumo.textosEnviados.length > 0) {
    await chamarNo(dep.banco, "sincronizar_memoria", [
      envio.conversaId,
      envio.tipo === "resposta" ? "ia" : "followup",
      resumo.textosEnviados.join("\n\n"),
    ]);
  }
  return resumo;
}

export async function enviarComoIsadora(
  envio: EnvioDaIsadora,
  dep?: Partial<DepEnvio>,
): Promise<ResultadoEnvio[]> {
  const banco = dep?.banco ?? bancoAgente();
  let config: ConfigMotor;
  try {
    config = dep?.config ?? (await lerConfigMotor(banco));
  } catch {
    return [{ ok: false, erro: "config_motor_indisponivel" }];
  }
  const agora = dep?.agora ?? (() => new Date());
  const completo: DepEnvio = {
    banco,
    whatsapp: dep?.whatsapp ?? envioWhatsApp(),
    config,
    esperar: dep?.esperar ?? ((ms) => new Promise((resolver) => setTimeout(resolver, ms))),
    agora,
    log: dep?.log ?? (() => undefined),
  };
  const pdf = envio.pdf
    ? { url: envio.pdf.url, nome_arquivo: envio.pdf.nomeArquivo }
    : {};
  const plano = planejarEnvio(envio.texto, pdf, config, agora());
  if (plano.silencio || !plano.temEnvio) {
    return [{ ok: false, erro: plano.faltouApresentacao ? "apresentacao_indisponivel" : "nada_a_enviar" }];
  }
  return (await executarPlano(completo, plano, envio)).resultados;
}
