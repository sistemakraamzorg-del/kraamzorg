import { describe, expect, it } from "vitest";
import {
  DEFINICAO_DOC2,
  dadosDeExemplo,
  regrasDoDoc3,
} from "@/lib/dados/demonstracao/assistencial-fixtures";
import { comValor, respostasVazias } from "@/lib/instrumentos/respostas";
import {
  lerDefinicao,
  type DefinicaoInstrumento,
} from "@/lib/instrumentos/schema";
import {
  acionamentoCompleto,
  bebesDoFormulario,
  dadosParaRespostas,
  pendenciasDoRegistro,
} from "./registro";
import {
  camposFaltandoDoAcionamento,
  caminhosDoInstrumento,
  linkDeLigacao,
  sinaisDoSeletor,
  tituloDoAchado,
  varianteDaFaixa,
} from "./alertas";
import { estadoDaEtapa, montarEtapas } from "./etapas";
import {
  dataCurta,
  diaEMes,
  formatarComUnidade,
  valorLegivel,
} from "./formato";

const BEBE = "00000000-0000-4000-8000-0000000000b1";

describe("as seções da ficha de visita (reunião de 15/10)", () => {
  it("abertura, três blocos e encerramento, na ordem da definição", () => {
    const etapas = montarEtapas(DEFINICAO_DOC2, respostasVazias(), {
      ultimo_dia: false,
    });
    expect(etapas.map((e) => [e.id, e.lugar])).toEqual([
      ["abertura", "abertura"],
      ["puerpera", "bloco"],
      ["recem_nascido", "bloco"],
      ["amamentacao", "bloco"],
      ["encerramento", "encerramento"],
    ]);
  });

  it("arranjam os blocos do DOC 2 sem perder nem repetir nenhum", () => {
    const etapas = montarEtapas(DEFINICAO_DOC2, respostasVazias(), {
      ultimo_dia: true,
    });
    const nasEtapas = etapas
      .flatMap((e) => e.blocosDaDefinicao.map((b) => b.id))
      .sort();
    expect(nasEtapas).toEqual(DEFINICAO_DOC2.blocos.map((b) => b.id).sort());
  });

  it("o bloco do último dia só aparece no último dia, no encerramento", () => {
    const blocos = (ultimo_dia: boolean) =>
      montarEtapas(DEFINICAO_DOC2, respostasVazias(), { ultimo_dia })
        .find((x) => x.id === "encerramento")!
        .blocosDaDefinicao.map((b) => b.id);
    expect(blocos(false)).not.toContain("ultimo_dia");
    expect(blocos(true)).toContain("ultimo_dia");
  });

  it("o recém-nascido é por bebê; a abertura não", () => {
    const etapas = montarEtapas(DEFINICAO_DOC2, respostasVazias(), {
      ultimo_dia: false,
    });
    expect(etapas.find((e) => e.id === "recem_nascido")?.porBebe).toBe(true);
    expect(etapas.find((e) => e.id === "abertura")?.porBebe).toBeUndefined();
  });

  it("o arranjo vem da definição: mudar a seção muda a tela, sem código", () => {
    const definicao: DefinicaoInstrumento = {
      ...DEFINICAO_DOC2,
      secoes: DEFINICAO_DOC2.secoes!.map((s) =>
        s.id === "puerpera"
          ? { ...s, blocos: s.blocos.filter((b) => b !== "2.5") }
          : s.id === "amamentacao"
            ? { ...s, blocos: ["2.5", ...s.blocos] }
            : s,
      ),
    };
    const etapas = montarEtapas(definicao, respostasVazias(), {
      ultimo_dia: false,
    });
    expect(etapas.find((e) => e.id === "amamentacao")?.blocos[0]).toBe("2.5");
    expect(etapas.find((e) => e.id === "puerpera")?.blocos).not.toContain(
      "2.5",
    );
  });

  it("bloco que nenhuma seção cita ganha aba própria antes do encerramento", () => {
    const definicao: DefinicaoInstrumento = {
      ...DEFINICAO_DOC2,
      blocos: [
        ...DEFINICAO_DOC2.blocos,
        {
          id: "10",
          titulo: "Bloco novo",
          campos: [{ id: "novo", tipo: "sim_nao", rotulo: "Novo" }],
        },
      ],
    };
    const etapas = montarEtapas(definicao, respostasVazias(), {
      ultimo_dia: false,
    });
    expect(etapas.at(-1)?.id).toBe("encerramento");
    expect(etapas.at(-2)).toMatchObject({
      id: "bloco_10",
      rotulo: "Bloco novo",
      lugar: "bloco",
    });
  });

  it("definição sem seções: cada bloco é uma aba e o fechamento vai para o encerramento", () => {
    const { secoes: _fora, ...semSecoes } = DEFINICAO_DOC2;
    const etapas = montarEtapas(semSecoes, respostasVazias(), {
      ultimo_dia: false,
    });
    expect(etapas.at(-1)).toMatchObject({
      id: "encerramento",
      blocos: ["assinatura", "resumo"],
    });
    expect(etapas.filter((e) => e.lugar === "bloco")).toHaveLength(
      DEFINICAO_DOC2.blocos.length - 3,
    );
  });

  it("a definição recusa seção que cita bloco inexistente ou repetido", () => {
    const repetido = {
      ...DEFINICAO_DOC2,
      secoes: [
        ...DEFINICAO_DOC2.secoes!,
        { id: "extra", titulo: "Extra", lugar: "bloco", blocos: ["2.1"] },
      ],
    };
    expect(() => lerDefinicao(repetido)).toThrow(/2\.1/);
    const inexistente = {
      ...DEFINICAO_DOC2,
      secoes: [{ id: "x", titulo: "X", lugar: "bloco", blocos: ["99"] }],
    };
    expect(() => lerDefinicao(inexistente)).toThrow(/99/);
  });

  it("estado da etapa: não iniciada, com pendência, completa e com alerta", () => {
    const bebes = bebesDoFormulario([
      {
        id: BEBE,
        ordem: 1,
        nome: null,
        dataNascimento: null,
        pesoNascimentoG: null,
        pesoAltaG: null,
      },
    ]);
    const etapas = montarEtapas(DEFINICAO_DOC2, respostasVazias(), {
      ultimo_dia: false,
    });
    const sinais = etapas.find((e) => e.id === "puerpera")!;
    const vazio = respostasVazias();
    const pend = (r: typeof vazio) =>
      pendenciasDoRegistro({
        definicao: DEFINICAO_DOC2,
        respostas: r,
        bebes,
        ultimoDia: false,
      });
    const estado = (r: typeof vazio, alerta = new Set<string>()) =>
      estadoDaEtapa({
        etapa: sinais,
        respostas: r,
        bebes,
        pendencias: pend(r),
        blocosComAlerta: alerta,
      });

    expect(estado(vazio)).toBe("nao_iniciada");
    const parcial = comValor(
      vazio,
      { bloco: "2.1", campo: "temperatura" },
      36.6,
    );
    expect(estado(parcial)).toBe("com_pendencia");
    const completo = dadosParaRespostas(
      DEFINICAO_DOC2,
      dadosDeExemplo(
        { data: "2026-09-29", temperatura: 36.6, pesoBebe: 3240 },
        [BEBE],
      ),
    );
    expect(estado(completo)).toBe("completa");
    expect(estado(completo, new Set(["2.1"]))).toBe("com_alerta");
  });
});

describe("apoio dos alertas (P40)", () => {
  it("o seletor lista os sinais sem campo no DOC 2 a partir de regra_alerta, imediatos primeiro", () => {
    const sinais = sinaisDoSeletor(regrasDoDoc3(), DEFINICAO_DOC2);
    const codigos = sinais.map((s) => s.regraId);
    expect(codigos).toEqual(
      expect.arrayContaining([
        "PU-05",
        "PU-06",
        "RN-05",
        "RN-06",
        "RN-04",
        "RN-07",
        "SM-01",
      ]),
    );
    // Regra com campo que existe no DOC 2 avalia sozinha e não entra no seletor.
    expect(codigos).not.toContain("PU-01");
    expect(codigos).not.toContain("RN-08");
    // Imediatos antes dos prioritários.
    const primeiroPrioritario = sinais.findIndex(
      (s) => s.severidade === "prioritario",
    );
    const ultimoImediato = sinais
      .map((s) => s.severidade)
      .lastIndexOf("imediato");
    expect(ultimoImediato).toBeLessThan(primeiroPrioritario);
  });

  it("caminhosDoInstrumento traz bloco.campo, inclusive o cabeçalho", () => {
    const caminhos = caminhosDoInstrumento(DEFINICAO_DOC2);
    expect(caminhos.has("2.1.temperatura")).toBe(true);
    expect(caminhos.has("cabecalho.paciente")).toBe(true);
    expect(caminhos.has("2.dor")).toBe(false);
  });

  it("família em luto ou intercorrência nunca leva o vermelho do alerta", () => {
    expect(varianteDaFaixa("imediato", false)).toBe("imediato");
    expect(varianteDaFaixa("prioritario", false)).toBe("prioritario");
    expect(varianteDaFaixa("imediato", true)).toBe("sensivel");
    expect(varianteDaFaixa("prioritario", true)).toBe("sensivel");
  });

  it("o achado leva o valor registrado", () => {
    expect(tituloDoAchado("Febre ≥ 38 °C", "38,2 °C")).toBe(
      "Febre ≥ 38 °C. Registrado: 38,2 °C",
    );
    expect(tituloDoAchado("Convulsão", null)).toBe("Convulsão");
  });

  it("aponta o que falta dos quatro campos do DOC 3", () => {
    expect(camposFaltandoDoAcionamento(undefined)).toEqual([
      "sinalIdentificado",
      "acionadoEm",
      "orientacaoMedica",
      "condutaAdotada",
    ]);
    expect(
      camposFaltandoDoAcionamento({
        sinalIdentificado: "Febre",
        acionadoEm: "ontem à tarde",
        orientacaoMedica: "Observar",
        condutaAdotada: "Antitérmico",
      }),
    ).toEqual(["acionadoEm"]);
    const completo = {
      regraId: "PU-01",
      bebeId: null,
      sinalIdentificado: "Febre",
      acionadoEm: "2026-09-29T12:40:00-03:00",
      orientacaoMedica: "Observar",
      condutaAdotada: "Antitérmico",
    };
    expect(camposFaltandoDoAcionamento(completo)).toEqual([]);
    expect(acionamentoCompleto(completo)).toBe(true);
    expect(acionamentoCompleto({ ...completo, orientacaoMedica: " " })).toBe(
      false,
    );
    expect(acionamentoCompleto(undefined)).toBe(false);
  });

  it("link de ligação só com telefone em E.164", () => {
    expect(linkDeLigacao("+5511900000099")).toBe("tel:+5511900000099");
    expect(linkDeLigacao("")).toBeNull();
    expect(linkDeLigacao("11 90000-0099")).toBeNull();
  });
});

describe("formatação brasileira", () => {
  it("números, unidades e datas", () => {
    expect(formatarComUnidade(36.9, "°C", 1)).toBe("36,9 °C");
    expect(formatarComUnidade(3240, "g")).toBe("3.240 g");
    expect(dataCurta("2026-09-29")).toBe("29/09/2026");
    expect(diaEMes("2026-09-29")).toBe("29/09");
  });

  it("valorLegivel de resposta, pressão e texto", () => {
    expect(valorLegivel(undefined, true)).toBe("Sim");
    expect(valorLegivel(undefined, "  ")).toBeNull();
    expect(valorLegivel(undefined, { resposta: false, texto: "x" })).toBe(
      "Não",
    );
  });
});
