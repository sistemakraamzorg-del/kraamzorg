import type { GrupoDia } from "./agenda";
import type { HorarioLivre } from "./agenda-edilaine";

/**
 * Semana da tela "Agenda da Edilaine": datas "aaaa-mm-dd" de Brasília, sem
 * depender do fuso do servidor (meio-dia UTC como âncora).
 */

const DIA_MS = 86_400_000;

function ancora(data: string): number {
  return Date.parse(`${data}T12:00:00Z`);
}

function texto(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function dataValida(valor: string | null | undefined): valor is string {
  return (
    typeof valor === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    !Number.isNaN(ancora(valor))
  );
}

export function somarDias(data: string, dias: number): string {
  return texto(ancora(data) + dias * DIA_MS);
}

/** Segunda-feira da semana da data. */
export function segundaDaSemana(data: string): string {
  const semana = new Date(ancora(data)).getUTCDay();
  return somarDias(data, semana === 0 ? -6 : 1 - semana);
}

/** Os dias de reunião marcada que caem na semana (segunda a domingo). */
export function gruposDaSemana(
  grupos: GrupoDia[],
  segunda: string,
): GrupoDia[] {
  const domingo = somarDias(segunda, 6);
  return grupos.filter((g) => g.dia >= segunda && g.dia <= domingo);
}

/** Horários agrupados por dia, na ordem, com o título do dia. */
export function agruparPorDia(
  horarios: HorarioLivre[],
): { chave: string; titulo: string; horarios: HorarioLivre[] }[] {
  const grupos = new Map<
    string,
    { titulo: string; horarios: HorarioLivre[] }
  >();
  for (const h of [...horarios].sort((a, b) =>
    a.inicio.localeCompare(b.inicio),
  )) {
    const chave = h.data;
    const titulo = `${h.dia_semana.charAt(0).toUpperCase()}${h.dia_semana.slice(1)}, ${h.data}`;
    const grupo = grupos.get(chave) ?? { titulo, horarios: [] };
    grupo.horarios.push(h);
    grupos.set(chave, grupo);
  }
  return [...grupos].map(([chave, g]) => ({ chave, ...g }));
}
