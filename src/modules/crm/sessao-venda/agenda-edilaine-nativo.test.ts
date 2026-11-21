import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A tela "Agenda da Edilaine" com o motor nativo (R7, D-31 e D-32): fala com o
// módulo da agenda do agente quando parametro.agente_motor = 'nativo' e as
// variáveis GOOGLE_* existem; com 'n8n', segue o webhook de sempre.
const motorDoAgente = vi.fn();
const executarAgendaEquipe = vi.fn();
vi.mock("@/modules/isadora/agenda/motor", () => ({ motorDoAgente: (...a: unknown[]) => motorDoAgente(...a) }));
vi.mock("@/modules/isadora/agenda", () => ({ executarAgendaEquipe: (...a: unknown[]) => executarAgendaEquipe(...a) }));

import { agendaConectada, desfazerNoCalendario, horariosLivres, marcarNoCalendario } from "./agenda-edilaine";

const AMBIENTE = { ...process.env };
const GOOGLE = {
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "segredo",
  GOOGLE_REFRESH_TOKEN: "refresh",
  GOOGLE_CALENDAR_ID: "agenda@exemplo.invalid",
};

beforeEach(() => {
  delete process.env.AGENDA_EDILAINE_URL;
  delete process.env.AGENDA_EDILAINE_SEGREDO;
  delete process.env.KZ_DADOS;
  motorDoAgente.mockReset();
  executarAgendaEquipe.mockReset();
});

afterEach(() => {
  process.env = { ...AMBIENTE };
  vi.unstubAllGlobals();
});

describe("agenda da equipe com o motor nativo", () => {
  it("motor nativo e Google do servidor: horários, marcar e desfazer vão ao módulo, sem webhook", async () => {
    Object.assign(process.env, GOOGLE);
    motorDoAgente.mockResolvedValue("nativo");
    const fetchFalso = vi.fn();
    vi.stubGlobal("fetch", fetchFalso);
    executarAgendaEquipe
      .mockResolvedValueOnce({ ok: true, estado: "horarios", horarios: [] })
      .mockResolvedValueOnce({ ok: true, estado: "marcada", evento_id: "equipe1", link: "https://meet.google.com/abc", inicio: "2026-11-24T12:00:00.000Z" })
      .mockResolvedValueOnce({ ok: true, estado: "desfeita" });

    expect(agendaConectada()).toBe(true);
    expect(await horariosLivres("2026-11-24", "2026-11-30")).toEqual({ ok: true, horarios: [] });
    expect(
      await marcarNoCalendario({ pedidoId: "a0000000-0000-4000-8000-000000000001", inicio: "2026-11-24T12:00:00.000Z", email: "carla@example.com" }),
    ).toEqual({ ok: true, eventoId: "equipe1", link: "https://meet.google.com/abc", inicio: "2026-11-24T12:00:00.000Z" });
    expect(await desfazerNoCalendario("equipe1")).toBe(true);

    expect(executarAgendaEquipe.mock.calls.map((c) => (c[0] as { operacao: string }).operacao)).toEqual(["horarios", "marcar", "desfazer"]);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("erro do módulo vira o erro conhecido da tela", async () => {
    Object.assign(process.env, GOOGLE);
    motorDoAgente.mockResolvedValue("nativo");
    executarAgendaEquipe.mockResolvedValue({ ok: false, erro: "agenda_indisponivel" });
    expect(await horariosLivres("2026-11-24", "2026-11-30")).toEqual({ ok: false, erro: "agenda_indisponivel" });
  });

  it("motor n8n: mesmo com o Google configurado, a tela segue o webhook", async () => {
    Object.assign(process.env, GOOGLE);
    process.env.AGENDA_EDILAINE_URL = "https://n8n.exemplo.invalid/webhook/x";
    process.env.AGENDA_EDILAINE_SEGREDO = "segredo-de-teste";
    motorDoAgente.mockResolvedValue("n8n");
    const chamada = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, horarios: [] }), { status: 200 }));
    vi.stubGlobal("fetch", chamada);
    expect(await horariosLivres("2026-11-24", "2026-11-30")).toEqual({ ok: true, horarios: [] });
    expect(chamada).toHaveBeenCalledTimes(1);
    expect(executarAgendaEquipe).not.toHaveBeenCalled();
  });

  it("sem as variáveis do Google, nem consulta o motor: segue o webhook (ou não conectada)", async () => {
    expect(await horariosLivres("2026-11-24", "2026-11-30")).toEqual({ ok: false, erro: "nao_conectada" });
    expect(motorDoAgente).not.toHaveBeenCalled();
    expect(executarAgendaEquipe).not.toHaveBeenCalled();
  });
});
