// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { CartaoPipelineTela } from "../tipos";
import type { ColunaConfig } from "../colunas";
import { QuadroPipeline } from "./quadro-pipeline";

vi.mock("./menu-mover", () => ({ MenuMover: () => null }));
vi.mock("../acoes", () => ({ acaoTransicionar: async () => ({}) }));

const base: CartaoPipelineTela = {
  oportunidadeId: "o1",
  familiaId: "f1",
  nomeFamilia: "Família Teste",
  pipeline: 1,
  estagioP1: "qualificado",
  estagioP2: null,
  classificacao: null,
  score: null,
  responsavelId: null,
  dpp: null,
  dataNascimento: null,
  cidade: null,
  uf: null,
  bairro: null,
  estadoSensivel: "normal",
  proximoContatoEm: null,
  pdfEnviadoEm: null,
  motivoPerda: null,
  atualizadoEm: "2026-10-02T10:00:00Z",
  transferenciaAberta: false,
  idadeGestacional: null,
  tempoNoEstagio: "Hoje",
  situacaoSessao: null,
  pendencias: null,
};
const cartao = (p: Partial<CartaoPipelineTela>): CartaoPipelineTela => ({
  ...base,
  ...p,
});

describe("quadro com colunas que juntam etapas (R6c, ação 10)", () => {
  it("quadro de entrada: etapas juntas viram uma coluna só, e a coluna de sessão não realizada segue a coluna da Sessão agendada, mesmo sem ela ser a primeira", () => {
    const colunas: ColunaConfig[] = [
      { estagios: ["novo"], visivel: true },
      {
        estagios: ["qualificado", "sessao_venda_agendada"],
        rotulo: "Pronta para a sessão",
        visivel: true,
      },
      { estagios: ["perdido"], visivel: true },
    ];
    render(
      <QuadroPipeline
        pipeline={1}
        papeis={[]}
        colunas={colunas}
        cartoes={[
          cartao({ oportunidadeId: "a", nomeFamilia: "Família Aroeira" }),
          cartao({
            oportunidadeId: "b",
            nomeFamilia: "Família Buriti",
            estagioP1: "sessao_venda_agendada",
          }),
          cartao({
            oportunidadeId: "c",
            nomeFamilia: "Família Cedro",
            estagioP1: "qualificado",
            situacaoSessao: "nao_compareceu",
          }),
        ]}
      />,
    );
    const titulos = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent ?? "");
    const i = titulos.findIndex((t) => t.includes("Pronta para a sessão"));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(titulos[i + 1]).toMatch(/Sessão não realizada/);
    expect(screen.getByText("Família Aroeira")).toBeTruthy();
    expect(screen.getByText("Família Buriti")).toBeTruthy();
    // a família da coluna virtual aparece uma vez só
    expect(screen.getAllByText("Família Cedro")).toHaveLength(1);
    // quem é de outra etapa dentro da coluna que junta mostra a etapa dele
    expect(screen.getAllByText("Sessão agendada").length).toBeGreaterThan(0);
  });

  it("Atendimento liberado só recolhe quando é a única etapa da coluna", () => {
    const familia = (id: string, estagioP2: CartaoPipelineTela["estagioP2"]) =>
      cartao({
        oportunidadeId: id,
        nomeFamilia: `Família ${id}`,
        pipeline: 2,
        estagioP1: null,
        estagioP2,
      });
    const cartoes = [
      familia("Lima", "atendimento_liberado"),
      familia("Mata", "bebe_nasceu"),
    ];
    const { unmount } = render(
      <QuadroPipeline
        pipeline={2}
        papeis={[]}
        cartoes={cartoes}
        colunas={[
          {
            estagios: ["bebe_nasceu", "atendimento_liberado"],
            rotulo: "Juntas",
            visivel: true,
          },
          { estagios: ["proposta_enviada"], visivel: true },
        ]}
      />,
    );
    // juntas: os dois cartões aparecem, nenhum fica escondido
    expect(screen.getByText("Família Lima")).toBeTruthy();
    expect(screen.getByText("Família Mata")).toBeTruthy();
    unmount();

    render(
      <QuadroPipeline
        pipeline={2}
        papeis={[]}
        cartoes={cartoes}
        colunas={[
          { estagios: ["bebe_nasceu"], visivel: true },
          { estagios: ["atendimento_liberado"], visivel: true },
        ]}
      />,
    );
    // sozinha, a coluna continua recolhida como antes (K-01)
    expect(screen.queryByText("Família Lima")).toBeNull();
    expect(screen.getByText(/já segue no Atendimento/)).toBeTruthy();
  });

  it("coluna escondida e vazia some; com família, continua aparecendo", () => {
    const colunas: ColunaConfig[] = [
      { estagios: ["novo"], rotulo: "Chegada", visivel: false },
      { estagios: ["qualificado"], rotulo: "Qualificada", visivel: false },
      { estagios: ["perdido"], visivel: true },
    ];
    render(
      <QuadroPipeline
        pipeline={1}
        papeis={[]}
        colunas={colunas}
        cartoes={[cartao({})]}
      />,
    );
    const titulos = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent ?? "");
    expect(titulos.some((t) => t.includes("Chegada"))).toBe(false);
    expect(titulos.some((t) => t.includes("Qualificada"))).toBe(true);
  });
});
