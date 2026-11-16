import { describe, expect, it } from "vitest";
import { montarLinhas, ordenarLinhas } from "./visoes";
import type { ColunaConfig } from "./colunas";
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
    pendencias: null,
    ...p,
  };
}
const sem = () => null;

// "Sessão agendada" não é a primeira etapa da coluna que a junta
const colunasEntrada: ColunaConfig[] = [
  { estagios: ["perdido"], visivel: true },
  { estagios: ["novo"], visivel: true },
  {
    estagios: ["qualificado", "sessao_venda_agendada"],
    rotulo: "Pronta para a sessão",
    visivel: true,
  },
  { estagios: ["em_conversa_ia"], visivel: true },
];

describe("Lista e Tabela com as colunas do quadro de entrada (R6c, ação 10)", () => {
  const linhas = montarLinhas(
    1,
    [
      cartao({ oportunidadeId: "a", estagioP1: "qualificado" }),
      cartao({ oportunidadeId: "b", estagioP1: "sessao_venda_agendada" }),
      cartao({
        oportunidadeId: "c",
        estagioP1: "qualificado",
        situacaoSessao: "cancelada",
      }),
      cartao({ oportunidadeId: "d", estagioP1: "novo", classificacao: null }),
    ],
    new Map(),
    sem,
    colunasEntrada,
  );
  const por = (id: string) => linhas.find((l) => l.oportunidadeId === id)!;

  it("a etapa é o nome da coluna, e a ordem é a das colunas, não a do enum", () => {
    expect(por("a").etapa).toBe("Pronta para a sessão");
    expect(por("b").etapa).toBe("Pronta para a sessão");
    expect(por("d").etapa).toBe("Novo");
    const ordenadas = ordenarLinhas(linhas, "etapa", "asc").map(
      (l) => l.oportunidadeId,
    );
    expect(ordenadas.indexOf("d")).toBeLessThan(ordenadas.indexOf("a"));
  });

  it("a coluna de sessão não realizada fica logo depois da coluna que tem a Sessão agendada", () => {
    expect(por("c").posicaoEtapa).toBe(2.5);
    expect(por("a").posicaoEtapa).toBe(2);
  });

  it("dentro de uma coluna que junta etapas a etiqueta diz a etapa e mantém a nota", () => {
    expect(por("a").etiqueta).toBe("Qualificado · Quente");
    expect(por("b").etiqueta).toBe("Sessão agendada · Quente");
    // coluna de uma etapa só: nada de etapa repetida
    expect(por("d").etiqueta).toBe("");
  });
});
