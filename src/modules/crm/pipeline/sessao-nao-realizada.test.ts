import { describe, expect, it } from "vitest";
import type { SessaoVenda, StatusSessao } from "@/lib/dados/tipos-venda";
import {
  anexarSituacaoSessao,
  situacaoSessaoNaoRealizada,
  situacaoSessaoValida,
} from "./sessao-nao-realizada";

function sessao(
  status: StatusSessao,
  criadoEm: string,
): Pick<SessaoVenda, "status" | "criadoEm"> {
  return { status, criadoEm };
}

describe("situacaoSessaoNaoRealizada", () => {
  it("sem sessão não há situação", () => {
    expect(situacaoSessaoNaoRealizada([])).toBeNull();
  });

  it("sessão cancelada e não compareceu aparecem como tais", () => {
    expect(
      situacaoSessaoNaoRealizada([sessao("cancelada", "2026-10-01T10:00:00Z")]),
    ).toBe("cancelada");
    expect(
      situacaoSessaoNaoRealizada([
        sessao("nao_compareceu", "2026-10-01T10:00:00Z"),
      ]),
    ).toBe("nao_compareceu");
  });

  it("sessão realizada não entra em nenhuma situação", () => {
    expect(
      situacaoSessaoNaoRealizada([sessao("realizada", "2026-10-01T10:00:00Z")]),
    ).toBeNull();
  });

  it("remarcação: a nova sessão marcada segue como reagendada", () => {
    const sessoes = [
      sessao("remarcada", "2026-10-01T10:00:00Z"),
      sessao("agendada", "2026-10-02T10:00:00Z"),
    ];
    expect(situacaoSessaoNaoRealizada(sessoes)).toBe("reagendada");
  });

  it("remarcada e depois realizada deixa de ser reagendada", () => {
    const sessoes = [
      sessao("remarcada", "2026-10-01T10:00:00Z"),
      sessao("agendada", "2026-10-02T10:00:00Z"),
      sessao("realizada", "2026-10-02T10:00:00Z"),
    ];
    expect(situacaoSessaoNaoRealizada(sessoes)).toBeNull();
  });

  it("cancelou e a equipe marcou de novo: é agendamento novo, não reagendada", () => {
    const sessoes = [
      sessao("cancelada", "2026-10-01T10:00:00Z"),
      sessao("agendada", "2026-10-05T10:00:00Z"),
    ];
    expect(situacaoSessaoNaoRealizada(sessoes)).toBeNull();
  });

  it("não compareceu seguido de nova sessão marcada não é reagendada", () => {
    const sessoes = [
      sessao("nao_compareceu", "2026-10-01T10:00:00Z"),
      sessao("agendada", "2026-10-03T10:00:00Z"),
    ];
    expect(situacaoSessaoNaoRealizada(sessoes)).toBeNull();
  });

  it("a ordem das sessões na lista não importa, vale o criado_em mais novo", () => {
    const sessoes = [
      sessao("agendada", "2026-10-02T10:00:00Z"),
      sessao("cancelada", "2026-10-01T10:00:00Z"),
    ];
    expect(situacaoSessaoNaoRealizada(sessoes)).toBeNull();
    expect(situacaoSessaoNaoRealizada([...sessoes].reverse())).toBeNull();
  });
});

describe("anexarSituacaoSessao", () => {
  const base = { pipeline: 1 as const, estagioP1: "qualificado" as const };

  it("põe a situação só em oportunidades do P1 em qualificado ou sessão agendada", () => {
    const cartoes = [
      { familiaId: "a", ...base },
      {
        familiaId: "b",
        pipeline: 1 as const,
        estagioP1: "sessao_venda_agendada" as const,
      },
      { familiaId: "c", pipeline: 1 as const, estagioP1: "nutricao" as const },
      { familiaId: "d", pipeline: 2 as const, estagioP1: null },
    ];
    const sessoes = [
      { familiaId: "a", ...sessao("cancelada", "2026-10-01T10:00:00Z") },
      { familiaId: "b", ...sessao("remarcada", "2026-10-01T10:00:00Z") },
      { familiaId: "b", ...sessao("agendada", "2026-10-02T10:00:00Z") },
      { familiaId: "c", ...sessao("cancelada", "2026-10-01T10:00:00Z") },
      { familiaId: "d", ...sessao("cancelada", "2026-10-01T10:00:00Z") },
    ];
    const resultado = anexarSituacaoSessao(cartoes, sessoes);
    expect(resultado.map((c) => [c.familiaId, c.situacaoSessao])).toEqual([
      ["a", "cancelada"],
      ["b", "reagendada"],
      ["c", null],
      ["d", null],
    ]);
  });

  it("família sem sessão nenhuma fica fora da coluna", () => {
    const resultado = anexarSituacaoSessao([{ familiaId: "x", ...base }], []);
    expect(resultado[0]?.situacaoSessao).toBeNull();
  });
});

describe("situacaoSessaoValida", () => {
  it("aceita só as três situações, qualquer outra coisa vira indefinido", () => {
    expect(situacaoSessaoValida("cancelada")).toBe("cancelada");
    expect(situacaoSessaoValida("nao_compareceu")).toBe("nao_compareceu");
    expect(situacaoSessaoValida("reagendada")).toBe("reagendada");
    expect(situacaoSessaoValida("realizada")).toBeUndefined();
    expect(situacaoSessaoValida(undefined)).toBeUndefined();
  });
});
