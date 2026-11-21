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
  /**
   * [R7 proativos] Falso quando quem chama já grava a mensagem pelo banco
   * (registrar_followup, registrar_lembrete e fechar_consulta inserem a linha
   * em `mensagem` sozinhos): então enviarComoIsadora só envia e não chama
   * registrar_mensagem nem sincronizar_memoria. Padrão: verdadeiro.
   */
  registrarMensagem?: boolean;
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
