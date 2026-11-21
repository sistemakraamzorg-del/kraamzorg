import "server-only";
import type { BancoAgente } from "./contratos";

/**
 * [v4.9] Conexão do servidor com o papel n8n_agente (AGENTE_DATABASE_URL).
 * A frente do núcleo do R7 substitui este ponto de encaixe.
 */
export function bancoAgente(): BancoAgente {
  return {
    async chamar() {
      throw new Error("banco do agente ainda não implementado");
    },
  };
}
