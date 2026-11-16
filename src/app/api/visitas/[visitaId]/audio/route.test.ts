// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  papeis: ["enfermeira"] as string[],
  guardar: vi.fn(async (_caminho: string) => {}),
  remover: vi.fn(async (_caminho: string) => {}),
  registrarAudio: vi.fn(async () => ({ id: "audio-1" })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/sessao", () => ({
  obterSessao: async () => ({
    usuarioId: "u",
    ativo: true,
    papeis: estado.papeis,
    aal: "aal2",
  }),
}));
vi.mock("@/lib/dados/fabrica", () => ({
  obterRepositorios: async () => ({
    assistencial: {
      obterChecklist: async () => ({
        parametros: {
          audio: {
            tipos: ["audio/webm"],
            tamanhoMaxBytes: 1_000_000,
            duracaoMaxSeg: 600,
          },
        },
      }),
      registrarAudio: estado.registrarAudio,
    },
  }),
}));
vi.mock("@/lib/checklist/armazenamento-audio", () => ({
  criarArmazenamentoAudio: async () => ({
    guardar: estado.guardar,
    remover: estado.remover,
  }),
}));

import { ErroRepositorio } from "@/lib/dados/erros";
import { POST } from "./route";

const VISITA = "00000000-0000-4000-8530-000000000004";

function pedido() {
  const corpo = new FormData();
  corpo.set(
    "arquivo",
    new File([new Uint8Array([1, 2, 3])], "a.webm", { type: "audio/webm" }),
  );
  corpo.set("duracao", "30");
  return POST(
    new Request("http://localhost/x", { method: "POST", body: corpo }),
    {
      params: Promise.resolve({ visitaId: VISITA }),
    },
  );
}

/**
 * O storage do áudio é gravado com a chave de serviço (0074): a rota não pode
 * deixar arquivo no bucket de quem o banco recusa.
 */
describe("POST /api/visitas/[visitaId]/audio", () => {
  beforeEach(() => {
    estado.papeis = ["enfermeira"];
    estado.guardar.mockClear();
    estado.remover.mockClear();
    estado.registrarAudio.mockReset().mockResolvedValue({ id: "audio-1" });
  });

  it("guarda o arquivo em visitas/<visita>/ e registra", async () => {
    const r = await pedido();
    expect(r.status).toBe(200);
    expect(estado.guardar.mock.calls[0]![0]).toMatch(
      new RegExp(`^visitas/${VISITA}/[0-9a-f-]{36}\\.webm$`),
    );
    expect(estado.remover).not.toHaveBeenCalled();
  });

  it("se o banco recusa o registro, o arquivo que subiu é apagado", async () => {
    estado.registrarAudio.mockRejectedValue(
      new ErroRepositorio(
        "sem_permissao",
        "checklist:visita_de_outra_profissional",
      ),
    );
    const r = await pedido();
    expect(r.status).toBe(403);
    expect(estado.remover).toHaveBeenCalledWith(
      estado.guardar.mock.calls[0]![0],
    );
  });

  it("quem só ouve (diretoria) é recusado antes de o arquivo subir", async () => {
    estado.papeis = ["diretoria"];
    const r = await pedido();
    expect(r.status).toBe(403);
    expect(estado.guardar).not.toHaveBeenCalled();
  });
});
