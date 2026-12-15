import "server-only";
import { obterAtendimentoGeral, obterDestinoResposta } from "../atendimento";
import type { CanalResposta } from "../tipos";

/**
 * As conferências de antes de qualquer envio pela conversa do app, iguais
 * para o texto (`acoes.ts`) e para a mídia (`enviar-midia.ts`, R11): a
 * conversa existe, tem telefone e família (sem família não há freio para
 * conferir), a resposta pelo sistema está ligada e, por canal de API, a
 * equipe já assumiu (o envio do app não pausa a Isadora; sem assumir, ela
 * responderia junto). O freio em si é conferido pelo adaptador de mensageria.
 * O telefone e a família são lidos no servidor, pelo id da conversa.
 */
export type PortaEnvio =
  | { erro: string }
  | {
      erro?: undefined;
      canal: CanalResposta;
      familiaId: string;
      telefoneE164: string;
      ultimaEntradaEm: string | null;
    };

export const ERRO_RESPOSTA_DESLIGADA =
  "A resposta pelo sistema está desligada. Responda pelo botão Abrir no WhatsApp.";

export async function conferirEnvioDaConversa(
  conversaId: string,
): Promise<PortaEnvio> {
  const [destino, atendimento] = await Promise.all([
    obterDestinoResposta(conversaId),
    obterAtendimentoGeral(),
  ]);
  if (!destino) {
    return { erro: "Essa conversa não está mais disponível. Atualize a tela." };
  }
  if (!destino.telefoneE164) {
    return { erro: "Esta conversa não tem telefone cadastrado." };
  }
  if (!destino.familiaId) {
    return {
      erro: "Esta conversa ainda não está ligada a uma família. Responda pelo botão Abrir no WhatsApp.",
    };
  }
  const canal = atendimento.config.canal;
  // A tela esconde o campo com `comercial_resposta_no_app` desligado; o
  // servidor confere de novo, para a chamada direta não enviar pelo número
  // da Kraamzorg. O canal manual só monta o link do aparelho.
  if (canal !== "manual" && !atendimento.config.respostaNoApp) {
    return { erro: ERRO_RESPOSTA_DESLIGADA };
  }
  if (canal !== "manual" && !destino.assumida) {
    return {
      erro: "Assuma a conversa antes de responder por aqui, para a Isadora não responder junto. O botão Assumir conversa fica no topo.",
    };
  }
  return {
    canal,
    familiaId: destino.familiaId,
    telefoneE164: destino.telefoneE164,
    ultimaEntradaEm: destino.ultimaEntradaEm,
  };
}
