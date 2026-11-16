// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado neste teste");
  },
}));

const sugestoes = vi.fn(async () => ({
  ativa: false,
  campos: [],
  sugestoes: [],
}));
const obterTranscricaoPrenatal = vi.fn(async () => null);
const confirmadasParaFicha = vi.fn(async () => [
  { id: "c1", campo: "C.sexo_do_bebe", valor: "Menina" },
]);
vi.mock("@/lib/dados/fabrica", () => ({
  obterRepositorios: async () => ({
    transcricao: { sugestoes, obterTranscricaoPrenatal, confirmadasParaFicha },
  }),
}));

import type { QuadroExtracao } from "@/lib/dados/tipos-transcricao";
import { lerTranscricaoPrenatalTela, sugestoesDoCampo } from "./transcricao";

/**
 * O que vira destaque acima do campo da entrevista (R6, ação 17): só
 * sugestão pendente, de campo ainda liberado, uma por campo.
 */

const quadro = (parcial: Partial<QuadroExtracao>): QuadroExtracao => ({
  ativa: true,
  campos: [
    {
      campo: "B.data_provavel_do_parto",
      bloco: "B",
      id: "data_provavel_do_parto",
      rotulo: "Data provável do parto",
      tipo: "data",
      opcoes: [],
    },
  ],
  sugestoes: [],
  ...parcial,
});

const sugestao = (
  id: string,
  campo: string,
  valor: string,
  status: "pendente" | "confirmada" = "pendente",
) => ({
  id,
  campo,
  valor,
  trecho: null,
  status,
  origem: "sessao" as const,
  criadoEm: null,
  decididoEm: null,
});

describe("sugestoesDoCampo", () => {
  it("desligada ou sem quadro: nenhuma sugestão chega à entrevista", () => {
    expect(sugestoesDoCampo({ quadro: null, iaConfigurada: true })).toEqual([]);
    expect(
      sugestoesDoCampo({
        quadro: quadro({
          ativa: false,
          sugestoes: [sugestao("a", "B.data_provavel_do_parto", "2027-03-15")],
        }),
        iaConfigurada: true,
      }),
    ).toEqual([]);
  });

  it("só pendente de campo liberado, a mais recente por campo, com a data legível", () => {
    const lista = sugestoesDoCampo({
      quadro: quadro({
        sugestoes: [
          sugestao("antiga", "B.data_provavel_do_parto", "2027-03-10"),
          sugestao(
            "decidida",
            "B.data_provavel_do_parto",
            "2027-03-11",
            "confirmada",
          ),
          sugestao("fora", "C.campo_retirado", "x"),
          sugestao("nova", "B.data_provavel_do_parto", "2027-03-15"),
        ],
      }),
      iaConfigurada: false,
    });
    expect(lista).toEqual([
      {
        id: "nova",
        campo: "B.data_provavel_do_parto",
        rotulo: "Data provável do parto",
        valor: "2027-03-15",
        exibicao: "15/03/2027",
        trecho: null,
        daConversa: true,
        destino: null,
      },
    ]);
  });
});

describe("lerTranscricaoPrenatalTela", () => {
  it("consulta sem data: não lê a transcrição nem as sugestões da reunião, só as da família", async () => {
    const tela = await lerTranscricaoPrenatalTela("c1", "f1", true, true);
    expect(tela.disponivel).toBe(false);
    expect(obterTranscricaoPrenatal).not.toHaveBeenCalled();
    expect(sugestoes.mock.calls).toEqual([[{ familiaId: "f1" }]]);
  });

  it("consulta com data: lê a transcrição, as sugestões da reunião e as da família", async () => {
    sugestoes.mockClear();
    const tela = await lerTranscricaoPrenatalTela("c1", "f1", true);
    expect(tela.disponivel).toBe(true);
    expect(obterTranscricaoPrenatal).toHaveBeenCalledWith("c1");
    expect(sugestoes.mock.calls).toEqual([
      [{ consultaPrenatalId: "c1" }],
      [{ familiaId: "f1" }],
    ]);
  });

  it("entrevista aberta: traz as confirmadas na conversa; sem a função no banco, abre igual", async () => {
    const tela = await lerTranscricaoPrenatalTela("c1", "f1", true);
    expect(confirmadasParaFicha).toHaveBeenCalledWith("f1");
    expect(tela.confirmadas).toEqual([
      { id: "c1", campo: "C.sexo_do_bebe", valor: "Menina" },
    ]);

    confirmadasParaFicha.mockRejectedValueOnce(new Error("funcao_pendente"));
    const sem = await lerTranscricaoPrenatalTela("c1", "f1", true);
    expect(sem.confirmadas).toEqual([]);
  });

  it("entrevista já concluída: não busca confirmadas para preencher", async () => {
    confirmadasParaFicha.mockClear();
    const tela = await lerTranscricaoPrenatalTela("c1", "f1", false);
    expect(confirmadasParaFicha).not.toHaveBeenCalled();
    expect(tela.confirmadas).toEqual([]);
  });
});
