// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));
const confirmar = vi.fn(async (_pedido: unknown) => ({
  ok: true as const,
  mudou: true,
}));
const decidir = vi.fn(async (_pedido: unknown) => ({ ok: true as const }));
vi.mock("../acoes-extracao", () => ({
  acaoBuscarDadosNaTranscricao: vi.fn(),
  acaoConfirmarSugestaoSessao: (pedido: unknown) => confirmar(pedido),
  acaoDecidirSugestao: (pedido: unknown) => decidir(pedido),
}));

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  QuadroExtracao,
  SugestaoExtracao,
} from "@/lib/dados/tipos-transcricao";
import { PainelSugestoes } from "./painel-sugestoes";

/**
 * Tela da conversa de orientação (R6c, ações 16 e 17): quem conduziu, a
 * coordenação e a diretoria confirmam cada sugestão. A DPP mostra a atual e a
 * nova e deixa escolher; endereço e origem só vão para a entrevista.
 */

const SESSAO = "33333333-3333-4333-8333-333333333333";
const CAMINHO = `/sessoes-venda/${SESSAO}`;

const sugestao = (
  id: string,
  campo: string,
  valor: string,
  extra: Partial<SugestaoExtracao> = {},
): SugestaoExtracao => ({
  id,
  campo,
  valor,
  trecho: null,
  status: "pendente",
  origem: "sessao",
  criadoEm: null,
  decididoEm: null,
  sessaoVendaId: SESSAO,
  aplicadaEm: null,
  familiaAtualizadaEm: null,
  ...extra,
});

const quadro = (sugestoes: SugestaoExtracao[]): QuadroExtracao => ({
  ativa: true,
  campos: [
    {
      campo: "B.data_provavel_do_parto",
      bloco: "B",
      id: "data_provavel_do_parto",
      rotulo: "Data provável do parto",
      tipo: "data",
      opcoes: [],
      destino: "familia_dpp",
    },
    {
      campo: "C.sexo_do_bebe",
      bloco: "C",
      id: "sexo_do_bebe",
      rotulo: "Sexo do bebê",
      tipo: "texto",
      opcoes: [],
      destino: null,
    },
    {
      campo: "C.endereco_completo",
      bloco: "C",
      id: "endereco_completo",
      rotulo: "Endereço completo",
      tipo: "texto_longo",
      opcoes: [],
      destino: null,
    },
  ],
  sugestoes,
});

function montar(
  sugestoes: SugestaoExtracao[],
  extra: Partial<React.ComponentProps<typeof PainelSugestoes>> = {},
) {
  render(
    <PainelSugestoes
      origem={{ sessaoVendaId: SESSAO }}
      quadro={quadro(sugestoes)}
      iaConfigurada
      temTranscricao
      caminho={CAMINHO}
      dppDaFamilia="2027-02-01"
      {...extra}
    />,
  );
}

beforeEach(() => {
  confirmar.mockClear();
  decidir.mockClear();
});

describe("PainelSugestoes na conversa de orientação", () => {
  it("DPP diferente da família: mostra a atual e a nova e confirma com a escolha", async () => {
    const usuario = userEvent.setup();
    montar([sugestao("s1", "B.data_provavel_do_parto", "2027-03-15")]);
    expect(screen.getByText(/hoje é 01\/02\/2027/)).toBeInTheDocument();
    expect(screen.getByText(/A sugerida é 15\/03\/2027/)).toBeInTheDocument();

    await usuario.click(
      screen.getByRole("button", {
        name: /Confirmar Data provável do parto e atualizar a DPP da família/,
      }),
    );
    expect(confirmar).toHaveBeenCalledWith({
      sugestaoId: "s1",
      atualizarDpp: true,
      caminho: CAMINHO,
    });
  });

  it("confirmar só para a entrevista não atualiza a família", async () => {
    const usuario = userEvent.setup();
    montar([sugestao("s1", "B.data_provavel_do_parto", "2027-03-15")]);
    await usuario.click(
      screen.getByRole("button", {
        name: /Confirmar Data provável do parto só para a entrevista/,
      }),
    );
    expect(confirmar).toHaveBeenCalledWith({
      sugestaoId: "s1",
      atualizarDpp: false,
      caminho: CAMINHO,
    });
  });

  it("campo sem destino na família só confirma para a entrevista, e o painel avisa", async () => {
    const usuario = userEvent.setup();
    montar([sugestao("s2", "C.endereco_completo", "Rua Fictícia, 10")]);
    expect(
      screen.queryByRole("button", { name: /atualizar a DPP da família/ }),
    ).toBeNull();
    expect(
      screen.getByText(/Endereço e origem não entram no cadastro da família/),
    ).toBeInTheDocument();
    await usuario.click(
      screen.getByRole("button", {
        name: /Confirmar Endereço completo só para a entrevista/,
      }),
    );
    expect(confirmar).toHaveBeenCalledWith({
      sugestaoId: "s2",
      atualizarDpp: false,
      caminho: CAMINHO,
    });
  });

  it("DPP igual à da família não oferece atualizar", () => {
    montar([sugestao("s1", "B.data_provavel_do_parto", "2027-02-01")], {
      dppDaFamilia: "2027-02-01",
    });
    expect(screen.queryByText(/hoje é/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: /atualizar a DPP da família/ }),
    ).toBeNull();
  });

  it("descartar continua disponível e uma recusa aparece com a frase do erro", async () => {
    const usuario = userEvent.setup();
    confirmar.mockResolvedValueOnce({
      ok: false,
      erro: "Essa data provável do parto está longe demais de hoje.",
    } as never);
    montar([sugestao("s1", "B.data_provavel_do_parto", "2027-03-15")]);
    await usuario.click(
      screen.getByRole("button", {
        name: /Confirmar Data provável do parto e atualizar a DPP da família/,
      }),
    );
    expect(await screen.findByText(/longe demais de hoje/)).toBeInTheDocument();
    await usuario.click(
      screen.getByRole("button", {
        name: /Descartar a sugestão de Data provável/,
      }),
    );
    expect(decidir).toHaveBeenCalledWith({
      sugestaoId: "s1",
      decisao: "descartada",
      caminho: CAMINHO,
    });
  });

  it("a confirmada mostra o que acontece com ela e some o botão de confirmar", () => {
    montar([
      sugestao("s1", "B.data_provavel_do_parto", "2027-03-15", {
        status: "confirmada",
        familiaAtualizadaEm: "2026-11-16T12:00:00Z",
      }),
      sugestao("s2", "C.sexo_do_bebe", "Menina", { status: "confirmada" }),
      sugestao("s3", "C.endereco_completo", "Rua Fictícia, 10", {
        status: "confirmada",
        aplicadaEm: "2026-11-16T13:00:00Z",
      }),
    ]);
    expect(
      screen.getByText("A DPP da família foi atualizada com esta data."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Entra na entrevista pré-natal quando ela for aberta."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Já está na entrevista pré-natal."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirmar/ })).toBeNull();
  });

  it("a coordenação que não conduziu confirma sem o botão de buscar", () => {
    montar([sugestao("s2", "C.sexo_do_bebe", "Menina")], { podeBuscar: false });
    expect(screen.queryByRole("button", { name: /Buscar/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: /Confirmar Sexo do bebê/ }),
    ).toBeInTheDocument();
  });

  it("na consulta pré-natal a confirmação continua na entrevista: só descartar aqui", () => {
    montar(
      [
        sugestao("s4", "C.sexo_do_bebe", "Menina", {
          sessaoVendaId: null,
          origem: "prenatal",
        }),
      ],
      {
        origem: {
          consultaPrenatalId: "44444444-4444-4444-8444-444444444444",
          familiaId: "55555555-5555-4555-8555-555555555555",
        },
      },
    );
    expect(screen.queryByRole("button", { name: /Confirmar/ })).toBeNull();
    expect(
      screen.getByRole("button", {
        name: /Descartar a sugestão de Sexo do bebê/,
      }),
    ).toBeInTheDocument();
  });
});
