// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const marcar = vi.fn();
vi.mock("@/modules/crm/proposta/acoes", () => ({
  acaoMarcarFechado: (...args: unknown[]) => marcar(...args),
}));

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BotaoMarcarFechado, podeMarcarFechado } from "./botao-marcar-fechado";

const ids = {
  oportunidadeId: "00000000-0000-4000-8000-000000000007",
  familiaId: "00000000-0000-4000-8000-000000000006",
  nomeFamilia: "Família Teste Gruta",
};

describe("Marcar como fechado (respostas Camila 18/12)", () => {
  it("aparece de qualificado, nutrição e negociação; não depois do ganho", () => {
    expect(podeMarcarFechado(1, "qualificado", ["comercial"])).toBe(true);
    expect(podeMarcarFechado(1, "nutricao", ["diretoria"])).toBe(true);
    expect(podeMarcarFechado(2, "em_negociacao", ["comercial"])).toBe(true);
    expect(podeMarcarFechado(2, "ganho", ["comercial"])).toBe(false);
    expect(podeMarcarFechado(1, "novo", ["comercial"])).toBe(false);
    expect(podeMarcarFechado(1, "qualificado", ["financeiro"])).toBe(false);
  });

  it("pede confirmação antes de chamar a ação e mostra o erro em português", async () => {
    marcar.mockResolvedValueOnce({
      ok: false,
      erro: "Esta proposta tem desconto ou condição que pede a aprovação da diretoria.",
    });
    const usuario = userEvent.setup();
    render(<BotaoMarcarFechado {...ids} />);

    await usuario.click(
      screen.getByRole("button", { name: "Marcar como fechado" }),
    );
    expect(marcar).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent(/Ganho/);

    await usuario.click(screen.getByRole("button", { name: "Sim, fechar" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /aprovação da diretoria/,
      ),
    );
    expect(marcar).toHaveBeenCalledWith(ids.oportunidadeId, ids.familiaId);
  });

  it("deu certo: mostra o texto para a família e o caminho do WhatsApp", async () => {
    marcar.mockResolvedValueOnce({
      ok: true,
      tarefaId: "t",
      expiraEm: "2026-12-20T12:00:00Z",
      texto: "Oi, Juliana. Segue o link: http://x/formulario/abc",
      whatsapp: "https://wa.me/5511900000308?text=oi",
      motivoSemWhatsapp: null,
    });
    const usuario = userEvent.setup();
    render(<BotaoMarcarFechado {...ids} />);
    await usuario.click(
      screen.getByRole("button", { name: "Marcar como fechado" }),
    );
    await usuario.click(screen.getByRole("button", { name: "Sim, fechar" }));
    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: /Abrir no WhatsApp/ }),
      ).toHaveAttribute("href", "https://wa.me/5511900000308?text=oi"),
    );
    expect(screen.getByText(/Segue o link/)).toBeInTheDocument();
  });
});
