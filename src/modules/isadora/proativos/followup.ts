import "server-only";
import {
  fecharFollowup,
  lerJanelaFollowup,
  separarFollowups,
} from "../../../../n8n/src/code/followup.js";
import { validarFollowup } from "../../../../n8n/src/code/validar-followup.js";
import { aplicarAgendaNoFollowup } from "../../../../n8n/src/code/agenda-proativos.js";
import { lerPodeEnviar } from "../../../../n8n/src/code/envio-sistema.js";
import { conferirTextoProativo } from "./conferencias";
import { comoRespostaDoModelo, preencherPrompt } from "./gerar";
import {
  marcarEnvio,
  novoResumo,
  numero,
  semTempo,
  texto,
  type DepsProativos,
  type Estado,
  type ResumoLote,
} from "./tipos";

/**
 * [R7 proativos] Entrada B do fluxo 3, nós 36 a 41, no servidor (PRD 11.15,
 * 19.4, D-34): follow-up da cadência antes da reunião.
 *
 * O banco decide quem recebe e qual é o texto-base (`agente.followups_devidos`:
 * freio, pausa, modo, janela de horário, um conteúdo por dia, etapa da
 * cadência, depoimento aprovado) e reserva cada execução. Daqui em diante todo
 * item reservado é fechado com `registrar_followup`, saia ou não a mensagem:
 * uma execução esquecida ficaria com `reservada_em` e nunca mais seria servida.
 * Antes de enviar, `marcarEnvio` grava o marco de envio: se o registro não
 * acontecer, a reserva expirada vira tarefa do comercial e a mensagem nunca sai
 * duas vezes.
 *
 * Fora da janela de 24 horas só sai o modelo aprovado pela Meta (Cloud API),
 * sem modelo de linguagem; sem modelo aprovado nada sai (nunca texto livre).
 * `[SILENCIO]`, validador reprovando, falha ou recusa do modelo: nada sai, a
 * execução volta uma vez e na segunda vira tarefa do comercial (proativo
 * nunca transfere a conversa).
 */

type Item = Estado;

async function sincronizarMemoria(deps: DepsProativos, conversaId: string, mensagem: string): Promise<void> {
  try {
    await deps.banco.chamar("sincronizar_memoria", [conversaId, "followup", mensagem]);
  } catch {
    deps.log?.("followup_memoria_falhou", { conversa_id: conversaId });
  }
}

/** Depois do último toque da cadência, a conversa vira nutrição de longo prazo, com data de retorno. */
async function registrarRetornoDeLongoPrazo(deps: DepsProativos, conversaId: string, semanas: number): Promise<void> {
  if (semanas <= 0) return;
  try {
    // O banco só escolhe o texto que promete o retorno quando há DPP e a data está no futuro; se mesmo
    // assim recusar (dpp_necessaria, data_no_passado), o log avisa a equipe de que a promessa ficou sem data.
    const marco = await deps.banco.chamar<Estado>("registrar_marco", [conversaId, "proximo_contato", `${semanas} semanas`]);
    if (marco.ok === false) deps.log?.("followup_retorno_sem_data", { conversa_id: conversaId, motivo: texto(marco.erro) || null });
  } catch {
    deps.log?.("followup_retorno_falhou", { conversa_id: conversaId });
  }
}

async function percorrerItem(
  deps: DepsProativos,
  item: Item,
  extras: Estado,
  limite: { maxToques: number; jaEnviou: Set<string> },
  listas: Estado,
): Promise<Estado> {
  const conversaId = texto(item.conversa_id);
  const etapa = numero(item.etapa) || 1;
  const total = numero(extras.etapas_total);

  // Guardas do treinamento v4 (9.8): no máximo quatro toques, um por conversa por rodada.
  if ((limite.maxToques > 0 && etapa > limite.maxToques) || (total > 0 && etapa > total)) {
    return { ...item, followup_aprovado: false, followup_motivo: "acima_do_limite_de_toques" };
  }
  if (limite.jaEnviou.has(conversaId)) {
    return { ...item, followup_aprovado: false, followup_motivo: "uma_por_conversa_na_rodada" };
  }

  // Janela de 24 horas da Cloud API (P18b).
  const janela = await deps.banco.chamar("janela_followup", [texto(item.execucao_id)]);
  let estado = lerJanelaFollowup(item, { resultado: janela }) as Estado;
  if (estado.followup_aprovado === false && estado.dentro_janela !== true && estado.via_modelo !== true) {
    return estado;
  }

  if (estado.dentro_janela === true) {
    // Retomada das opções de horário vencidas: a agenda é consultada agora.
    if (estado.precisa_agenda === true) {
      const resposta = await deps.agenda.executar({ operacao: "consultar", modo: "sugerir", conversa_id: conversaId });
      estado = aplicarAgendaNoFollowup(estado, resposta) as Estado;
      if (estado.agenda_ok !== true) return estado;
    }

    const gerado = await deps.gerarTexto(preencherPrompt(deps.prompt, estado));
    estado = validarFollowup(estado, comoRespostaDoModelo(gerado)) as Estado;
    if (estado.followup_aprovado !== true) {
      if (gerado.motivo) estado.followup_motivo = gerado.motivo;
      return estado;
    }
    const reprovou = conferirTextoProativo(texto(estado.texto_followup), extras, listas);
    if (reprovou) return { ...estado, followup_aprovado: false, followup_motivo: reprovou, texto_followup: null };
  }

  // Imediatamente antes de enviar: o freio, a pausa e o modo são reconsultados.
  const pode = await deps.banco.chamar("pode_enviar", [conversaId, "conteudo", null]);
  estado = lerPodeEnviar(estado, { resultado: pode }) as Estado;
  if (estado.pode_enviar !== true) return estado;

  // Marco de envio antes de a mensagem sair: reserva que expirar com ele não é reenviada.
  if (!(await marcarEnvio(deps, { execucaoId: texto(item.execucao_id) }))) {
    return { ...estado, envio_saiu: false, followup_motivo: "marco_de_envio_falhou" };
  }

  if (estado.via_modelo === true) {
    const corpo = (estado.corpo_cloud_api ?? {}) as { to?: string; template?: { language?: { code?: string }; components?: { parameters?: { text?: string }[] }[] } };
    const resultado = await deps.enviarModelo({
      conversaId,
      telefone: texto(corpo.to),
      nome: texto(estado.modelo_nome),
      idioma: texto(corpo.template?.language?.code),
      texto: texto(estado.texto_followup),
      parametros: (corpo.template?.components?.[0]?.parameters ?? []).map((p) => texto(p.text)),
    });
    return { ...estado, envio_saiu: resultado.ok, envio_message_id: resultado.idExterno ?? null, envio_erro: resultado.erro ?? null };
  }

  const jid = texto(item.wa_jid);
  const enviados = await deps.enviar({
    conversaId,
    jid,
    numero: jid.split("@")[0] ?? jid,
    texto: texto(estado.texto_followup),
    tipo: "conteudo",
    // registrar_followup grava a linha em `mensagem`: só envia.
    registrarMensagem: false,
  });
  const saiu = enviados.some((e) => e.ok);
  return { ...estado, envio_saiu: saiu, envio_message_id: enviados.find((e) => e.ok)?.messageId ?? null };
}

export async function processarFollowups(deps: DepsProativos): Promise<ResumoLote> {
  const resumo = novoResumo();
  let bruto: Estado;
  try {
    bruto = await deps.banco.chamar<Estado>("followups_devidos", []);
  } catch {
    resumo.erros += 1;
    deps.log?.("followups_devidos_falhou");
    return resumo;
  }

  const itens = separarFollowups({ resultado: bruto }) as Item[];
  // Campos novos do banco que separarFollowups não repassa.
  const extrasPorExecucao = new Map<string, Estado>();
  for (const cru of Array.isArray(bruto.itens) ? (bruto.itens as Estado[]) : []) {
    extrasPorExecucao.set(texto(cru.execucao_id), cru);
  }
  const limite = { maxToques: numero(bruto.max_toques), jaEnviou: new Set<string>() };
  const validador = (bruto.validador ?? {}) as { listas?: Estado };
  const listas = validador.listas ?? {};
  const inicio = deps.agora().getTime();

  for (const [posicao, item] of itens.entries()) {
    resumo.devidos += 1;
    if (semTempo(deps, inicio)) {
      // Os que sobraram ficam reservados; o banco os devolve quando a reserva expirar, sem gastar tentativa.
      resumo.adiados = itens.length - posicao;
      resumo.devidos = itens.length;
      deps.log?.("followup_orcamento_esgotado", { adiados: resumo.adiados });
      break;
    }
    const extras = extrasPorExecucao.get(texto(item.execucao_id)) ?? {};
    let estado: Estado;
    try {
      estado = await percorrerItem(deps, item, extras, limite, listas);
    } catch {
      // Qualquer falha fecha o item como "não saiu"; nunca deixa a execução reservada para sempre.
      resumo.erros += 1;
      estado = { ...item, followup_aprovado: false, followup_motivo: "erro_inesperado" };
    }

    const fechado = fecharFollowup(estado) as Estado;
    const saiu = fechado.followup_ok === true;
    const wamid = estado.via_modelo === true ? (estado.envio_message_id ?? null) : null;
    try {
      await deps.banco.chamar("registrar_followup", [
        texto(item.execucao_id),
        fechado.texto_enviado ?? null,
        saiu,
        wamid,
      ]);
    } catch {
      // A mensagem pode ter saído sem registro: o log guarda só o id, para a equipe conferir a conversa.
      resumo.erros += 1;
      deps.log?.("registrar_followup_falhou", { execucao_id: texto(item.execucao_id), saiu });
    }

    if (saiu) {
      resumo.enviados += 1;
      limite.jaEnviou.add(texto(item.conversa_id));
      await sincronizarMemoria(deps, texto(item.conversa_id), texto(fechado.texto_enviado));
      await registrarRetornoDeLongoPrazo(deps, texto(item.conversa_id), numero(extras.retorno_semanas));
    } else {
      resumo.naoEnviados += 1;
      deps.log?.("followup_nao_saiu", { execucao_id: texto(item.execucao_id), motivo: texto(estado.followup_motivo) || texto(estado.pode_enviar_motivo) || null });
    }
  }
  return resumo;
}
