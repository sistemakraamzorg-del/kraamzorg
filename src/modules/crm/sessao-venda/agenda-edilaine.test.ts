import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  agendaConectada,
  horariosDemonstracao,
  horariosLivres,
  marcarNoCalendario,
} from "./agenda-edilaine";
import { agruparPorDia, segundaDaSemana, somarDias } from "./agenda-semana";

const AMBIENTE = { ...process.env };

beforeEach(() => {
  delete process.env.AGENDA_EDILAINE_URL;
  delete process.env.AGENDA_EDILAINE_SEGREDO;
  delete process.env.KZ_DADOS;
});

afterEach(() => {
  process.env = { ...AMBIENTE };
  vi.unstubAllGlobals();
});

describe("semana da agenda", () => {
  it("acha a segunda-feira e soma dias sem depender do fuso", () => {
    expect(segundaDaSemana("2026-10-30")).toBe("2026-10-26");
    expect(segundaDaSemana("2026-11-01")).toBe("2026-10-26");
    expect(segundaDaSemana("2026-10-26")).toBe("2026-10-26");
    expect(somarDias("2026-10-26", 7)).toBe("2026-11-02");
  });
});

describe("conexão com o n8n", () => {
  it("sem as variáveis e fora da demonstração, a agenda não está conectada", async () => {
    expect(agendaConectada()).toBe(false);
    expect(await horariosLivres("2026-11-02", "2026-11-08")).toEqual({
      ok: false,
      erro: "nao_conectada",
    });
  });

  it("chama o webhook só com o segredo no cabeçalho e lê os horários", async () => {
    process.env.AGENDA_EDILAINE_URL = "https://n8n.exemplo.invalid/webhook/x";
    process.env.AGENDA_EDILAINE_SEGREDO = "segredo-de-teste";
    const chamada = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, horarios: [] }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", chamada);
    expect(await horariosLivres("2026-11-02", "2026-11-08")).toEqual({
      ok: true,
      horarios: [],
    });
    const [url, init] = chamada.mock.calls[0]!;
    expect(url).toBe("https://n8n.exemplo.invalid/webhook/x");
    expect(init.headers["X-Kraamzorg-Agenda"]).toBe("segredo-de-teste");
    expect(JSON.parse(init.body)).toEqual({
      operacao: "horarios",
      de: "2026-11-02",
      ate: "2026-11-08",
    });
  });

  it("marcar sem link https do Meet é falha, nunca reunião marcada", async () => {
    process.env.AGENDA_EDILAINE_URL = "https://n8n.exemplo.invalid/webhook/x";
    process.env.AGENDA_EDILAINE_SEGREDO = "segredo-de-teste";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            evento_id: "equipe1",
            link: "",
            inicio: "x",
          }),
        ),
      ),
    );
    expect(
      await marcarNoCalendario({
        pedidoId: "11111111-2222-4333-8444-555555555555",
        inicio: "2026-11-03T13:00:00.000Z",
        email: "familia@exemplo.invalid",
      }),
    ).toEqual({ ok: false, erro: "falha" });
  });

  it("n8n fora do ar vira agenda_indisponivel", async () => {
    process.env.AGENDA_EDILAINE_URL = "https://n8n.exemplo.invalid/webhook/x";
    process.env.AGENDA_EDILAINE_SEGREDO = "segredo-de-teste";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
    );
    expect(await horariosLivres("2026-11-02", "2026-11-08")).toEqual({
      ok: false,
      erro: "agenda_indisponivel",
    });
  });
});

describe("demonstração", () => {
  it("só dias úteis, dentro das faixas, e hoje só o que ainda não passou (D-22: o mesmo dia é da equipe)", () => {
    const agora = new Date("2026-10-30T12:00:00-03:00");
    const lista = horariosDemonstracao("2026-10-26", "2026-11-08", agora);
    expect(lista.every((h) => Date.parse(h.inicio) > agora.getTime())).toBe(
      true,
    );
    const dias = agruparPorDia(lista);
    expect(dias[0]!.titulo).toBe("Sexta, 30/10");
    expect(dias[0]!.horarios[0]!.texto).toBe("sexta, 30/10, às 14h");
    expect(dias.map((d) => d.chave)).not.toContain("31/10");
    expect(dias[1]!.horarios[0]!.texto).toBe("segunda, 02/11, às 9h");
    expect(lista.some((h) => h.hora === "12h")).toBe(false);
  });
});
