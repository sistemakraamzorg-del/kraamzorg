import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PagamentoEquipe } from "@/lib/dados/tipos-gestao";
import { MeusPagamentos } from "./meus-pagamentos";

function pagamento(
  sobrescreve: Partial<PagamentoEquipe> = {},
): PagamentoEquipe {
  return {
    id: "p1",
    acompanhamentoId: "a1",
    profissionalId: "prof1",
    profissionalNome: "Profissional de Teste",
    familiaId: null,
    familiaNome: null,
    visitas: 8,
    horas: 48,
    valorHoraCentavos: 5000,
    valorHorasCentavos: 240000,
    ajudaDeslocamentoCentavos: 12050,
    totalCentavos: 252050,
    status: "liberado",
    motivoBloqueio: null,
    pagoEm: null,
    estadoAcompanhamento: "concluido",
    ...sobrescreve,
  };
}

describe("MeusPagamentos (portal da enfermeira)", () => {
  it("sem sinal ou com o banco fora, diz o que aconteceu e o que fazer", () => {
    render(<MeusPagamentos pagamentos={null} />);
    expect(
      screen.getByText("Os pagamentos não abriram agora"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Confira a conexão/)).toBeInTheDocument();
  });

  it("sem nenhum pagamento calculado, mostra o estado vazio em frase calma", () => {
    render(<MeusPagamentos pagamentos={[]} />);
    expect(
      screen.getByRole("heading", {
        name: "Ainda não há pagamentos calculados",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("separa o que há a receber do que já foi recebido, em reais e com a data brasileira", () => {
    render(
      <MeusPagamentos
        pagamentos={[
          pagamento({ id: "lib" }),
          pagamento({
            id: "bloq",
            status: "bloqueado",
            motivoBloqueio: "evolucao_nao_enviada",
            visitas: 4,
            horas: 24,
            totalCentavos: 100000,
            ajudaDeslocamentoCentavos: 0,
          }),
          pagamento({
            id: "pago",
            status: "pago",
            pagoEm: "2026-05-25",
            totalCentavos: 420000,
            ajudaDeslocamentoCentavos: 0,
          }),
        ]}
      />,
    );

    const aReceber = screen.getByRole("region", { name: "A receber" });
    expect(within(aReceber).getAllByRole("listitem")).toHaveLength(2);
    expect(within(aReceber).getByText("R$ 2.520,50")).toBeInTheDocument();
    expect(within(aReceber).getByText("R$ 1.000")).toBeInTheDocument();
    expect(
      within(aReceber).getByText(/ajuda de deslocamento de R\$ 120,50/),
    ).toBeInTheDocument();
    expect(
      within(aReceber).getByText(/8 visitas, 48 horas/),
    ).toBeInTheDocument();
    // O total soma só o que está liberado; o que aguarda vem em frase à parte.
    expect(
      within(aReceber).getByText(/R\$ 2\.520,50 liberado/),
    ).toBeInTheDocument();
    expect(within(aReceber).getByText(/evoluções/)).toBeInTheDocument();
    expect(
      within(aReceber).queryByText(/25\/05\/2026/),
    ).not.toBeInTheDocument();

    const recebido = screen.getByRole("region", { name: "Já recebido" });
    expect(within(recebido).getAllByRole("listitem")).toHaveLength(1);
    expect(within(recebido).getByText("R$ 4.200")).toBeInTheDocument();
    expect(within(recebido).getByText(/25\/05\/2026/)).toBeInTheDocument();
  });

  it("pagamento sem valor da hora não mostra valor zerado", () => {
    render(
      <MeusPagamentos
        pagamentos={[
          pagamento({
            status: "bloqueado",
            motivoBloqueio: "sem_valor_hora",
            valorHoraCentavos: null,
            valorHorasCentavos: 0,
            ajudaDeslocamentoCentavos: 0,
            totalCentavos: 0,
          }),
        ]}
      />,
    );
    expect(screen.queryByText(/R\$ 0/)).not.toBeInTheDocument();
    expect(screen.getByText(/valor da hora/)).toBeInTheDocument();
  });

  it("nunca mostra nome de família nem o nome da profissional", () => {
    const { container } = render(
      <MeusPagamentos
        pagamentos={[
          pagamento({ familiaNome: "Família Fictícia", familiaId: "f1" }),
        ]}
      />,
    );
    expect(container.textContent).not.toContain("Família Fictícia");
    expect(container.textContent).not.toContain("Profissional de Teste");
  });
});
