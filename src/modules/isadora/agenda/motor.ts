import "server-only";
import { bancoAgente } from "../banco";
import type { BancoAgente } from "../contratos";

/**
 * [v4.9, D-31] Quem é dono do agente: `parametro.agente_motor`, `n8n` (legado)
 * ou `nativo`. O app não lê `parametro` (a RLS é da diretoria) nem usa
 * `service_role` para isso: lê pela conexão do agente, em
 * `agente.parametros_agenda().motor`. Qualquer falha (banco do agente sem
 * configurar, função fora do ar) vale `n8n`, o caminho que já existia.
 */
export type MotorDoAgente = "n8n" | "nativo";

const VALIDADE_MS = 30_000;
let guardado: { motor: MotorDoAgente; ate: number } | null = null;

export function limparMotorGuardado(): void {
  guardado = null;
}

export async function motorDoAgente(banco?: BancoAgente, agora = Date.now()): Promise<MotorDoAgente> {
  if (guardado && guardado.ate > agora) return guardado.motor;
  let motor: MotorDoAgente = "n8n";
  try {
    const r = await (banco ?? bancoAgente()).chamar<{ ok?: boolean; motor?: string }>("parametros_agenda", []);
    if (r?.ok === true && r.motor === "nativo") motor = "nativo";
  } catch {
    // sem banco do agente: segue o n8n
  }
  guardado = { motor, ate: agora + VALIDADE_MS };
  return motor;
}
