import { describe, expect, it, vi } from "vitest";
import { criarRepositoriosDemonstracao } from "@/lib/dados/demonstracao";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import { metricasTarefas } from "./metricas-periodo";

vi.mock("server-only", () => ({}));

const p = { desde: "2026-12-01", ate: "2026-12-19" };
const agora = new Date("2026-12-19T15:00:00-03:00");

describe("métricas de tarefas no período", () => {
  it("conta concluídas no período e atrasadas pelo prazo do período", () => {
    const m = metricasTarefas(
      [
        // aberta com prazo vencido no período: atrasada
        {
          status: "aberta",
          venceEm: "2026-12-10T12:00:00-03:00",
          concluidaEm: null,
        },
        // aberta com prazo ainda por vir hoje: não atrasada
        {
          status: "aberta",
          venceEm: "2026-12-19T18:00:00-03:00",
          concluidaEm: null,
        },
        // concluída depois do prazo: atrasada e concluída
        {
          status: "concluida",
          venceEm: "2026-12-05T12:00:00-03:00",
          concluidaEm: "2026-12-06T09:00:00-03:00",
        },
        // concluída no prazo: só concluída
        {
          status: "concluida",
          venceEm: "2026-12-08T12:00:00-03:00",
          concluidaEm: "2026-12-07T09:00:00-03:00",
        },
        // cancelada vencida: não conta
        {
          status: "cancelada",
          venceEm: "2026-12-03T12:00:00-03:00",
          concluidaEm: null,
        },
        // prazo fora do período (30/11 às 23h em Brasília): não conta
        {
          status: "aberta",
          venceEm: "2026-12-01T02:00:00Z",
          concluidaEm: null,
        },
      ],
      p,
      agora,
    );
    expect(m).toEqual({ concluidas: 2, atrasadas: 2 });
  });
});

describe("demonstração: listarTarefas com período", () => {
  it("traz só as tarefas criadas, com prazo ou concluídas no intervalo", async () => {
    vi.stubEnv("KZ_DADOS", "demonstracao");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "desenvolvimento");
    reiniciarLoja();
    const diretora = USUARIOS.find((u) => u.papeis.includes("diretoria"))!;
    const repos = criarRepositoriosDemonstracao({
      usuarioId: diretora.id,
      papeis: [...diretora.papeis],
      aal: "aal2",
    });
    const [t1, t2, t3] = obterLoja().tarefas;
    Object.assign(t1!, {
      criadoEm: "2026-12-05T12:00:00-03:00",
      venceEm: null,
    });
    Object.assign(t2!, {
      criadoEm: "2026-10-01T12:00:00-03:00",
      venceEm: null,
      status: "concluida",
      concluidaEm: "2026-12-02T12:00:00-03:00",
    });
    Object.assign(t3!, {
      criadoEm: "2026-10-01T12:00:00-03:00",
      venceEm: "2026-10-02T12:00:00-03:00",
    });
    const ids = (await repos.tarefas.listarTarefas({ periodo: p })).map(
      (t) => t.id,
    );
    expect(ids).toContain(t1!.id);
    expect(ids).toContain(t2!.id);
    expect(ids).not.toContain(t3!.id);
    vi.unstubAllEnvs();
  });
});
