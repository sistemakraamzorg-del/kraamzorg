import { describe, expect, it } from "vitest";
import type {
  AlocacaoFamilia,
  Candidata,
  DesignacaoLinha,
} from "@/lib/dados/tipos-operacao";
import { ROTULO_ESTADO_ENFERMEIRA } from "../comum/rotulos";
import {
  historicoDaDesignacao,
  notasDaCandidata,
  passoDaDesignacao,
  titularAtual,
} from "./candidatas";

// PRD 6.5 [v4.8], D-25 (reunião de 10/11): designação só depois do nascimento,
// combinada fora do sistema, sem oferta e sem enfermeira backup na tela, com a
// troca na mesma tela.

const candidata = (extra: Partial<Candidata> = {}): Candidata => ({
  profissionalId: "p1",
  nome: "Profissional Teste Sul 1",
  funcao: "enfermeira_obstetrica",
  estadoHoje: "livre",
  naRegiao: true,
  titularesNaJanela: 0,
  familiasEmCurso: 0,
  bloqueioNaJanela: false,
  ofertaPendente: false,
  jaNestaFamilia: false,
  ...extra,
});

const designacao = (extra: Partial<DesignacaoLinha> = {}): DesignacaoLinha => ({
  id: "d1",
  papel: "titular",
  status: "aceita",
  profissionalId: "p1",
  profissional: "Profissional Teste Sul 1",
  oferecidaEm: "2026-11-10T12:00:00Z",
  respondidaEm: "2026-11-10T12:00:00Z",
  prazoRespostaEm: null,
  direta: true,
  motivoRecusa: null,
  ...extra,
});

const alocacao = (
  dataNascimento: string | null,
  designacoes: DesignacaoLinha[],
): AlocacaoFamilia =>
  ({
    ofertaAppAtiva: false,
    familia: { dataNascimento },
    designacoes,
  }) as AlocacaoFamilia;

describe("notasDaCandidata", () => {
  it("diz a praça, o estado de hoje e quantas famílias ela já acompanha", () => {
    expect(
      notasDaCandidata(
        candidata({ estadoHoje: "em_atendimento", familiasEmCurso: 2 }),
        ROTULO_ESTADO_ENFERMEIRA,
      ),
    ).toEqual([
      "na praça da família",
      "em atendimento",
      "2 famílias em acompanhamento",
    ]);
    expect(
      notasDaCandidata(
        candidata({
          naRegiao: false,
          familiasEmCurso: 1,
          bloqueioNaJanela: true,
        }),
        ROTULO_ESTADO_ENFERMEIRA,
      ),
    ).toEqual([
      "fora da praça",
      "livre",
      "1 família em acompanhamento",
      "com folga ou bloqueio perto da data",
    ]);
  });

  it("backup e oferta pendente não aparecem para a coordenação", () => {
    for (const estadoHoje of ["backup", "oferta_pendente"] as const) {
      const notas = notasDaCandidata(
        candidata({ estadoHoje, ofertaPendente: true }),
        ROTULO_ESTADO_ENFERMEIRA,
      );
      expect(notas).toEqual(["na praça da família"]);
    }
  });
});

describe("passo da designação", () => {
  it("antes do nascimento, a tela só explica que a designação vem depois", () => {
    expect(passoDaDesignacao(alocacao(null, []))).toBe("aguarda_nascimento");
  });

  it("com o bebê nascido e ninguém designada, pede o registro", () => {
    expect(passoDaDesignacao(alocacao("2026-11-10", []))).toBe("registrar");
    // designação cancelada ou backup antigo não contam como enfermeira da família
    expect(
      passoDaDesignacao(
        alocacao("2026-11-10", [
          designacao({ status: "cancelada" }),
          designacao({ id: "d2", papel: "backup", status: "aceita" }),
        ]),
      ),
    ).toBe("registrar");
  });

  it("com enfermeira designada, mostra quem é e oferece a troca", () => {
    const a = alocacao("2026-11-10", [
      designacao({ id: "d0", status: "cancelada", profissional: "Antes" }),
      designacao(),
    ]);
    expect(passoDaDesignacao(a)).toBe("designada");
    expect(titularAtual(a.designacoes)?.profissional).toBe(
      "Profissional Teste Sul 1",
    );
  });
});

describe("histórico da designação", () => {
  const linhas = [
    designacao(),
    designacao({ id: "d2", status: "cancelada" }),
    designacao({ id: "d3", status: "oferecida" }),
    designacao({ id: "d4", papel: "backup", status: "aceita" }),
    designacao({ id: "d5", papel: "backup", status: "recusada" }),
  ];

  it("não mostra backup nem a enfermeira de hoje; oferta antiga só com a oferta ligada", () => {
    expect(historicoDaDesignacao(linhas, false).map((d) => d.id)).toEqual([
      "d2",
    ]);
    expect(historicoDaDesignacao(linhas, true).map((d) => d.id)).toEqual([
      "d2",
      "d3",
    ]);
  });
});
