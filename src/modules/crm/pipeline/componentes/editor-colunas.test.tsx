// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { normalizarColunas, UNIVERSO_P1, UNIVERSO_P2 } from "../colunas";
import { EditoresColunasPipeline } from "./editor-colunas";

vi.mock("../acoes-colunas", () => ({
  salvarColunasPipelineAction: async () => ({}),
}));

const entrada = normalizarColunas(null, UNIVERSO_P1);
const venda = normalizarColunas(null, UNIVERSO_P2);

type Enviada = { rotulo?: string; estagios: string[]; visivel: boolean };

/** O valor que o formulário do quadro mandaria ao salvar. */
function enviado(pipeline: 1 | 2): Enviada[] {
  const form = document
    .querySelector(`form input[name="pipeline"][value="${pipeline}"]`)!
    .closest("form")!;
  return JSON.parse(
    form.querySelector<HTMLInputElement>('input[name="colunas"]')!.value,
  );
}

function montar(rotuloMax: number | null = 40) {
  render(
    <EditoresColunasPipeline
      entrada={entrada}
      venda={venda}
      rotuloMax={rotuloMax}
    />,
  );
  // o quadro escondido não entra na árvore de acessibilidade: as consultas
  // por papel só enxergam o quadro que está na tela
  return userEvent.setup();
}

describe("editor de colunas na tela (R6c, ação 10)", () => {
  it("abre no quadro de venda e troca para o de entrada sem perder o que já mexeu", async () => {
    const u = montar();
    expect(
      within(
        screen.getByRole("list", { name: "Colunas do quadro" }),
      ).getAllByRole("listitem").length,
    ).toBeGreaterThan(venda.length);
    await u.click(
      screen.getByRole("button", { name: "Esconder a coluna Cancelado" }),
    );
    expect(enviado(2).find((c) => c.estagios[0] === "cancelado")!.visivel).toBe(
      false,
    );

    await u.click(
      screen.getByRole("tab", { name: /1 · Entrada e qualificação/ }),
    );
    expect(
      screen.queryByRole("button", { name: "Esconder a coluna Cancelado" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Subir a coluna Novo" }),
    ).toBeTruthy();

    await u.click(
      screen.getByRole("tab", { name: /2 · Venda e pré-atendimento/ }),
    );
    // o que foi feito no quadro de venda continua lá
    expect(
      screen.getByRole("button", { name: "Mostrar a coluna Cancelado" }),
    ).toBeTruthy();
  });

  it("renomear, juntar, separar e remover mexem só na exibição e mantêm toda etapa em uma coluna", async () => {
    const u = montar();
    // renomear a coluna 2 do quadro de venda (a de Negociação)
    const nome = screen.getByRole("textbox", { name: /Nome da coluna 2/ });
    fireEvent.change(nome, { target: { value: "  Conversa de preço " } });
    expect(enviado(2)[1]!.rotulo).toBe("Conversa de preço");

    // juntar: a etapa "Negociação" vai para a primeira coluna
    await u.selectOptions(
      screen.getByRole("combobox", { name: /Etapa Negociação, na coluna/ }),
      "0",
    );
    const juntou = enviado(2);
    expect(juntou[0]!.estagios).toEqual(["proposta_enviada", "em_negociacao"]);
    expect(juntou.flatMap((c) => c.estagios)).toHaveLength(
      UNIVERSO_P2.ordem.length,
    );

    // separar: "Uma coluna só dela" devolve a etapa para uma coluna própria
    await u.selectOptions(
      screen.getByRole("combobox", { name: /Etapa Negociação, na coluna/ }),
      "propria",
    );
    expect(enviado(2)[0]!.estagios).toEqual(["proposta_enviada"]);
    expect(enviado(2)[1]!.estagios).toEqual(["em_negociacao"]);

    // remover a coluna única de assinatura e pagamento
    await u.click(
      screen.getByRole("button", {
        name: "Remover a coluna Aguardando assinatura e pagamento",
      }),
    );
    const soltas = enviado(2).filter((c) =>
      [
        "contrato_gerado",
        "aguardando_assinatura",
        "assinado",
        "cobranca_gerada",
      ].includes(c.estagios[0]!),
    );
    expect(soltas.map((c) => c.estagios)).toEqual([
      ["contrato_gerado"],
      ["aguardando_assinatura"],
      ["assinado"],
      ["cobranca_gerada"],
    ]);
  });

  it("criar coluna pede nome e etapas, e nome com travessão é recusado", async () => {
    const u = montar();
    const criar = screen.getByRole("button", {
      name: "Criar coluna",
    }) as HTMLButtonElement;
    expect(criar.disabled).toBe(true);

    const campoNome = screen.getByRole("textbox", {
      name: /Nome da nova coluna/,
    });
    fireEvent.change(campoNome, { target: { value: "Meu grupo" } });
    expect(criar.disabled).toBe(true); // falta escolher etapa
    await u.click(screen.getByRole("checkbox", { name: /^Cancelado/ }));
    await u.click(screen.getByRole("checkbox", { name: /^Distrato/ }));
    expect(criar.disabled).toBe(false);
    await u.click(criar);
    const grupo = enviado(2).find((c) => c.rotulo === "Meu grupo")!;
    expect(grupo.estagios).toEqual(["cancelado", "distrato"]);
    expect(enviado(2).flatMap((c) => c.estagios)).toHaveLength(
      UNIVERSO_P2.ordem.length,
    );

    fireEvent.change(campoNome, { target: { value: "A—B" } });
    expect(criar.disabled).toBe(true);
    expect(screen.getByText(/não leva travessão/)).toBeTruthy();
    // o limite do nome vem do parâmetro
    expect(campoNome.getAttribute("maxlength")).toBe("40");
  });

  it("nome em branco volta ao nome da etapa, e só dá para salvar depois de mudar algo", async () => {
    const u = montar();
    const salvar = screen.getByRole("button", {
      name: "Salvar as colunas",
    }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);
    fireEvent.change(
      screen.getByRole("textbox", { name: "Nome da coluna 1" }),
      {
        target: { value: "   " },
      },
    );
    expect(enviado(2)[0]).toEqual({
      estagios: ["proposta_enviada"],
      visivel: true,
    });
    await u.click(screen.getByRole("button", { name: "Voltar ao padrão" }));
    expect(salvar.disabled).toBe(true);
    await u.click(
      screen.getByRole("button", { name: "Descer a coluna Negociação" }),
    );
    expect(salvar.disabled).toBe(false);
  });

  it("renomear e escrever o nome de volta não conta como mudança, e o botão de remover só liga quando muda algo", () => {
    montar();
    const salvar = screen.getByRole("button", {
      name: "Salvar as colunas",
    }) as HTMLButtonElement;
    const nome = screen.getByRole("textbox", { name: "Nome da coluna 2" });
    fireEvent.change(nome, { target: { value: "Outro nome" } });
    expect(salvar.disabled).toBe(false);
    fireEvent.change(nome, { target: { value: "Negociação" } });
    expect(salvar.disabled).toBe(true);
    expect(
      screen.queryByText(/Há mudanças que ainda não foram salvas/),
    ).toBeNull();
    // coluna sem nome próprio e de uma etapa só: remover não mudaria nada
    expect(
      (
        screen.getByRole("button", {
          name: "Remover a coluna Intercorrência",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: "Remover a coluna Aguardando assinatura e pagamento",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("voltar ao padrão fica desligado no padrão e restaura depois de mexer", async () => {
    const u = montar();
    const voltar = () =>
      screen.getByRole("button", {
        name: "Voltar ao padrão",
      }) as HTMLButtonElement;
    expect(voltar().disabled).toBe(true);
    await u.click(
      screen.getByRole("button", { name: "Esconder a coluna Cancelado" }),
    );
    expect(voltar().disabled).toBe(false);
    await u.click(voltar());
    expect(enviado(2).every((c) => c.visivel)).toBe(true);
    expect(voltar().disabled).toBe(true);
  });
});
