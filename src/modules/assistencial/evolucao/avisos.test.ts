// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  modo: "supabase" as "supabase" | "demonstracao",
  telefone: "+5511900000000",
  despachar: vi.fn(async (_pedido: unknown) => []),
  preferencias: vi.fn(async (usuarioId: string) => ({
    usuarioId,
    push: true,
    whatsappInterno: true,
    email: true,
  })),
  telefoneCoordenacao: vi.fn(async () => ""),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ host: "app.exemplo.invalid", "x-forwarded-proto": "https" }),
}));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => estado.modo }));
vi.mock("@/lib/dados/fabrica", () => ({
  obterRepositorios: async () => ({
    assistencial: { telefoneCoordenacao: estado.telefoneCoordenacao },
  }),
}));
vi.mock("@/lib/integracoes/fabrica", () => ({
  origemPublicaDoApp: (padrao: string) => padrao,
}));
vi.mock("@/modules/mensageria/notificacoes/despachar", () => ({
  despacharNotificacao: estado.despachar,
}));
vi.mock("@/modules/mensageria/notificacoes/preferencias", () => ({
  obterPreferenciasRepositorio: () => ({ obter: estado.preferencias }),
}));

import type { AvisoEvolucao } from "@/lib/dados/tipos-evolucao";
import { despacharAvisoEvolucao } from "./avisos";

const ENFERMEIRA = "00000000-0000-4000-8001-000000000006";
const ENTREGA: AvisoEvolucao = {
  titulo: "Há uma evolução de enfermagem para revisar.",
  link: "/evolucoes",
  canais: ["app", "push", "whatsapp_interno"],
  usuarioId: null,
};
const APROVACAO: AvisoEvolucao = {
  titulo: "A evolução foi aprovada e já pode ser enviada ao médico.",
  link: "/minhas-evolucoes",
  canais: ["app", "push"],
  usuarioId: ENFERMEIRA,
};

beforeEach(() => {
  estado.modo = "supabase";
  estado.despachar.mockReset().mockResolvedValue([]);
  estado.preferencias.mockClear();
  estado.telefoneCoordenacao
    .mockReset()
    .mockImplementation(async () => estado.telefone);
});

describe("despacharAvisoEvolucao (ação 36)", () => {
  it("a entrega sai para o WhatsApp interno da coordenadora, com o link da tela e sem o canal app", async () => {
    await despacharAvisoEvolucao(ENTREGA);
    expect(estado.despachar).toHaveBeenCalledTimes(1);
    expect(estado.despachar.mock.calls[0]![0]).toEqual({
      titulo: ENTREGA.titulo,
      corpo: "https://app.exemplo.invalid/evolucoes",
      canais: ["push", "whatsapp_interno"],
      whatsappInterno: [{ telefoneOuJid: "+5511900000000" }],
      usuarioId: undefined,
      preferencias: undefined,
    });
  });

  it("telefone da coordenação vazio: o canal do WhatsApp não tem destino e o resto segue", async () => {
    estado.telefoneCoordenacao.mockResolvedValue("  ");
    await despacharAvisoEvolucao(ENTREGA);
    expect(estado.despachar.mock.calls[0]![0]).toMatchObject({
      whatsappInterno: [],
    });
  });

  it("a aprovação vai para o aparelho da enfermeira, com as preferências dela, sem consultar telefone", async () => {
    await despacharAvisoEvolucao(APROVACAO);
    expect(estado.telefoneCoordenacao).not.toHaveBeenCalled();
    expect(estado.preferencias).toHaveBeenCalledWith(ENFERMEIRA);
    expect(estado.despachar.mock.calls[0]![0]).toMatchObject({
      canais: ["push"],
      usuarioId: ENFERMEIRA,
      whatsappInterno: [],
      corpo: "https://app.exemplo.invalid/minhas-evolucoes",
    });
  });

  it("sem aviso, só com o canal app ou na demonstração, nada é despachado", async () => {
    await despacharAvisoEvolucao(null);
    await despacharAvisoEvolucao({ ...ENTREGA, canais: ["app"] });
    estado.modo = "demonstracao";
    await despacharAvisoEvolucao(ENTREGA);
    expect(estado.despachar).not.toHaveBeenCalled();
  });

  it("falha no despacho nunca derruba a entrega nem a aprovação", async () => {
    estado.despachar.mockRejectedValue(new Error("provedor fora do ar"));
    await expect(despacharAvisoEvolucao(ENTREGA)).resolves.toBeUndefined();
    estado.telefoneCoordenacao.mockRejectedValue(new Error("sem banco"));
    await expect(despacharAvisoEvolucao(ENTREGA)).resolves.toBeUndefined();
  });
});
