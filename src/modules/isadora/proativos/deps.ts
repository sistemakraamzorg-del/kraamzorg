import "server-only";
import { bancoAgente } from "../banco";
import { enviarComoIsadora } from "../envio";
import { buscarTranscricoesGoogle, executarAgenda, sincronizarSessoes } from "../agenda";
import { enviadorDeModelo } from "./cloud";
import { carregarPromptFollowup, criarGeradorClaude } from "./gerar";
import type { DepsProativos } from "./tipos";

/**
 * [R7 proativos] As peças reais que a rota usa: banco pelo papel n8n_agente,
 * envio e agenda das outras frentes do R7, Claude pela API oficial e Cloud API
 * da Meta para o retorno fora da janela de 24 horas. Nada aqui lê dado de
 * família: só liga as peças.
 */
export async function depsReais(): Promise<DepsProativos> {
  const banco = bancoAgente();
  return {
    banco,
    agenda: { executar: executarAgenda, sincronizarSessoes, buscarTranscricoesGoogle },
    gerarTexto: criarGeradorClaude(),
    enviar: enviarComoIsadora,
    enviarModelo: enviadorDeModelo(banco),
    prompt: await carregarPromptFollowup(),
    agora: () => new Date(),
    log: (evento, dados) => console.warn(`[isadora/proativos] ${evento}`, dados ?? {}),
  };
}
