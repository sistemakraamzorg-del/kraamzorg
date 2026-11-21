import "server-only";
import { executarAgenda } from "./agenda";
import { bancoAgente } from "./banco";
import { lerConfigMotor } from "./config";
import type { BancoAgente } from "./contratos";
import { criarModeloIA } from "./modelo";
import { lerPrompt } from "./prompts";
import type { DepMotor, EventoDeLog } from "./tipos";
import { envioWhatsApp } from "./uazapi";

/**
 * [v4.9] As peças de verdade de uma execução da Isadora: banco pelo papel
 * n8n_agente, UAZAPI e Claude do servidor, agenda do módulo de agenda. É aqui, e só
 * aqui, que o ambiente entra; o pipeline recebe tudo por `DepMotor` e o teste troca
 * cada peça por um dublê.
 */

/**
 * Uma linha de JSON por evento, sem texto de mensagem nem nome de família.
 * `nivel: "erro"` nos dados sai por `console.error` (o que o monitoramento alerta).
 */
export const logDoMotor: EventoDeLog = (evento, dados) => {
  const linha = JSON.stringify({ modulo: "isadora", evento, ...dados });
  if (dados?.nivel === "erro") console.error(linha);
  else console.info(linha);
};

export async function criarDepMotor(
  banco: BancoAgente = bancoAgente(),
  sobrescritas?: Partial<DepMotor>,
): Promise<DepMotor> {
  const config = sobrescritas?.config ?? (await lerConfigMotor(banco));
  return {
    banco,
    whatsapp: envioWhatsApp(),
    ia: criarModeloIA(),
    agenda: executarAgenda,
    config,
    esperar: (ms) => new Promise((resolver) => setTimeout(resolver, ms)),
    agora: () => new Date(),
    log: logDoMotor,
    prompt: lerPrompt,
    ...sobrescritas,
  };
}
