// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ResumoConversa } from "@/lib/dados/tipos";
import {
  BotaoReagendar,
  caminhoReagendar,
  conversaParaReagendar,
  podeReagendar,
} from "./agenda-reagendar";

const SESSAO = "11111111-1111-4111-8111-111111111111";
const FAMILIA = "22222222-2222-4222-8222-222222222222";
const CONVERSA = "33333333-3333-4333-8333-333333333333";

describe("Reagendar (PRD 11.14, D-22; Revisão 2, ação 4)", () => {
  it("o botão leva à rota de reagendar só com o id da reunião", () => {
    expect(caminhoReagendar(SESSAO)).toBe(
      `/sessoes-venda/agenda/reagendar?sessao=${SESSAO}`,
    );
    render(<BotaoReagendar sessaoId={SESSAO} />);
    const link = screen.getByRole("link", { name: "Reagendar" });
    expect(link).toHaveAttribute("href", caminhoReagendar(SESSAO));
  });

  it("só reunião ainda marcada pode ser reagendada, e nunca com o freio acionado", () => {
    expect(
      podeReagendar({ status: "agendada", estadoSensivel: "normal" }),
    ).toBe(true);
    for (const status of [
      "realizada",
      "cancelada",
      "nao_compareceu",
    ] as const) {
      expect(podeReagendar({ status, estadoSensivel: "normal" })).toBe(false);
    }
    for (const estadoSensivel of [
      "bloqueio_total",
      "encerrado_sensivel",
    ] as const) {
      expect(podeReagendar({ status: "agendada", estadoSensivel })).toBe(false);
    }
  });

  it("abre a conversa mais recente da família; sem conversa, devolve null", async () => {
    const listarConversas = vi.fn(async () => [
      { id: CONVERSA } as ResumoConversa,
    ]);
    expect(await conversaParaReagendar({ listarConversas }, FAMILIA)).toBe(
      CONVERSA,
    );
    expect(listarConversas).toHaveBeenCalledWith({
      familiaId: FAMILIA,
      limite: 1,
    });
    expect(
      await conversaParaReagendar({ listarConversas: async () => [] }, FAMILIA),
    ).toBeNull();
  });
});
