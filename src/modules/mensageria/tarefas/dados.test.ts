// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const verificar = vi.fn();
const listarTarefas = vi.fn();

vi.mock("@/lib/dados/fabrica", () => ({
  obterRepositorios: async () => ({ tarefas: { listarTarefas } }),
}));
vi.mock("./verificador-freio", () => ({
  criarVerificadorFreio: () => verificar,
  codigoSensivel: (c?: string) => Boolean(c?.startsWith("freio_")),
}));

import type { Tarefa } from "@/lib/dados/tipos";
import { carregarMetricasTarefas, listarTarefasTela } from "./dados";
import { resolverPeriodo } from "@/lib/periodo";

function tarefa(
  id: string,
  familiaId: string,
  categoria?: "operacional" | "conteudo",
): Tarefa {
  return {
    id,
    tipo: "nutricao_contato",
    titulo: `Tarefa ${id}`,
    prioridade: "normal",
    status: "aberta",
    venceEm: null,
    familiaId,
    nomeFamilia: null,
    responsavelId: null,
    papelResponsavel: "comercial",
    payload: {
      textoSugerido: "Oi!",
      telefoneE164: "+5511900000001",
      ...(categoria ? { categoria } : {}),
    },
    criadoEm: "2026-11-16T12:00:00.000Z",
  };
}

describe("listarTarefasTela: freio conferido uma vez por família e categoria", () => {
  beforeEach(() => {
    verificar.mockReset();
    listarTarefas.mockReset();
    verificar.mockResolvedValue({ pode: true, motivo: "" });
  });

  it("três tarefas da mesma família e categoria perguntam ao freio uma vez", async () => {
    listarTarefas.mockResolvedValue([
      tarefa("t1", "f1"),
      tarefa("t2", "f1"),
      tarefa("t3", "f1"),
    ]);
    const tela = await listarTarefasTela(new Date("2026-11-16T15:00:00Z"));
    expect(verificar).toHaveBeenCalledTimes(1);
    expect(tela.total).toBe(3);
    const todas = tela.grupos.flatMap((g) => g.tarefas);
    expect(todas).toHaveLength(3);
    expect(todas.every((t) => t.podeEnviarMensagem)).toBe(true);
  });

  it("família ou categoria diferente pergunta de novo", async () => {
    listarTarefas.mockResolvedValue([
      tarefa("t1", "f1", "conteudo"),
      tarefa("t2", "f1", "operacional"),
      tarefa("t3", "f2", "conteudo"),
    ]);
    await listarTarefasTela(new Date("2026-11-16T15:00:00Z"));
    expect(verificar).toHaveBeenCalledTimes(3);
  });

  it("a recusa vale para todas as tarefas da família e nada fica liberado por engano", async () => {
    verificar.mockResolvedValue({
      pode: false,
      motivo: "O freio está em bloqueio total.",
      codigo: "freio_bloqueio_total",
    });
    listarTarefas.mockResolvedValue([tarefa("t1", "f1"), tarefa("t2", "f1")]);
    const tela = await listarTarefasTela(new Date("2026-11-16T15:00:00Z"));
    const todas = tela.grupos.flatMap((g) => g.tarefas);
    expect(verificar).toHaveBeenCalledTimes(1);
    expect(todas.every((t) => !t.podeEnviarMensagem)).toBe(true);
    expect(todas.every((t) => t.bloqueioSensivel)).toBe(true);
  });

  it("não guarda nada entre duas aberturas da tela: o freio é reconsultado", async () => {
    listarTarefas.mockResolvedValue([tarefa("t1", "f1")]);
    await listarTarefasTela(new Date("2026-11-16T15:00:00Z"));
    await listarTarefasTela(new Date("2026-11-16T15:00:05Z"));
    expect(verificar).toHaveBeenCalledTimes(2);
  });
});

describe("carregarMetricasTarefas: a mesma consulta no período e no anterior", () => {
  it("pede ao repositório só o intervalo de cada período", async () => {
    listarTarefas.mockReset();
    listarTarefas.mockResolvedValue([
      {
        ...tarefa("t1", "f1"),
        status: "concluida",
        venceEm: "2026-12-10T12:00:00-03:00",
        concluidaEm: "2026-12-11T12:00:00-03:00",
      },
    ]);
    const periodo = resolverPeriodo({}, "30d", "2026-12-19");
    const m = await carregarMetricasTarefas(
      periodo,
      new Date("2026-12-19T15:00:00-03:00"),
    );
    expect(listarTarefas).toHaveBeenCalledWith({
      periodo: { desde: "2026-11-20", ate: "2026-12-19" },
    });
    expect(listarTarefas).toHaveBeenCalledWith({
      periodo: { desde: "2026-10-21", ate: "2026-11-19" },
    });
    expect(m.atual).toEqual({ concluidas: 1, atrasadas: 1 });
    // A tarefa devolvida (mock) está fora do anterior: nada conta lá.
    expect(m.anterior).toEqual({ concluidas: 0, atrasadas: 0 });
  });
});
