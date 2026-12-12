import "server-only";
import { bancoAgente } from "./banco";
import { lerConfigMotor } from "./config";
import type { ResultadoEnvio } from "./contratos";
import { chamarNo, registrarConfirmado, type RespostaNo } from "./no";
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
  /**
   * [revisão 2, achado 36] Prazo absoluto (ms, relógio do motor). Antes de cada mensagem,
   * se o prazo já passou, o resto não sai: o envio termina como "falhou" e quem chama decide.
   */
  prazoMs?: number;
  pdf?: { url: string; nomeArquivo: string } | null;
  /**
   * [núcleo] Padrão verdadeiro. Quem fecha o envio por outra função do banco que já
   * grava a mensagem (`agente.registrar_followup`) passa falso, para a mensagem
   * não ser gravada duas vezes. A memória (`sincronizar_memoria`) sempre sai daqui.
   */
  registrarMensagem?: boolean;
  /** Telefone E.164, só para o registro da mensagem (a conversa já existe). */
  telefone?: string;
  /**
   * [teste de 12/12] Consultada antes de cada mensagem: verdadeiro quando a família mandou
   * mensagem nova depois do lote. O resto não sai e o envio termina como "mensagem_nova";
   * quem chama responde tudo junto na volta seguinte.
   */
  mensagemNova?: () => Promise<boolean>;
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
    /** Continua a mensagem anterior (frase com dois-pontos e lista): a mensagem nova não para aqui. */
    continua?: boolean;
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
   * e avisar a equipe (saiu parte, reenviar duplicaria). "mensagem_nova" é a família
   * escrevendo durante a resposta: a volta seguinte lê tudo junto.
   */
  motivo: "negado" | "falhou" | "mensagem_nova" | null;
}

/**
 * [revisão 2, achado 39] `agente.pode_enviar` não respondeu como uma resposta: erro na
 * chamada, `ok` falso, ou sem `pode` verdadeiro/falso. Isso é falha técnica, não a
 * equipe assumindo: a resposta não sai agora e a varredura tenta de novo.
 */
export function podeEnviarIndisponivel(resposta: RespostaNo): boolean {
  if ("error" in resposta) return true;
  const resultado = resposta.resultado as { ok?: unknown; pode?: unknown } | null;
  return !resultado || resultado.ok === false || typeof resultado.pode !== "boolean";
}

export async function executarPlano(
  dep: DepEnvio,
  plano: PlanoDeEnvio,
  envio: Omit<EnvioDaIsadora, "texto" | "pdf">,
): Promise<ResumoDoEnvio> {
  try {
    return await enviarCadaItem(dep, plano, envio);
  } finally {
    // O "digitando" deixou a instância online (uazapi.ts); online, o celular do número pode
    // parar de tocar as notificações: volta a offline no fim de toda resposta com texto,
    // mesmo se algo lançar no meio.
    if (plano.envios.some((item) => item.tipo === "texto")) await dep.whatsapp.ficarOffline?.();
  }
}

async function enviarCadaItem(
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

    // [revisão 2, achado 36] Sem prazo para mais uma mensagem: o resto não sai agora.
    if (envio.prazoMs !== undefined && dep.agora().getTime() >= envio.prazoMs) {
      resumo.resultados.push({ ok: false, erro: "prazo_esgotado" });
      resumo.interrompido = true;
      resumo.motivo = "falhou";
      break;
    }

    // [12/12] Dentro da unidade frase com dois-pontos e lista, a mensagem nova espera a
    // lista terminar. O prazo (acima) e o pode_enviar (abaixo) seguem antes de cada uma.
    if (!item.continua && envio.mensagemNova && (await envio.mensagemNova())) {
      resumo.interrompido = true;
      resumo.motivo = "mensagem_nova";
      break;
    }

    // Imediatamente antes de cada mensagem, não só da primeira.
    const respostaPode = await chamarNo(dep.banco, "pode_enviar", [
      envio.conversaId,
      envio.tipo,
      envio.handoffId ?? null,
    ]);
    if (podeEnviarIndisponivel(respostaPode)) {
      dep.log("pode_enviar_indisponivel", { nivel: "erro", conversa_id: envio.conversaId });
      resumo.resultados.push({ ok: false, erro: "pode_enviar_indisponivel" });
      resumo.interrompido = true;
      resumo.motivo = "falhou";
      break;
    }
    const pode = lerPodeEnviar({}, respostaPode);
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

    // [revisão 2, achado 47] A mensagem já saiu: o registro é repetido uma vez se não for
    // confirmado (registrar_mensagem não duplica pelo id da UAZAPI) e, se faltar, fica no log.
    if (registrar) {
      await registrarConfirmado(
        dep.banco,
        "registrar_mensagem",
        [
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
        ],
        dep.log,
        true,
      );
    }
    if (item.tipo === "documento") {
      resumo.pdfSaiu = true;
      // Sem este marco o PDF pode ser reenviado: confere como o registro da mensagem.
      await registrarConfirmado(
        dep.banco,
        "registrar_marco",
        [envio.conversaId, "pdf_enviado", null],
        dep.log,
        true,
      );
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
    await registrarConfirmado(
      dep.banco,
      "sincronizar_memoria",
      [envio.conversaId, envio.tipo === "resposta" ? "ia" : "followup", resumo.textosEnviados.join("\n\n")],
      dep.log,
      false,
    );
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
