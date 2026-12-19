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

  it("de nutricao (P1): reentra, vai para sessão agendada e, desde a 0079, para perdido (D-23); nunca para nao_qualificado", () => {
    const destinos = destinosPermitidos(1, "nutricao").map((d) => d.estagio);
    expect(destinos.sort()).toEqual(
      [
        "em_conversa_ia",
        "qualificado",
        "sessao_venda_agendada",
        "perdido",
      ].sort(),
    );
    expect(destinos).not.toContain("nao_qualificado");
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
      "aguardando_consulta_prenatal",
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
    // [v4.8] depois da consulta a família espera o nascimento; a designação vem depois dele
    expect(proximoPasso(2, "consulta_realizada")).toMatchObject({
      estagio: "aguardando_nascimento",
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
        if (passo?.tipo === "mover") {
          expect(passo.estagio).not.toBe("perdido");
          expect(passo.estagio).not.toBe("distrato");
          expect(passo.estagio).not.toBe("cancelado");
          expect(passo.estagio).not.toBe("intercorrencia");
        }
      }
    }
    expect(proximoPasso(1, null)).toBeNull();
    expect(proximoPasso(1, "perdido")).toBeNull();
  });
});

describe("pipeline 2 depois da Revisão 2 (PRD 7.2 [v4.8], 0071b)", () => {
  const destinos = (de: Parameters<typeof destinosPermitidos>[1]) =>
    destinosPermitidos(2, de).map((d) => d.estagio);

  it("a espera do pré-natal fica entre a nota fiscal e a consulta agendada", () => {
    const i = ORDEM_P2.indexOf("aguardando_consulta_prenatal");
    expect(ORDEM_P2[i - 1]).toBe("nota_fiscal_emitida");
    expect(ORDEM_P2[i + 1]).toBe("consulta_prenatal_agendada");
    expect(rotuloEstagio(2, "aguardando_consulta_prenatal")).toBe(
      "Aguardando consulta pré-natal",
    );
  });

  it("entra na espera pelo pagamento ou pela nota, e é da coordenação", () => {
    for (const de of ["pagamento_confirmado", "nota_fiscal_emitida"] as const) {
      const d = destinosPermitidos(2, de).find(
        (x) => x.estagio === "aguardando_consulta_prenatal",
      );
      expect(d?.papelMinimo).toBe("coordenacao");
    }
    // a regra das 34 semanas no pagamento continua: dá para ir direto à consulta agendada
    expect(destinos("pagamento_confirmado")).toContain(
      "consulta_prenatal_agendada",
    );
  });

  it("da espera sai para a consulta agendada, para o nascimento e para os desvios, nunca para trás", () => {
    expect(destinos("aguardando_consulta_prenatal").sort()).toEqual(
      [
        "bebe_nasceu",
        "consulta_prenatal_agendada",
        "distrato",
        "intercorrencia",
      ].sort(),
    );
    expect(destinos("intercorrencia")).toContain("aguardando_consulta_prenatal");
  });

  it("o próximo passo depois da nota é a espera; depois da espera, agendar a consulta", () => {
    expect(proximoPasso(2, "nota_fiscal_emitida")).toMatchObject({
      estagio: "aguardando_consulta_prenatal",
    });
    expect(proximoPasso(2, "aguardando_consulta_prenatal")).toMatchObject({
      estagio: "consulta_prenatal_agendada",
      papelMinimo: "coordenacao",
    });
  });

  it("ordem nova: consulta realizada, bebê nasceu, enfermeira designada", () => {
    const pos = (e: (typeof ORDEM_P2)[number]) => ORDEM_P2.indexOf(e);
    expect(pos("consulta_realizada")).toBeLessThan(pos("bebe_nasceu"));
    expect(pos("bebe_nasceu")).toBeLessThan(pos("enfermeira_designada"));
    expect(pos("enfermeira_designada")).toBeLessThan(pos("aguardando_alta"));
  });

  it("a tela não oferece mais enfermeira designada antes do nascimento", () => {
    expect(destinos("consulta_realizada")).not.toContain("enfermeira_designada");
    expect(destinos("consulta_realizada")).toContain("aguardando_nascimento");
    expect(destinos("aguardando_nascimento")).not.toContain(
      "enfermeira_designada",
    );
  });

  it("depois do nascimento vem a designação, e dela a alta", () => {
    expect(proximoPasso(2, "bebe_nasceu")).toMatchObject({
      estagio: "enfermeira_designada",
      papelMinimo: "coordenacao",
    });
    expect(proximoPasso(2, "enfermeira_designada")).toMatchObject({
      estagio: "aguardando_alta",
    });
    // quem já estava no caminho antigo continua podendo seguir
    expect(destinos("enfermeira_designada")).toEqual(
      expect.arrayContaining(["aguardando_nascimento", "bebe_nasceu"]),
    );
    expect(destinos("bebe_nasceu")).toContain("aguardando_alta");
  });
});

describe("origem do lead (PRD 6.2, D-26)", () => {
  it("o cadastro oferece obstetra e pediatra no lugar de indicação médica", async () => {
    const { ORIGENS_LEAD, ORIGENS_LEAD_FORMULARIO, ROTULO_ORIGEM_LEAD } =
      await import("./estagios");
    expect(ORIGENS_LEAD_FORMULARIO).toContain("indicacao_obstetra");
    expect(ORIGENS_LEAD_FORMULARIO).toContain("indicacao_pediatra");
    expect(ORIGENS_LEAD_FORMULARIO).toContain("outro");
    expect(ORIGENS_LEAD_FORMULARIO).not.toContain("indicacao_medica");
    // o valor antigo continua no enum e com rótulo, para o histórico
    expect(ORIGENS_LEAD).toContain("indicacao_medica");
    expect(ROTULO_ORIGEM_LEAD.indicacao_medica).toBe("Indicação médica");
    expect(ROTULO_ORIGEM_LEAD.indicacao_obstetra).toBe("Indicação do obstetra");
    expect(ROTULO_ORIGEM_LEAD.indicacao_pediatra).toBe("Indicação do pediatra");
    expect(ROTULO_ORIGEM_LEAD.outro).toBe("Outro");
  });

  it("o texto livre só é gravado com a origem outro, e em branco vira nulo", async () => {
    const { origemOutroParaGravar } = await import("./estagios");
    expect(origemOutroParaGravar("outro", "  Palestra na maternidade ")).toBe(
      "Palestra na maternidade",
    );
    expect(origemOutroParaGravar("outro", "   ")).toBeNull();
    expect(origemOutroParaGravar("outro", undefined)).toBeNull();
    expect(origemOutroParaGravar("indicacao_obstetra", "sobrou")).toBeNull();
  });

  it("o rótulo junta o texto livre só em outro", async () => {
    const { rotuloOrigemLead } = await import("./estagios");
    expect(rotuloOrigemLead("outro", "Feira de gestantes")).toBe(
      "Outro: Feira de gestantes",
    );
    expect(rotuloOrigemLead("outro", null)).toBe("Outro");
    expect(rotuloOrigemLead("indicacao_pediatra", "sobrou")).toBe(
      "Indicação do pediatra",
    );
  });
});
