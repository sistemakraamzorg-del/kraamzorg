import { ROTULO_MOTIVO_HANDOFF } from "./tipos";

const PAUSA_TRANSFERENCIA_GENERICA = "Pausada pela transferência aberta.";

/**
 * Frase legível para o motivo gravado em `agente_pausa_motivo`. O banco guarda
 * códigos de sistema (`handoff:<motivo>`, `humano_digitou`, `envio_do_sistema`);
 * a equipe vê a frase, nunca o código. Texto livre (pausa manual) passa como está.
 */
export function textoMotivoPausa(motivo: string): string {
  if (motivo.startsWith("handoff:")) {
    const chave = motivo.slice("handoff:".length);
    return Object.prototype.hasOwnProperty.call(ROTULO_MOTIVO_HANDOFF, chave)
      ? `Pausada pela transferência: ${ROTULO_MOTIVO_HANDOFF[chave as keyof typeof ROTULO_MOTIVO_HANDOFF]}.`
      : PAUSA_TRANSFERENCIA_GENERICA;
  }
  if (motivo === "humano_digitou") {
    return "Alguém da equipe respondeu pelo WhatsApp.";
  }
  if (motivo === "envio_do_sistema") {
    return "O sistema enviou uma mensagem à família (link, formulário ou aviso).";
  }
  return motivo;
}
