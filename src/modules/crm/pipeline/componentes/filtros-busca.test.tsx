// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { FiltrosPipeline } from "./filtros-pipeline";
import { FiltrosSomenteLeitura } from "./filtros-somente-leitura";

vi.mock("../acoes-busca", () => ({ filtrarPipeline: vi.fn() }));

/** LGPD-03: nenhum formulário GET leva o termo da busca para o endereço. */
function semBuscaEmGet(raiz: HTMLElement) {
  const campos = raiz.querySelectorAll('[name="busca"]');
  expect(campos.length).toBeGreaterThan(0);
  for (const campo of campos) {
    expect(campo.closest("form")?.getAttribute("method") ?? "").not.toBe("get");
  }
  for (const f of raiz.querySelectorAll('form[method="get"]')) {
    expect(f.querySelector('[name="busca"]')).toBeNull();
  }
}

describe("filtros do pipeline: o termo da busca fica fora da URL", () => {
  it("barra do computador e busca do celular (abas 1 e 2)", () => {
    const { container } = render(
      <FiltrosPipeline
        pipeline={1}
        regioes={[]}
        valores={{ busca: "Aurora", chaveBusca: "k1", regiaoId: "r1" }}
      />,
    );
    semBuscaEmGet(container);
    expect(container.innerHTML).not.toContain("busca=");
  });

  it("abas 3 e 4", () => {
    const { container } = render(
      <FiltrosSomenteLeitura pipeline={3} regioes={[]} busca="Aurora" />,
    );
    semBuscaEmGet(container);
  });
});
