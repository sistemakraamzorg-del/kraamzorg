import { describe, expect, it } from "vitest";
import {
  destinosPermitidos,
  ESTAGIOS_P2_SO_PELO_FLUXO,
  ORDEM_P1,
  ORDEM_P2,
  papelProvavelmenteConfirma,
  proximoPasso,
  rotuloEstagio,
} from "./estagios";

describe("destinosPermitidos: espelha privado.transicao_permitida (PRD 7.1 e 7.2)", () => {
  it("de novo (P1): em_conversa_ia, nao_qualificado, fora_de_cobertura, nutricao e perdido", () => {
    const destinos = destinosPermitidos(1, "novo").map((d) => d.estagio);
    expect(destinos.sort()).toEqual(
      [
        "em_conversa_ia",
        "nao_qualificado",
        "fora_de_cobertura",
        "nutricao",
        "perdido",
      ].sort(),
    );
  });

  it("sessao_venda_realizada não existe como origem em P1 (é o fim da linha principal)", () => {
    // sessao_venda_realizada só tem saída para o pipeline 2, que é outra máquina.
    expect(destinosPermitidos(1, "sessao_venda_realizada")).toEqual([]);
  });

  it("de qualificado (P1) não inclui sessao_venda_realizada direto (falta a sessão)", () => {
    const destinos = destinosPermitidos(1, "qualificado").map((d) => d.estagio);
    expect(destinos).not.toContain("sessao_venda_realizada");
    expect(destinos).toContain("sessao_venda_agendada");
    expect(destinos).toContain("perdido");
  });

  it("null sem estágio (oportunidade sem estagio_p2 ainda, olhando P2)", () => {
    expect(destinosPermitidos(2, null)).toEqual([]);
  });

  it("de intercorrencia (P2) só a coordenação, e só de volta ao que existia antes", () => {
    const destinos = destinosPermitidos(2, "intercorrencia");
    expect(destinos.length).toBeGreaterThan(0);
    expect(destinos.every((d) => d.papelMinimo === "coordenacao")).toBe(true);
  });

  it("qualquer estágio ativo do P2 pode ir para intercorrencia, sem papel mínimo (0006: 'qualquer pessoa com papel, ou o sistema')", () => {
    const destino = destinosPermitidos(2, "pagamento_confirmado").find(
      (d) => d.estagio === "intercorrencia",
    );
    expect(destino).toBeTruthy();
    expect(destino?.papelMinimo).toBeNull();
  });

  it("bebe_nasceu chega de qualquer estágio depois de pagamento_confirmado (PRD 7.2, protótipo comercial-pipeline.html)", () => {
    for (const de of [
      "pagamento_confirmado",
      "nota_fiscal_emitida",
      "consulta_prenatal_agendada",
      "consulta_realizada",
      "enfermeira_designada",
      "aguardando_nascimento",
    ] as const) {
      const destinos = destinosPermitidos(2, de).map((d) => d.estagio);
      expect(destinos).toContain("bebe_nasceu");
    }
  });

  it("a linha principal automática do P2 (ganho até atendimento_liberado) continua no menu, com o papel de quem confirma", () => {
    expect(
      destinosPermitidos(2, "aguardando_alta").map((d) => d.estagio),
    ).toContain("atendimento_liberado");
    expect(
      destinosPermitidos(2, "aguardando_alta").map((d) => d.estagio),
    ).toContain("atendimento_liberado");
  });

  it("não oferece por clique os estágios que só andam pelo contrato e pelo pagamento (0019: venda:estagio_so_pelo_fluxo)", () => {
    for (const de of [
      "ganho",
      "contrato_gerado",
      "aguardando_assinatura",
      "assinado",
      "cobranca_gerada",
    ] as const) {
      const destinos = destinosPermitidos(2, de).map((d) => d.estagio);
      for (const so of ESTAGIOS_P2_SO_PELO_FLUXO) {
        expect(destinos).not.toContain(so);
      }
    }
  });

  it("rótulo de cada destino já vem pronto para o menu", () => {
    const destino = destinosPermitidos(1, "novo").find(
      (d) => d.estagio === "perdido",
    );
    expect(destino?.rotulo).toBe("Perdido");
  });
});

describe("papelProvavelmenteConfirma: cosmético, a defesa real é o banco", () => {
  it("sem papel mínimo, qualquer papel passa", () => {
    expect(papelProvavelmenteConfirma(["comercial"], null, "novo")).toBe(true);
  });

  it("com o papel mínimo, passa", () => {
    expect(
      papelProvavelmenteConfirma(
        ["coordenacao"],
        "coordenacao",
        "nota_fiscal_emitida",
      ),
    ).toBe(true);
  });

  it("diretoria substitui qualquer papel, menos saindo de intercorrencia", () => {
    expect(
      papelProvavelmenteConfirma(["diretoria"], "coordenacao", "assinado"),
    ).toBe(true);
    expect(
      papelProvavelmenteConfirma(
        ["diretoria"],
        "coordenacao",
        "intercorrencia",
      ),
    ).toBe(false);
  });

  it("sem o papel nem diretoria, não passa", () => {
    expect(
      papelProvavelmenteConfirma(["comercial"], "diretoria", "assinado"),
    ).toBe(false);
  });
});

describe("rotuloEstagio", () => {
  it("nomes em português, sem código de banco cru", () => {
    expect(rotuloEstagio(1, "em_conversa_ia")).toBe("Em conversa");
    expect(rotuloEstagio(2, "aguardando_nascimento")).toBe(
      "Aguardando nascimento",
    );
  });
});

describe("proximoPasso", () => {
  it("leva o lead pela linha de entrada até a proposta", () => {
    expect(proximoPasso(1, "novo")).toMatchObject({
      tipo: "mover",
      estagio: "em_conversa_ia",
      rotuloBotao: "Iniciar a conversa",
    });
    expect(proximoPasso(1, "em_conversa_ia")).toMatchObject({
      estagio: "qualificado",
    });
    expect(proximoPasso(1, "qualificado")).toMatchObject({
      estagio: "sessao_venda_agendada",
    });
    expect(proximoPasso(1, "sessao_venda_agendada")).toMatchObject({
      estagio: "sessao_venda_realizada",
    });
    expect(proximoPasso(1, "sessao_venda_realizada")).toEqual({
      tipo: "proposta",
      rotuloBotao: "Montar a proposta",
    });
  });

  it("no pipeline de venda avança pela linha principal e diz o papel da passagem", () => {
    expect(proximoPasso(2, "proposta_enviada")).toMatchObject({
      estagio: "em_negociacao",
      papelMinimo: "comercial",
    });
    expect(proximoPasso(2, "em_negociacao")).toMatchObject({
      estagio: "ganho",
    });
    expect(proximoPasso(2, "consulta_realizada")).toMatchObject({
      estagio: "enfermeira_designada",
      papelMinimo: "coordenacao",
    });
  });

  it("do ganho até a cobrança o próximo passo é abrir o contrato, nunca mover por clique (o banco recusa)", () => {
    for (const de of [
      "ganho",
      "contrato_gerado",
      "aguardando_assinatura",
      "assinado",
      "cobranca_gerada",
    ] as const) {
      expect(proximoPasso(2, de)).toMatchObject({ tipo: "contrato" });
    }
  });

  it("nunca sugere perda como próximo passo e não inventa passo sem estágio", () => {
    for (const p of [1, 2] as const) {
      const ordem = p === 1 ? ORDEM_P1 : ORDEM_P2;
      for (const e of ordem) {
        const passo = proximoPasso(p, e);
        if (passo?.tipo === "mover") expect(passo.estagio).not.toBe("perdido");
      }
    }
    expect(proximoPasso(1, null)).toBeNull();
    expect(proximoPasso(1, "perdido")).toBeNull();
  });
});
