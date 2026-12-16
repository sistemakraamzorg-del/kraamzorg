// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const criarPacote = vi.fn();
const atualizar = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: atualizar }),
}));
vi.mock("../acoes", () => ({ acaoSalvarProposta: async () => ({}) }));
vi.mock("@/modules/configuracoes/acoes/pacotes", () => ({
  criarPacoteAction: (anterior: unknown, formulario: FormData) =>
    criarPacote(anterior, formulario),
}));

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PacoteProposta, Proposta } from "@/lib/dados/tipos-venda";
import { FormularioProposta } from "./formulario-proposta";

/**
 * Pacote sob medida criado dentro da proposta: o formulário curto usa a ação
 * de Configurações, e o pacote novo já fica marcado quando a lista volta.
 */

const ESSENCIAL: PacoteProposta = {
  pacoteVersaoId: "versao-essencial",
  pacoteId: "pacote-essencial",
  nome: "Essencial",
  linha: null,
  dias: 6,
  gemelar: true,
  horasPorVisita: 5,
  valorCentavos: 420000,
  parcelasMaxSemJuros: 3,
  sobMedida: false,
  taxaCentavos: 0,
};

const NOVO: PacoteProposta = {
  ...ESSENCIAL,
  pacoteVersaoId: "versao-nova",
  pacoteId: "pacote-novo",
  nome: "Essencial 8 dias",
  dias: 8,
  sobMedida: true,
};

function proposta(pacotes: PacoteProposta[]): Proposta {
  return {
    oportunidade: {
      id: "oportunidade-1",
      familiaId: "familia-1",
      pipeline: 2,
      estagioP1: null,
      estagioP2: "em_negociacao",
      paraQuem: "propria",
      pagadorPessoaId: null,
      condicaoId: null,
      descontoPct: 0,
      planoInteressePacoteId: null,
      precisaAprovacao: false,
      descontoAprovado: false,
      descontoAprovadoPorNome: null,
    },
    familia: {
      id: "familia-1",
      nome: "Família Fictícia",
      dpp: null,
      dataNascimento: null,
      gemelar: true,
      estadoSensivel: "normal" as Proposta["familia"]["estadoSensivel"],
      naoContatar: false,
      cidade: null,
    },
    pessoas: [],
    pacotes,
    condicoes: [],
    contrato: null,
    formularioValidadeHoras: null,
    podeEditar: true,
    podeAprovar: true,
  };
}

beforeEach(() => {
  criarPacote.mockReset();
  atualizar.mockReset();
});

describe("pacote sob medida na proposta", () => {
  it("quem não cria pacote não vê o botão", () => {
    render(
      <FormularioProposta
        proposta={proposta([ESSENCIAL])}
        temContrato={false}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Criar pacote sob medida" }),
    ).toBeNull();
  });

  it("cria pela ação de Configurações e marca o pacote novo", async () => {
    criarPacote.mockResolvedValue({ sucesso: "ok", pacoteId: "pacote-novo" });
    const usuario = userEvent.setup();
    const { rerender } = render(
      <FormularioProposta
        proposta={proposta([ESSENCIAL])}
        temContrato={false}
        podeCriarPacote
      />,
    );

    await usuario.click(
      screen.getByRole("button", { name: "Criar pacote sob medida" }),
    );
    await usuario.type(screen.getByLabelText(/Nome/), "Essencial 8 dias");
    await usuario.type(screen.getByLabelText(/Dias/), "8");
    await usuario.type(screen.getByLabelText(/Preço/), "5600,00");
    await usuario.click(screen.getByRole("button", { name: "Criar pacote" }));

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    const enviado = criarPacote.mock.calls[0]![1] as FormData;
    expect(Object.fromEntries(enviado)).toMatchObject({
      nome: "Essencial 8 dias",
      dias: "8",
      valor: "5600,00",
      sobMedida: "sim",
      // do tipo da família, senão o pacote novo não entra na lista dela
      gemelar: "sim",
      // horas e parcelas seguem o pacote que já está na proposta
      horasPorVisita: "5",
      parcelasMaxSemJuros: "3",
    });
    expect(enviado.get("vigenciaInicio")).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    rerender(
      <FormularioProposta
        proposta={proposta([ESSENCIAL, NOVO])}
        temContrato={false}
        podeCriarPacote
      />,
    );
    await waitFor(() =>
      expect(
        (
          screen.getByRole("radio", {
            name: /Essencial 8 dias/,
          }) as HTMLInputElement
        ).checked,
      ).toBe(true),
    );
  });

  it("mostra o erro da ação e não fecha o formulário", async () => {
    criarPacote.mockResolvedValue({ erro: "A diretoria faz essa alteração." });
    const usuario = userEvent.setup();
    render(
      <FormularioProposta
        proposta={proposta([ESSENCIAL])}
        temContrato={false}
        podeCriarPacote
      />,
    );
    await usuario.click(
      screen.getByRole("button", { name: "Criar pacote sob medida" }),
    );
    await usuario.type(screen.getByLabelText(/Nome/), "Essencial 8 dias");
    await usuario.type(screen.getByLabelText(/Dias/), "8");
    await usuario.type(screen.getByLabelText(/Preço/), "5600,00");
    await usuario.click(screen.getByRole("button", { name: "Criar pacote" }));
    expect(
      await screen.findByText("A diretoria faz essa alteração."),
    ).toBeTruthy();
    expect(atualizar).not.toHaveBeenCalled();

    // Fechar devolve o foco ao botão que abriu (o diálogo não tem gatilho).
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Criar pacote sob medida" }),
      ),
    );
  });
});
