import type { LinkConferencia } from "@/lib/dados/tipos-relacao";

/**
 * Onde a equipe confere o CRM (Auditoria 2, item 46): SP no Guia Médico do
 * CREMESP, as outras UFs na busca do CFM. Os links vêm de
 * parametro.medicos_conferencia; o sistema só abre o site numa aba nova,
 * nunca consulta nem raspa.
 */
export function linkConferencia(
  conferencia: Record<string, LinkConferencia>,
  uf: string | null,
): LinkConferencia | null {
  if (!uf) return null;
  return conferencia[uf] ?? conferencia.outras ?? null;
}

/** "CRM 123456/SP", ou nulo quando o CRM não foi informado. */
export function rotuloCrm(
  crm: string | null,
  uf: string | null,
): string | null {
  return crm && uf ? `CRM ${crm}/${uf}` : null;
}
