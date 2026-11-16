import type { Papel } from "@/lib/auth/papeis";
import type { Prioridade } from "@/lib/dados/tipos";

/** PRD 6.7 (`notificacao.canais`). */
export type CanalNotificacao = "app" | "push" | "whatsapp_interno" | "email";

export interface NotificacaoInterna {
  id: string;
  usuarioId: string | null;
  papel: Papel | null;
  prioridade: Prioridade;
  titulo: string;
  corpo: string | null;
  link: string | null;
  canais: CanalNotificacao[];
  lidaEm: string | null;
  criadaEm: string;
  /** [v4.8] Chave de `parametro.notificacao_areas`; nula = nunca se desliga. */
  area?: string | null;
}

/**
 * [v4.8] Área de notificação que a pessoa liga e desliga (PRD 6.7). As
 * clínicas (alerta clínico, saúde e freio) vêm sempre ligadas e a tela não
 * oferece o botão.
 */
export interface AreaNotificacao {
  chave: string;
  rotulo: string;
  clinica: boolean;
  ativa: boolean;
}

/** Ligado por padrão: uma central que nasce calada não avisa ninguém. */
export interface PreferenciasNotificacao {
  usuarioId: string;
  push: boolean;
  whatsappInterno: boolean;
  email: boolean;
}

export const PREFERENCIAS_PADRAO = (
  usuarioId: string,
): PreferenciasNotificacao => ({
  usuarioId,
  push: true,
  whatsappInterno: true,
  email: true,
});
