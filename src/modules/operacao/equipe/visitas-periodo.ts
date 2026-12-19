import { somarDias } from "@/lib/agenda/datas";
import { visitaOcupaAgenda } from "@/lib/agenda/regras";
import type { VisitaAgenda } from "@/lib/dados/tipos-equipe";
import type { Intervalo } from "@/lib/periodo";

/**
 * Visitas do período das métricas (equipe e escala). A `api.agenda` aceita
 * no máximo 62 dias entre as pontas (0022), então o período longo (90 dias,
 * ano, personalizado de até 366) é lido em janelas.
 */
export const DIAS_MAX_AGENDA = 62;

/** Janelas contíguas, sem sobreposição, que cobrem o intervalo inteiro. */
export function janelasDaAgenda(p: Intervalo): Intervalo[] {
  const janelas: Intervalo[] = [];
  for (let desde = p.desde; desde <= p.ate;) {
    const fim = somarDias(desde, DIAS_MAX_AGENDA);
    const ate = fim < p.ate ? fim : p.ate;
    janelas.push({ desde, ate });
    desde = somarDias(ate, 1);
  }
  return janelas;
}

/** Visitas que contam na carga (sem reagendada, cancelada e não realizada), por profissional. */
export function visitasPorProfissional(
  visitas: Pick<VisitaAgenda, "profissionalId" | "estado">[],
): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const v of visitas)
    if (visitaOcupaAgenda(v.estado))
      mapa.set(v.profissionalId, (mapa.get(v.profissionalId) ?? 0) + 1);
  return mapa;
}
