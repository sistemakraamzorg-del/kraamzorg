import { describe, expect, it } from "vitest";
import {
  colunaValida,
  consultaDaTela,
  montarLinhas,
  ordenarLinhas,
  visaoValida,
} from "./visoes";
import { COLUNAS_P2_PADRAO, moverColuna, normalizarColunasP2 } from "./colunas";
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

  it("no pipeline 2, Lista e Tabela usam as mesmas colunas e a mesma ordem do Kanban", () => {
    const p2 = (id: string, estagioP2: CartaoPipelineTela["estagioP2"]) =>
      cartao({ oportunidadeId: id, pipeline: 2, estagioP1: null, estagioP2 });
    const cartoes = [
      p2("designada", "enfermeira_designada"),
      p2("nasceu", "bebe_nasceu"),
      p2("assinado", "assinado"),
      p2("gerado", "contrato_gerado"),
      p2("espera", "aguardando_consulta_prenatal"),
    ];
    const colunas = normalizarColunasP2(COLUNAS_P2_PADRAO);
    const linhas = ordenarLinhas(
      montarLinhas(2, cartoes, new Map(), sem, colunas),
      "etapa",
      "asc",
    );
    expect(linhas.map((l) => l.etapa)).toEqual([
      "Aguardando assinatura e pagamento",
      "Aguardando assinatura e pagamento",
      "Aguardando consulta pré-natal",
      "Bebê nasceu",
      "Enfermeira designada",
    ]);
    // a diretoria troca a ordem: a Lista acompanha
    const trocadas = moverColuna(colunas, 9, 1);
    const depois = ordenarLinhas(
      montarLinhas(2, cartoes, new Map(), sem, trocadas),
      "etapa",
      "asc",
    );
    expect(depois.map((l) => l.oportunidadeId).slice(-2)).toEqual([
      "designada",
      "nasceu",
    ]);
  });

  it("entre o contrato e a venda realizada a etiqueta vem da assinatura e do pagamento", () => {
    const base = {
      pipeline: 2 as const,
      estagioP1: null,
      estagioP2: "aguardando_assinatura" as const,
    };
    const [com, sem2] = montarLinhas(
      2,
      [
        cartao({
          ...base,
          pendencias: { contratoAssinado: true, pagamentoConfirmado: false },
        }),
        cartao(base),
      ],
      new Map(),
      sem,
      normalizarColunasP2(COLUNAS_P2_PADRAO),
    );
    expect(com!.etiqueta).toBe("Contrato assinado · Pagamento pendente");
    // sem o estado de assinatura e pagamento (papel sem acesso ou sem MFA): o nome do estágio, nunca um fato deduzido dele
    expect(sem2!.etiqueta).toBe("Aguardando assinatura");
  });

  it("do fechamento em diante Lista e Tabela não mostram quente, morno ou frio", () => {
    const linhas = montarLinhas(
      2,
      [
        cartao({
          oportunidadeId: "a",
          pipeline: 2,
          estagioP2: "pagamento_confirmado",
          classificacao: "quente",
        }),
        cartao({
          oportunidadeId: "b",
          pipeline: 2,
          estagioP2: "aguardando_consulta_prenatal",
          classificacao: "frio",
        }),
        cartao({
          oportunidadeId: "c",
          pipeline: 2,
          estagioP2: "intercorrencia",
          classificacao: "morno",
        }),
      ],
      new Map(),
      sem,
      normalizarColunasP2(null),
    );
    expect(linhas.find((l) => l.oportunidadeId === "a")?.etiqueta).toBe("");
    expect(linhas.find((l) => l.oportunidadeId === "b")?.etiqueta).toBe("");
    // desvio fica como estava
    expect(linhas.find((l) => l.oportunidadeId === "c")?.etiqueta).toBe("Morno");
  });

  it("sem as etiquetas dos fatos, a coluna agrupada diz em que estágio a família está", () => {
    const linhas = montarLinhas(
      2,
      [
        cartao({ oportunidadeId: "a", pipeline: 2, estagioP2: "cobranca_gerada" }),
        cartao({ oportunidadeId: "b", pipeline: 2, estagioP2: "aguardando_alta" }),
        cartao({
          oportunidadeId: "c",
          pipeline: 2,
          estagioP2: "enfermeira_designada",
        }),
      ],
      new Map(),
      sem,
      normalizarColunasP2(null),
    );
    expect(linhas.find((l) => l.oportunidadeId === "a")?.etiqueta).toBe(
      "Cobrança gerada",
    );
    expect(linhas.find((l) => l.oportunidadeId === "b")?.etiqueta).toBe(
      "Aguardando alta",
    );
    expect(linhas.find((l) => l.oportunidadeId === "c")?.etiqueta).toBe("");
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
