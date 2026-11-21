import "server-only";
import type { EntradaAgenda } from "../contratos";
import {
  fecharEnvioDaAgenda,
  lerAgendaProativa,
  separarEnviosDaAgenda,
} from "../../../../n8n/src/code/agenda-proativos.js";
import { validarFollowup } from "../../../../n8n/src/code/validar-followup.js";
import { lerPodeEnviar } from "../../../../n8n/src/code/envio-sistema.js";
import { conferirTextoProativo } from "./conferencias";
import { comoRespostaDoModelo, preencherPrompt } from "./gerar";
import {
  marcarEnvio,
  novoResumo,
  semTempo,
  texto,
  type DepsProativos,
  type Estado,
  type ResumoLote,
} from "./tipos";

/**
 * [R7 proativos] Entrada B do fluxo 3, nós 42 a 47, no servidor (PRD 11.14,
 * 11.15): lembrete da véspera, remarcação depois de uma falta, devolutiva de
 * consulta à equipe e retomada de um horário liberado.
 *
 * Regras de agenda que valem acima do modelo:
 * - o lembrete só sai com o evento conferido no calendário na hora
 *   (`conferir_evento` devolvendo `evento_ok`, ou `evento_movido` para amanhã);
 *   Google fora do ar ou evento apagado: nada sai;
 * - dia, hora e link da mensagem são os que a agenda devolveu agora (o
 *   validador confere); a retomada de horário só sai com opção consultada agora;
 * - falta e devolutiva não tocam no Google.
 *
 * Cada item reservado pelo banco é fechado pelo mesmo caminho do n8n:
 * `registrar_lembrete`, `registrar_followup` (falta) ou `fechar_consulta`.
 */

/** Linha que entrega ao modelo o fato confirmado pela equipe; o prompt (regra 4) cita este rótulo. */
export const ROTULO_FATO_DA_EQUIPE = "Fato confirmado pela equipe:";

async function percorrer(deps: DepsProativos, item: Estado): Promise<Estado> {
  const conversaId = texto(item.conversa_id);

  const retorno = item.consultar_agenda === true ? await deps.agenda.executar(item.entrada_agenda as EntradaAgenda) : null;
  let estado = lerAgendaProativa(item, retorno, {
    agora: deps.agora().toISOString(),
    rotuloFatoDaEquipe: ROTULO_FATO_DA_EQUIPE,
  }) as Estado;
  if (estado.enviar !== true) return estado;

  const gerado = await deps.gerarTexto(preencherPrompt(deps.prompt, estado));
  estado = validarFollowup(estado, comoRespostaDoModelo(gerado)) as Estado;
  if (estado.followup_aprovado !== true) return estado;
  const reprovou = conferirTextoProativo(texto(estado.texto_followup), estado);
  if (reprovou) return { ...estado, followup_aprovado: false, followup_motivo: reprovou, texto_followup: null };

  // O lembrete é operacional; o resto é conteúdo (um por dia).
  const tipoDoEnvio = estado.tipo === "lembrete" ? "operacional" : "conteudo";
  const pode = await deps.banco.chamar("pode_enviar", [conversaId, tipoDoEnvio, null]);
  estado = lerPodeEnviar(estado, { resultado: pode }) as Estado;
  if (estado.pode_enviar !== true) return estado;

  // Marco de envio antes de a mensagem sair (lembrete e falta: a execução; devolutiva e
  // horário: a consulta). Reserva que expirar com o marco não é reenviada.
  const alvo =
    estado.registrar === "consulta"
      ? { consultaId: texto(estado.consulta_id) }
      : { execucaoId: texto(estado.execucao_id) };
  if (!(await marcarEnvio(deps, alvo))) {
    return { ...estado, envio_saiu: false, motivo_sem_envio: "marco_de_envio_falhou" };
  }

  const jid = texto(estado.wa_jid);
  const enviados = await deps.enviar({
    conversaId,
    jid,
    numero: jid.split("@")[0] ?? jid,
    texto: texto(estado.texto_followup),
    tipo: tipoDoEnvio,
    // registrar_lembrete, registrar_followup e fechar_consulta gravam a linha em `mensagem`.
    registrarMensagem: false,
  });
  const saiu = enviados.some((e) => e.ok);
  // Consulta cujo envio comprovadamente não saiu: desfaz o marco, e o banco a serve de
  // novo depois da espera. (Se o envio lançou, não se sabe: o marco fica e vira tarefa.)
  if (!saiu && alvo.consultaId) await marcarEnvio(deps, alvo, false);
  return { ...estado, envio_saiu: saiu };
}

async function registrar(deps: DepsProativos, fechado: Estado): Promise<void> {
  const saiu = fechado.agenda_ok === true;
  const enviado = saiu ? texto(fechado.texto_enviado) : null;
  switch (fechado.registrar) {
    case "lembrete":
      await deps.banco.chamar("registrar_lembrete", [texto(fechado.sessao_id), saiu, enviado]);
      break;
    case "falta":
      await deps.banco.chamar("registrar_followup", [texto(fechado.execucao_id), enviado, saiu, null]);
      break;
    case "consulta":
      await deps.banco.chamar("fechar_consulta", [texto(fechado.consulta_id), "devolvida", enviado]);
      break;
    default:
      // "nada": o item não pede registro (o banco serve de novo, ou a sessão já foi atualizada).
      break;
  }
}

export async function processarEnviosAgenda(deps: DepsProativos): Promise<ResumoLote> {
  const resumo = novoResumo();
  let bruto: Estado;
  try {
    bruto = await deps.banco.chamar<Estado>("proativos_agenda_devidos", []);
  } catch {
    resumo.erros += 1;
    deps.log?.("proativos_agenda_devidos_falhou");
    return resumo;
  }

  const itens = separarEnviosDaAgenda({ resultado: bruto }) as Estado[];
  const inicio = deps.agora().getTime();
  for (const [posicao, item] of itens.entries()) {
    resumo.devidos += 1;
    if (semTempo(deps, inicio)) {
      // Os que sobraram ficam reservados; o banco os devolve quando a reserva expirar, sem gastar tentativa.
      resumo.adiados = itens.length - posicao;
      resumo.devidos = itens.length;
      deps.log?.("agenda_orcamento_esgotado", { adiados: resumo.adiados });
      break;
    }
    let estado: Estado;
    try {
      estado = await percorrer(deps, item);
    } catch {
      resumo.erros += 1;
      // Falha no meio: lembrete e falta voltam uma vez; consulta é servida de novo pelo banco.
      estado = { ...item, enviar: false, registrar: item.tipo === "lembrete" ? "lembrete" : item.tipo === "falta" ? "falta" : "nada" };
    }

    const fechado = fecharEnvioDaAgenda(estado) as Estado;
    try {
      await registrar(deps, fechado);
    } catch {
      resumo.erros += 1;
      deps.log?.("registro_agenda_falhou", { tipo: texto(item.tipo), conversa_id: texto(item.conversa_id) });
    }

    if (fechado.agenda_ok === true) {
      resumo.enviados += 1;
      try {
        await deps.banco.chamar("sincronizar_memoria", [texto(item.conversa_id), "followup", texto(fechado.texto_enviado)]);
      } catch {
        deps.log?.("agenda_memoria_falhou", { conversa_id: texto(item.conversa_id) });
      }
    } else {
      resumo.naoEnviados += 1;
      deps.log?.("agenda_nao_saiu", { tipo: texto(item.tipo), motivo: texto(estado.motivo_sem_envio) || texto(estado.followup_motivo) || texto(estado.pode_enviar_motivo) || null });
    }
  }
  return resumo;
}
