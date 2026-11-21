import "server-only";
import type { EntradaAgenda, RespostaAgenda } from "../contratos";

/**
 * [v4.9] Agenda da Isadora no servidor do app (PRD D-32). A frente de agenda
 * do R7 substitui este ponto de encaixe pela implementação com o Google.
 */
export async function executarAgenda(entrada: EntradaAgenda): Promise<RespostaAgenda> {
  return { origem: "agenda_isadora", estado: "indisponivel", erro: `nao_implementado:${entrada.operacao}` };
}
