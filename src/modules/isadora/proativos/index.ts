import "server-only";
import { processarEnviosAgenda } from "./agenda";
import { processarFollowups } from "./followup";
import { processarLeadsSite } from "./lead-site";
import { novoResumo, type DepsProativos, type ResumoLote } from "./tipos";

export { processarEnviosAgenda } from "./agenda";
export { processarFollowups } from "./followup";
export type { DepsProativos, ResumoLote } from "./tipos";

/**
 * [R7 proativos] O que cada chamada do pg_cron roda (PRD 19, 11.15):
 *   followup:    cadência antes da reunião, a cada 30 minutos;
 *   lead_site:   primeira mensagem ao lead do formulário do site (D-37), a
 *                cada 5 minutos (0167), para sair até uns 15 min depois;
 *   agenda:      sincronização com o calendário e envios da agenda (lembrete,
 *                falta, devolutiva, horário liberado), a cada 30 minutos;
 *   transcricao: busca da transcrição do Meet, a cada 10 minutos.
 */
export const TAREFAS_PROATIVAS = ["followup", "lead_site", "agenda", "transcricao"] as const;
export type TarefaProativa = (typeof TAREFAS_PROATIVAS)[number];

export interface ResultadoProativos {
  tarefa: TarefaProativa;
  lote?: ResumoLote;
  /** Sincronização ou transcrição: quantas sessões a rodada tocou. */
  processadas?: number;
  /** Etapas que falharam (nome da etapa, nunca texto de erro nem dado de família). */
  falhas: string[];
}

export async function executarProativos(deps: DepsProativos, tarefa: TarefaProativa): Promise<ResultadoProativos> {
  const resultado: ResultadoProativos = { tarefa, falhas: [] };

  if (tarefa === "followup") {
    resultado.lote = await processarFollowups(deps);
    return resultado;
  }

  if (tarefa === "lead_site") {
    // [0100, D-37; 0167] chamada própria, a cada 5 minutos; o orçamento de tempo conta desta rodada [revisão 2, achado 48]
    const site = await processarLeadsSite(deps, deps.agora().getTime()).catch(() => null);
    if (site) resultado.lote = site;
    else resultado.falhas.push("leads_site");
    return resultado;
  }

  if (tarefa === "transcricao") {
    const rodada = await deps.agenda.buscarTranscricoesGoogle().catch(() => ({ ok: false }) as const);
    if (!rodada.ok) resultado.falhas.push("transcricao");
    resultado.processadas = "processadas" in rodada ? rodada.processadas : undefined;
    return resultado;
  }

  // agenda: a sincronização vem primeiro, para o lembrete conferir uma sessão já atualizada.
  const sincronizacao = await deps.agenda.sincronizarSessoes().catch(() => ({ ok: false }) as const);
  if (!sincronizacao.ok) resultado.falhas.push("sincronizacao");
  resultado.processadas = "processadas" in sincronizacao ? sincronizacao.processadas : undefined;
  const lote = novoResumo();
  const envios = await processarEnviosAgenda(deps).catch(() => null);
  if (envios) Object.assign(lote, envios);
  else resultado.falhas.push("envios_da_agenda");
  resultado.lote = lote;
  return resultado;
}
