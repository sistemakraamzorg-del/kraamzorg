// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { SessaoVenda } from "@/lib/dados/tipos-venda";
import { separarAgenda } from "../agenda";
import { gruposDaSemana } from "../agenda-semana";
import { ProximasReunioes } from "./proximas-reunioes";

// Terça, 29/09/2026, 12:00 em Brasília.
const AGORA = new Date("2026-09-29T15:00:00Z");
const HOJE = "2026-09-29";

function sessao(parcial: Partial<SessaoVenda>): SessaoVenda {
  return {
    id: crypto.randomUUID(),
    familiaId: crypto.randomUUID(),
    nomeFamilia: "Família Teste Dália",
    estadoSensivel: "normal",
    dpp: null,
    dataNascimento: null,
    agendadaPara: "2026-09-30T13:00:00Z",
    status: "agendada",
    realizadaEm: null,
    linkReuniao: null,
    opcoesInformadas: null,
    parceiroPresente: null,
    conduzidaPor: null,
    conduzidaPorNome: null,
    criadoEm: "2026-09-20T12:00:00Z",
    podeVerGravacao: false,
    gravacaoRegistrada: null,
    agendadaPor: "humano",
    lembreteEnviadoEm: null,
    resultado: null,
    resumoIsadora: null,
    conversaCom: "isadora",
    ...parcial,
  };
}

describe("reuniões marcadas na Agenda da Edilaine (Revisão 2, ação 4)", () => {
  it("cada reunião marcada ganha o Reagendar, e a URL leva só o id da reunião", () => {
    const a = sessao({ nomeFamilia: "Família Teste Jade" });
    const b = sessao({ agendadaPara: "2026-10-01T14:00:00Z" });
    const { proximas } = separarAgenda([a, b], AGORA);
    render(<ProximasReunioes grupos={proximas} hoje={HOJE} />);
    const botoes = screen.getAllByRole("link", { name: "Reagendar" });
    expect(botoes).toHaveLength(2);
    expect(botoes[0]).toHaveAttribute(
      "href",
      `/sessoes-venda/agenda/reagendar?sessao=${a.id}`,
    );
    for (const botao of botoes) {
      expect(botao.getAttribute("href")).not.toMatch(/Fam|Teste|Jade/);
    }
  });

  it("reunião com o freio acionado aparece sem Reagendar", () => {
    const freio = sessao({ estadoSensivel: "bloqueio_total" });
    const { proximas } = separarAgenda([freio], AGORA);
    render(<ProximasReunioes grupos={proximas} hoje={HOJE} />);
    expect(screen.queryByRole("link", { name: "Reagendar" })).toBeNull();
    expect(screen.getByText("Freio")).toBeInTheDocument();
  });

  it("a lista da semana só traz os dias de segunda a domingo", () => {
    const dentro = sessao({ agendadaPara: "2026-10-04T13:00:00Z" }); // domingo
    const fora = sessao({ agendadaPara: "2026-10-05T13:00:00Z" }); // segunda seguinte
    const { proximas } = separarAgenda([dentro, fora], AGORA);
    const semana = gruposDaSemana(proximas, "2026-09-28");
    expect(semana.map((g) => g.dia)).toEqual(["2026-10-04"]);
    expect(gruposDaSemana(proximas, "2026-10-05").map((g) => g.dia)).toEqual([
      "2026-10-05",
    ]);
  });
});
