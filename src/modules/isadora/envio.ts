import "server-only";
import type { ResultadoEnvio } from "./contratos";

export interface EnvioDaIsadora {
  conversaId: string;
  jid: string;
  numero: string;
  texto: string;
  /** "resposta" (conversa) ou "conteudo"/"operacional" (proativos), como agente.pode_enviar. */
  tipo: "resposta" | "conteudo" | "operacional";
  handoffId?: string | null;
  pdf?: { url: string; nomeArquivo: string } | null;
}

/**
 * [v4.9] Envia um texto da Isadora em mensagens curtas, com "digitando",
 * reconsultando agente.pode_enviar antes, e registra o que saiu
 * (registrar_mensagem e sincronizar_memoria). Usado pelo núcleo e pelos
 * proativos. A frente do núcleo do R7 substitui este ponto de encaixe.
 */
export async function enviarComoIsadora(envio: EnvioDaIsadora): Promise<ResultadoEnvio[]> {
  void envio;
  return [{ ok: false, erro: "nao_implementado" }];
}
