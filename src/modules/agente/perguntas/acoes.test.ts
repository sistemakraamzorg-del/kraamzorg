// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const redirecionar = vi.fn((destino: string) => {
  throw new Error(`NEXT_REDIRECT ${destino}`);
});
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => redirecionar(destino),
}));
vi.mock("@/lib/auth/sessao", () => ({ exigirSessao: async () => ({}) }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));

const rpc = vi.fn();
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({ schema: () => ({ rpc }) }),
}));

import * as modulo from "./acoes";
import { listarPerguntasAbertas } from "./dados";

const ID = "7b0c2f6e-3f0a-4c58-9d0e-2a51c7a4e001";

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  rpc.mockReset();
  redirecionar.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Perguntas da Isadora: responder", () => {
  it('o arquivo "use server" exporta só funções assíncronas', () => {
    for (const [nome, valor] of Object.entries(modulo)) {
      expect((valor as () => unknown).constructor.name, nome).toBe(
        "AsyncFunction",
      );
    }
  });

  it("grava a resposta por api.responder_consulta_equipe e volta para a lista", async () => {
    rpc.mockResolvedValue({ data: { ok: true }, error: null });
    await expect(
      modulo.acaoResponderPergunta(
        {},
        formulario({ consultaId: ID, resposta: "  Atendemos essa região.  " }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT /perguntas-isadora?respondida=1");
    expect(rpc).toHaveBeenCalledWith("responder_consulta_equipe", {
      consulta_id: ID,
      resposta: "Atendemos essa região.",
    });
  });

  it("sem identificador válido, não chama o banco", async () => {
    const r = await modulo.acaoResponderPergunta(
      {},
      formulario({ consultaId: "x", resposta: "oi" }),
    );
    expect(r.erro).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("recusa do banco (já respondida, resposta vazia) vira frase para a equipe, sem redirecionar", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "22023", message: "a consulta já está respondida" },
    });
    const r = await modulo.acaoResponderPergunta(
      {},
      formulario({ consultaId: ID, resposta: "" }),
    );
    expect(r.erro).toMatch(/Escreva a resposta/);
    expect(r.erro).not.toMatch(/[–—]/);
    expect(redirecionar).not.toHaveBeenCalled();
  });
});

describe("Perguntas da Isadora: lista", () => {
  it("pede só as abertas e devolve o formato da tela", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          id: ID,
          criado_em: "2026-12-16T12:00:00Z",
          conversa_id: "c1",
          familia_id: null,
          familia_nome: null,
          tipo: "area",
          pergunta: "Atendem em outra cidade?",
        },
      ],
      error: null,
    });
    expect(await listarPerguntasAbertas()).toEqual([
      {
        id: ID,
        criadoEm: "2026-12-16T12:00:00Z",
        conversaId: "c1",
        familiaNome: null,
        tipo: "area",
        pergunta: "Atendem em outra cidade?",
      },
    ]);
    expect(rpc).toHaveBeenCalledWith("consultas_equipe", {
      situacao: "aberta",
    });
  });

  it("erro do banco não vira lista vazia", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    await expect(listarPerguntasAbertas()).rejects.toThrow();
  });
});
