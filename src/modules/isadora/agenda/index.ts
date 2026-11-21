import "server-only";
import type { EntradaAgenda, RespostaAgenda } from "../contratos";

/**
 * [v4.9] Agenda da Isadora no servidor do app (PRD D-32). A frente de agenda
 * do R7 substitui este ponto de encaixe pela implementação com o Google.
 */
export async function executarAgenda(entrada: EntradaAgenda): Promise<RespostaAgenda> {
  return { origem: "agenda_isadora", estado: "indisponivel", erro: `nao_implementado:${entrada.operacao}` };
}

// -----------------------------------------------------------------------------
// [R7 proativos] Pontos de encaixe que os proativos chamam. A frente de agenda
// do R7 substitui os dois pelas implementações com o Google (PRD 11.15):
//   sincronizarSessoes: uma rodada da sincronização das reuniões dos próximos
//     dias com o calendário (fluxo 4, entrada C); evento movido atualiza a
//     sessão, evento apagado cancela a sessão e abre a consulta à equipe.
//   buscarTranscricoesGoogle: uma rodada da busca da transcrição do Meet das
//     reuniões já passadas (fluxo 4, entrada D, agente.reunioes_sem_transcricao
//     e agente.gravar_transcricao_google).
// Nenhuma das duas levanta erro para o chamador; falha vem em `ok: false`.
// -----------------------------------------------------------------------------

export interface ResumoRodadaAgenda {
  ok: boolean;
  /** Quantas sessões ou reuniões a rodada tocou (para o log da rota). */
  processadas?: number;
  erro?: string;
}

export async function sincronizarSessoes(): Promise<ResumoRodadaAgenda> {
  return { ok: false, erro: "nao_implementado:sincronizarSessoes" };
}

export async function buscarTranscricoesGoogle(): Promise<ResumoRodadaAgenda> {
  return { ok: false, erro: "nao_implementado:buscarTranscricoesGoogle" };
}
