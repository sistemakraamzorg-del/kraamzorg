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
  /** [R6b] Quem já leu (só na demonstração; no banco é `notificacao.lido_por`). */
  lidoPor?: string[];
}

/**
 * [R6b] Um aviso como a central mostra para quem está logado: sem o corpo
 * (pode trazer detalhe de saúde) e com o "lido" da própria pessoa.
 */
export interface AvisoCentral {
  id: string;
  prioridade: Prioridade;
  titulo: string;
  link: string | null;
  area: string | null;
  lida: boolean;
  criadaEm: string;
}

/** [R6b] O que o sino e a tela Notificações leem: os avisos e quantos faltam ler. */
export interface CentralNotificacoes {
  naoLidas: number;
  avisos: AvisoCentral[];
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
