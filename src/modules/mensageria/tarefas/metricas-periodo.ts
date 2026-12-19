import type { Tarefa } from "@/lib/dados/tipos";
import { limitesInstante, type Intervalo } from "@/lib/periodo";

export interface MetricasTarefas {
  /** Concluídas dentro do período. */
  concluidas: number;
  /**
   * Com prazo dentro do período que passaram do prazo: ainda abertas depois
   * dele, ou concluídas depois dele. Cancelada não conta.
   */
  atrasadas: number;
}

export function metricasTarefas(
  tarefas: Pick<Tarefa, "status" | "venceEm" | "concluidaEm">[],
  p: Intervalo,
  agora: Date = new Date(),
): MetricasTarefas {
  const { inicio, fim } = limitesInstante(p);
  const [a, b] = [Date.parse(inicio), Date.parse(fim)];
  const dentro = (v: string | null | undefined) =>
    !!v && Date.parse(v) >= a && Date.parse(v) < b;
  let concluidas = 0;
  let atrasadas = 0;
  for (const t of tarefas) {
    const concluida = t.status === "concluida";
    if (concluida && dentro(t.concluidaEm)) concluidas++;
    if (t.status === "cancelada" || !dentro(t.venceEm)) continue;
    const prazo = Date.parse(t.venceEm!);
    const passou = concluida
      ? !!t.concluidaEm && Date.parse(t.concluidaEm) > prazo
      : prazo < agora.getTime();
    if (passou) atrasadas++;
  }
  return { concluidas, atrasadas };
}
