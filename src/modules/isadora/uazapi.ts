import "server-only";
import type { EnvioWhatsApp } from "./contratos";

/**
 * [v4.9] Envio e leitura pela UAZAPI, só no servidor (UAZAPI_BASE_URL,
 * UAZAPI_TOKEN). A frente do núcleo do R7 substitui este ponto de encaixe.
 */
export function envioWhatsApp(): EnvioWhatsApp {
  const falta = async () => ({ ok: false, erro: "nao_implementado" });
  return { texto: falta, documento: falta, transcreverAudio: async () => ({ texto: null }) };
}
