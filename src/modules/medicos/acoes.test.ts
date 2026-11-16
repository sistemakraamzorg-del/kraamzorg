import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * [v4.8] D-26 (ação 40 da Revisão 2): a tela não pergunta mais se o médico
 * é parceiro ou assistente. A gravação manda sempre o valor padrão e a
 * busca não filtra por classificação.
 */
const salvar = vi.fn(async (_p: Record<string, unknown>) => "m-1");
const buscar = vi.fn(async (..._a: unknown[]) => ({
  itens: [],
  conferencia: [],
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/sessao", () => ({ exigirSessao: vi.fn(async () => ({})) }));
vi.mock("@/lib/dados/fabrica", () => ({
  obterRepositorios: vi.fn(async () => ({
    relacao: { medicos: { salvar, buscar } },
  })),
}));

import { acaoBuscarMedicos, acaoSalvarMedico } from "./acoes";

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

describe("médicos sem classificação na tela (D-26)", () => {
  beforeEach(() => {
    salvar.mockClear();
    buscar.mockClear();
  });

  it("salva sem o campo de classificação e manda o valor padrão", async () => {
    const r = await acaoSalvarMedico(
      {},
      formulario({ nome: "Dra. Teste Base", especialidade: "pediatra" }),
    );
    expect(r.sucesso).toBe("Médico salvo na base.");
    expect(salvar).toHaveBeenCalledTimes(1);
    expect(salvar.mock.calls[0]![0]).toMatchObject({
      medicoId: null,
      nome: "Dra. Teste Base",
      especialidade: "pediatra",
      classificacao: "parceiro",
    });
  });

  it("ignora uma classificação que alguém mande no formulário", async () => {
    await acaoSalvarMedico(
      {},
      formulario({
        nome: "Dra. Teste Base",
        especialidade: "obstetra",
        classificacao: "assistente",
      }),
    );
    expect(salvar.mock.calls[0]![0]).toMatchObject({
      classificacao: "parceiro",
    });
  });

  it("a mensagem de erro não fala mais em classificação", async () => {
    const r = await acaoSalvarMedico({}, formulario({ nome: "" }));
    expect(r.erro).toBe("Confira o nome e a especialidade. Nada foi salvo.");
    expect(salvar).not.toHaveBeenCalled();
  });

  it("busca só pelo termo, sem filtro de classificação", async () => {
    await acaoBuscarMedicos("teste obstetra");
    expect(buscar).toHaveBeenCalledWith("teste obstetra");
  });
});
