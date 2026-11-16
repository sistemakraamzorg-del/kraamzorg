import { describe, expect, it } from "vitest";
import type {
  TarefaEquipe,
  VisaoTarefasEquipe,
} from "@/lib/dados/tipos-relacao";
import {
  SEM_RESPONSAVEL,
  filtrarPorPessoa,
  fraseEquipe,
  fraseQuadroEquipes,
  montarQuadroEquipes,
  opcoesPessoa,
  ordenarPorPrazo,
} from "./quadro-equipes";

function tarefa(parcial: Partial<TarefaEquipe>): TarefaEquipe {
  return {
    id: parcial.titulo ?? "t",
    titulo: "Tarefa",
    tipo: "outro",
    prioridade: "normal",
    status: "aberta",
    venceEm: null,
    vencida: false,
    equipe: "comercial",
    responsavel: null,
    familiaId: null,
    familiaNome: null,
    ...parcial,
  };
}

const visao: VisaoTarefasEquipe = {
  equipes: [
    {
      equipe: "comercial",
      abertas: 4,
      emAndamento: 1,
      vencidas: 1,
      semResponsavel: 1,
      concluidas7d: 2,
    },
    {
      equipe: "coordenacao",
      abertas: 1,
      emAndamento: 0,
      vencidas: 0,
      semResponsavel: 1,
      concluidas7d: 0,
    },
  ],
  pessoas: [],
  tarefas: [
    tarefa({
      titulo: "B normal",
      responsavel: "Zélia",
      venceEm: "2026-10-01T10:00:00Z",
    }),
    tarefa({
      titulo: "A vencida",
      responsavel: "Zélia",
      vencida: true,
      venceEm: "2026-09-29T10:00:00Z",
    }),
    tarefa({ titulo: "C alta", responsavel: "Ana", prioridade: "alta" }),
    tarefa({ titulo: "D sem dono" }),
    tarefa({ titulo: "E coordenação", equipe: "coordenacao" }),
  ],
};

describe("montarQuadroEquipes", () => {
  it("uma coluna por equipe, pessoas pelo nome e sem responsável primeiro", () => {
    const quadro = montarQuadroEquipes(visao);
    expect(quadro.map((e) => e.rotulo)).toEqual(["Comercial", "Coordenação"]);
    const comercial = quadro[0]!;
    expect(comercial.pessoas.map((p) => p.nome)).toEqual([
      null,
      "Ana",
      "Zélia",
    ]);
    // Dentro da pessoa, a vencida vem antes (nunca ranking entre pessoas).
    expect(comercial.pessoas[2]!.tarefas.map((t) => t.titulo)).toEqual([
      "A vencida",
      "B normal",
    ]);
    expect(comercial.pessoas[2]!.vencidas).toBe(1);
  });

  it("as frases contam o total, o que venceu e o que está sem dono", () => {
    const quadro = montarQuadroEquipes(visao);
    expect(fraseQuadroEquipes(quadro)).toBe(
      "5 tarefas abertas em 2 equipes. 1 venceu. 2 estão sem responsável.",
    );
    expect(fraseEquipe(quadro[0]!)).toBe(
      "1 vencida, 1 sem responsável, 1 em andamento. 2 concluídas nos últimos 7 dias.",
    );
    expect(fraseEquipe(quadro[1]!)).toBe(
      "Nenhuma vencida, 1 sem responsável. Nenhuma concluída nos últimos 7 dias.",
    );
    expect(fraseQuadroEquipes([])).toBe(
      "Nenhuma tarefa aberta nas equipes agora.",
    );
  });
});

describe("filtro por pessoa e lista por prazo", () => {
  const com: VisaoTarefasEquipe = {
    ...visao,
    tarefas: [
      tarefa({
        id: "1",
        titulo: "Ligar",
        responsavel: "Zélia",
        venceEm: "2026-10-20T10:00:00Z",
      }),
      tarefa({
        id: "2",
        titulo: "Pagar",
        responsavel: "Ana",
        venceEm: "2026-10-05T10:00:00Z",
        vencida: true,
      }),
      tarefa({
        id: "3",
        titulo: "Sem prazo",
        responsavel: "Ana",
        venceEm: null,
      }),
      tarefa({
        id: "4",
        titulo: "Sem dono",
        responsavel: null,
        venceEm: "2026-10-10T10:00:00Z",
      }),
    ],
  };

  it("as opções são os nomes que aparecem, em ordem, e sem responsável só quando há", () => {
    expect(opcoesPessoa(com).map((o) => o.valor)).toEqual([
      "Ana",
      "Zélia",
      SEM_RESPONSAVEL,
    ]);
    const semSemDono = { ...com, tarefas: com.tarefas.slice(0, 3) };
    expect(opcoesPessoa(semSemDono).map((o) => o.valor)).toEqual([
      "Ana",
      "Zélia",
    ]);
  });

  it("sem pessoa devolve a visão inteira; com pessoa, só as dela e sem resumo do banco", () => {
    expect(filtrarPorPessoa(com, null)).toBe(com);
    const ana = filtrarPorPessoa(com, "Ana");
    expect(ana.tarefas.map((t) => t.id)).toEqual(["2", "3"]);
    expect(ana.equipes).toEqual([]);
    expect(
      filtrarPorPessoa(com, SEM_RESPONSAVEL).tarefas.map((t) => t.id),
    ).toEqual(["4"]);
  });

  it("a lista vai do prazo mais cedo ao mais tarde, sem prazo por último", () => {
    expect(ordenarPorPrazo(com.tarefas).map((t) => t.id)).toEqual([
      "2",
      "4",
      "1",
      "3",
    ]);
  });

  it("empate de prazo: prioridade mais alta primeiro", () => {
    const empate = ordenarPorPrazo([
      tarefa({
        id: "a",
        titulo: "A",
        venceEm: "2026-10-05T10:00:00Z",
        prioridade: "normal",
      }),
      tarefa({
        id: "b",
        titulo: "B",
        venceEm: "2026-10-05T10:00:00Z",
        prioridade: "maxima",
      }),
    ]);
    expect(empate.map((t) => t.id)).toEqual(["b", "a"]);
  });
});
