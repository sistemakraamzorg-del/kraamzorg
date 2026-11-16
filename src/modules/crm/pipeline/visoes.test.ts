import { describe, expect, it } from "vitest";
import {
  colunaValida,
  consultaDaTela,
  montarLinhas,
  ordenarLinhas,
  visaoValida,
} from "./visoes";
import type { CartaoPipelineTela } from "./tipos";

function cartao(p: Partial<CartaoPipelineTela>): CartaoPipelineTela {
  return {
    oportunidadeId: p.oportunidadeId ?? "o1",
    familiaId: "f1",
    nomeFamilia: "Família Teste",
    pipeline: 1,
    estagioP1: "qualificado",
    estagioP2: null,
    classificacao: "quente",
    score: 80,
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
    atualizadoEm: "2026-10-01T10:00:00Z",
    transferenciaAberta: false,
    idadeGestacional: null,
    tempoNoEstagio: "Hoje",
    situacaoSessao: null,
    ...p,
  };
}
const sem = () => null;

describe("visões do pipeline", () => {
  it("visão e coluna inválidas voltam ao padrão", () => {
    expect(visaoValida("lista")).toBe("lista");
    expect(visaoValida("x")).toBe("kanban");
    expect(colunaValida("proxima")).toBe("proxima");
    expect(colunaValida("x")).toBe("etapa");
  });

  it("a coluna virtual Sessão não realizada fica logo depois de Sessão agendada e mostra a situação", () => {
    const linhas = montarLinhas(
      1,
      [
        cartao({ oportunidadeId: "a", estagioP1: "sessao_venda_agendada" }),
        cartao({
          oportunidadeId: "b",
          estagioP1: "qualificado",
          situacaoSessao: "nao_compareceu",
        }),
        cartao({ oportunidadeId: "c", estagioP1: "novo" }),
      ],
      new Map(),
      sem,
    );
    const ordenadas = ordenarLinhas(linhas, "etapa", "asc");
    expect(ordenadas.map((l) => l.oportunidadeId)).toEqual(["c", "a", "b"]);
    expect(ordenadas[2]!.etapa).toBe("Sessão não realizada");
    expect(ordenadas[2]!.situacaoSessao).toBe("Não compareceu");
  });

  it("ordena por próxima ação com vazio sempre no fim, nas duas direções", () => {
    const linhas = montarLinhas(
      1,
      [
        cartao({ oportunidadeId: "sem" }),
        cartao({ oportunidadeId: "tarde", proximoContatoEm: "2026-11-10" }),
        cartao({ oportunidadeId: "cedo", proximoContatoEm: "2026-11-02" }),
      ],
      new Map(),
      sem,
    );
    expect(
      ordenarLinhas(linhas, "proxima", "asc").map((l) => l.oportunidadeId),
    ).toEqual(["cedo", "tarde", "sem"]);
    expect(
      ordenarLinhas(linhas, "proxima", "desc").map((l) => l.oportunidadeId),
    ).toEqual(["tarde", "cedo", "sem"]);
  });

  it("responsável vem do mapa de nomes e família em freio não leva etiqueta de venda", () => {
    const [a, b] = montarLinhas(
      1,
      [
        cartao({ responsavelId: "u1" }),
        cartao({ estadoSensivel: "bloqueio_total", idadeGestacional: "38s2d" }),
      ],
      new Map([["u1", "Leonardo"]]),
      sem,
    );
    expect(a!.responsavel).toBe("Leonardo");
    expect(a!.etiqueta).toBe("Quente");
    expect(b!.etiqueta).toBe("");
    expect(b!.semanas).toBeNull();
  });

  it("troca de visão mantém os filtros e tira a ordem", () => {
    const q = consultaDaTela(
      { pipeline: "2", busca: "Lua", ordem: "familia" },
      { visao: "tabela", ordem: null },
    );
    expect(new URLSearchParams(q).get("busca")).toBe("Lua");
    expect(new URLSearchParams(q).get("visao")).toBe("tabela");
    expect(new URLSearchParams(q).has("ordem")).toBe(false);
  });
});
