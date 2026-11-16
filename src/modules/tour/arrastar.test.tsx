import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/inicio",
  useSearchParams: () => new URLSearchParams(),
}));

import { CartaoTour, limitarDeslocamento } from "./cartao-tour";
import { montarTour } from "./montar";
import { TEXTOS_TOUR } from "./passos";

/**
 * R6, ação 45 (PRD 20, item 7 [v4.8]): a pessoa move o cartão do tour para
 * ver o que estava embaixo dele, e no passo seguinte ele volta ao lugar
 * padrão. O jsdom não entrega coordenada de ponteiro nem tamanho de tela de
 * verdade: a conta do arrasto é provada na função pura, e a alça, pelo teclado.
 */

const TELA = { x: 0, y: 0, width: 390, height: 800 };
const CARTAO = { width: 358, height: 300 };

describe("arrastar o cartão do tour", () => {
  it("o deslocamento pedido vale quando o cartão continua dentro da tela", () => {
    expect(
      limitarDeslocamento({ top: 100, left: 16 }, CARTAO, TELA, {
        dx: 0,
        dy: 120,
      }),
    ).toEqual({ dx: 0, dy: 120 });
  });

  it("o cartão nunca sai da tela: para na margem de 16 px de cada lado", () => {
    const origem = { top: 100, left: 16 };
    // para baixo e para a direita
    expect(
      limitarDeslocamento(origem, CARTAO, TELA, { dx: 900, dy: 900 }),
    ).toEqual({ dx: 0, dy: 800 - 16 - 300 - 100 });
    // para cima e para a esquerda
    expect(
      limitarDeslocamento(origem, CARTAO, TELA, { dx: -900, dy: -900 }),
    ).toEqual({ dx: 0, dy: 16 - 100 });
  });

  it("respeita a parte visível da tela com zoom (tela deslocada)", () => {
    expect(
      limitarDeslocamento(
        { top: 300, left: 200 },
        { width: 100, height: 100 },
        { x: 50, y: 40, width: 400, height: 400 },
        { dx: -1000, dy: -1000 },
      ),
    ).toEqual({ dx: 50 + 16 - 200, dy: 40 + 16 - 300 });
  });

  it("cartão maior que a tela fica preso no alto e à esquerda", () => {
    expect(
      limitarDeslocamento(
        { top: 16, left: 16 },
        { width: 500, height: 900 },
        TELA,
        { dx: 40, dy: 40 },
      ),
    ).toEqual({ dx: 0, dy: 0 });
  });

  it("o cartão tem a alça de mover, e nela as setas movem o cartão em vez de trocar de passo", () => {
    const passos = montarTour(["comercial"]);
    const aoAvancar = vi.fn();
    const aoVoltar = vi.fn();
    const comuns = {
      total: passos.length,
      caminhoAtual: "/inicio",
      aoVoltar,
      aoAvancar,
      aoPular: vi.fn(),
      aoConcluir: vi.fn(),
      aoRever: vi.fn(),
    };
    const { rerender } = render(
      <CartaoTour passo={passos[1]!} indice={1} {...comuns} />,
    );
    const alca = screen.getByTitle(TEXTOS_TOUR.mover);
    expect(alca.getAttribute("data-tour-alca")).toBe("");
    expect(alca.className).toContain("touch-none");
    expect(alca.textContent).toContain(TEXTOS_TOUR.passoDe(2, passos.length));

    fireEvent.keyDown(alca, { key: "ArrowRight" });
    fireEvent.keyDown(alca, { key: "ArrowLeft" });
    expect(aoAvancar).not.toHaveBeenCalled();
    expect(aoVoltar).not.toHaveBeenCalled();

    // fora da alça, a seta continua trocando de passo
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    expect(aoAvancar).toHaveBeenCalledTimes(1);

    // passo seguinte: a alça continua lá, com o cartão no lugar padrão
    rerender(<CartaoTour passo={passos[2]!} indice={2} {...comuns} />);
    expect(screen.getByTitle(TEXTOS_TOUR.mover).textContent).toContain(
      TEXTOS_TOUR.passoDe(3, passos.length),
    );
  });
});
