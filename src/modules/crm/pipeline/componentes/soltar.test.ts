import { describe, expect, it } from "vitest";
import { decidirSoltar, decidirSoltarNaColuna } from "./soltar";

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

  it("soltar o pedido de venda na coluna única leva ao primeiro estágio dela", () => {
    expect(decidirSoltarNaColuna(2, "ganho", assinaturaEPagamento)).toEqual({
      tipo: "mover",
      para: "contrato_gerado",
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
