import { describe, expect, it } from "vitest";
import {
  decidirSoltar,
  decidirSoltarNaColuna,
  estagioAntesDaPausa,
} from "./soltar";

describe("decidirSoltar", () => {
  it("não faz nada ao soltar na mesma coluna ou sem origem", () => {
    expect(decidirSoltar(1, "novo", "novo")).toEqual({ tipo: "nada" });
    expect(decidirSoltar(1, null, "novo")).toEqual({ tipo: "nada" });
  });

  it("move quando a transição existe", () => {
    expect(decidirSoltar(1, "novo", "em_conversa_ia")).toEqual({
      tipo: "mover",
      para: "em_conversa_ia",
    });
  });

  it("recusa transição que a máquina de estados não prevê", () => {
    expect(decidirSoltar(1, "novo", "sessao_venda_realizada")).toEqual({
      tipo: "recusado",
    });
  });

  it("abre a folha de perda em vez de mover direto", () => {
    expect(decidirSoltar(1, "em_conversa_ia", "perdido")).toEqual({
      tipo: "perda",
    });
  });
});

describe("decidirSoltarNaColuna: coluna que agrupa estágios (PRD 7.2 [v4.8])", () => {
  const assinaturaEPagamento = [
    "contrato_gerado",
    "aguardando_assinatura",
    "assinado",
    "cobranca_gerada",
  ] as const;

  it("soltar o pedido de venda na coluna do contrato é recusado: contrato gerado só anda pela tela do contrato", () => {
    expect(decidirSoltarNaColuna(2, "ganho", assinaturaEPagamento)).toEqual({
      tipo: "recusado",
    });
  });

  it("soltar na própria coluna não muda o estágio", () => {
    expect(
      decidirSoltarNaColuna(2, "aguardando_assinatura", assinaturaEPagamento),
    ).toEqual({ tipo: "nada" });
  });

  it("vale o primeiro estágio da coluna para onde o cartão pode ir", () => {
    expect(
      decidirSoltarNaColuna(2, "bebe_nasceu", [
        "enfermeira_designada",
        "aguardando_alta",
      ]),
    ).toEqual({ tipo: "mover", para: "enfermeira_designada" });
    expect(
      decidirSoltarNaColuna(2, "consulta_realizada", [
        "enfermeira_designada",
        "aguardando_alta",
      ]),
    ).toEqual({ tipo: "recusado" });
  });

  it("recusa quando nenhum estágio da coluna é destino permitido", () => {
    expect(
      decidirSoltarNaColuna(2, "proposta_enviada", assinaturaEPagamento),
    ).toEqual({ tipo: "recusado" });
    // venda realizada só chega com assinatura e pagamento confirmados
    expect(
      decidirSoltarNaColuna(2, "aguardando_assinatura", ["pagamento_confirmado"]),
    ).toEqual({ tipo: "recusado" });
  });
});

describe("voltar da intercorrência arrastando (0006: só para o estágio anterior)", () => {
  const assinaturaEPagamento = [
    "contrato_gerado",
    "aguardando_assinatura",
    "assinado",
    "cobranca_gerada",
  ] as const;
  const recusa = { tipo: "recusado", motivo: "volta_intercorrencia" };

  it("coluna agrupada: manda o estágio anterior, não o primeiro da coluna", () => {
    expect(
      decidirSoltarNaColuna(2, "intercorrencia", assinaturaEPagamento, "assinado"),
    ).toEqual({ tipo: "saida_intercorrencia", para: "assinado" });
    expect(
      decidirSoltarNaColuna(
        2,
        "intercorrencia",
        ["consulta_realizada", "aguardando_nascimento"],
        "aguardando_nascimento",
      ),
    ).toEqual({ tipo: "saida_intercorrencia", para: "aguardando_nascimento" });
    expect(
      decidirSoltarNaColuna(
        2,
        "intercorrencia",
        ["enfermeira_designada", "aguardando_alta"],
        "aguardando_alta",
      ),
    ).toEqual({ tipo: "saida_intercorrencia", para: "aguardando_alta" });
  });

  it("recusa a coluna que não tem o estágio anterior, agrupada ou não", () => {
    expect(
      decidirSoltarNaColuna(2, "intercorrencia", assinaturaEPagamento, "ganho"),
    ).toEqual(recusa);
    expect(
      decidirSoltarNaColuna(2, "intercorrencia", ["bebe_nasceu"], "assinado"),
    ).toEqual(recusa);
  });

  it("sem saber o anterior, coluna agrupada é recusada em vez de chutar a primeira", () => {
    expect(
      decidirSoltarNaColuna(2, "intercorrencia", assinaturaEPagamento),
    ).toEqual(recusa);
    expect(
      decidirSoltarNaColuna(2, "intercorrencia", assinaturaEPagamento, null),
    ).toEqual(recusa);
  });

  it("sem saber o anterior, coluna de um estágio só segue com o motivo (o banco confere)", () => {
    expect(decidirSoltarNaColuna(2, "intercorrencia", ["bebe_nasceu"])).toEqual({
      tipo: "saida_intercorrencia",
      para: "bebe_nasceu",
    });
  });

  it("lê o estágio anterior da linha do tempo como privado.transicionar", () => {
    const ev = (id: number, de: string, para: string, entidade = "o1") => ({
      id,
      tipo: "estagio",
      titulo: "",
      criadoEm: "2026-11-01T10:00:00Z",
      restrito: false,
      dados: { maquina: "p2", entidade_id: entidade, de, para },
    });
    const eventos = [
      ev(1, "contrato_gerado", "intercorrencia"),
      ev(2, "intercorrencia", "contrato_gerado"),
      ev(3, "contrato_gerado", "aguardando_assinatura"),
      ev(4, "aguardando_assinatura", "assinado"),
      ev(5, "assinado", "intercorrencia"),
      ev(6, "ganho", "intercorrencia", "outra"),
      { ...ev(7, "x", "y"), tipo: "freio", dados: {} },
    ];
    expect(estagioAntesDaPausa(eventos, "p2", "o1")).toBe("assinado");
    expect(estagioAntesDaPausa(eventos, "p1", "o1")).toBeNull();
    expect(estagioAntesDaPausa([], "p2", "o1")).toBeNull();
  });
});
