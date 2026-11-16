// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  modo: "supabase" as "supabase" | "demonstracao",
  telefone: "+5511900000000",
  despachar: vi.fn(
    async (_pedido: unknown): Promise<{ canal: string; ok: boolean }[]> => [],
  ),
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
      link: "/evolucoes",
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
      // o despacho tira a área do link e respeita a preferência da enfermeira
      link: "/minhas-evolucoes",
    });
  });

  it("sem aviso, só com o canal app ou na demonstração, nada é despachado e a resposta é que não avisou", async () => {
    expect(await despacharAvisoEvolucao(null)).toBe(false);
    expect(await despacharAvisoEvolucao({ ...ENTREGA, canais: ["app"] })).toBe(
      false,
    );
    estado.modo = "demonstracao";
    expect(await despacharAvisoEvolucao(ENTREGA)).toBe(false);
    expect(estado.despachar).not.toHaveBeenCalled();
  });

  it("só diz que avisou quando algum canal de fora do app saiu de verdade", async () => {
    // Enfermeira sem aviso ligado no aparelho, ou ambiente sem VAPID.
    estado.despachar.mockResolvedValue([{ canal: "push", ok: false }]);
    expect(await despacharAvisoEvolucao(APROVACAO)).toBe(false);
    // Telefone da coordenação vazio: nenhum resultado.
    estado.despachar.mockResolvedValue([]);
    expect(await despacharAvisoEvolucao(ENTREGA)).toBe(false);
    estado.despachar.mockResolvedValue([
      { canal: "push", ok: false },
      { canal: "whatsapp_interno", ok: true },
    ]);
    expect(await despacharAvisoEvolucao(ENTREGA)).toBe(true);
  });

  it("falha no despacho nunca derruba a entrega nem a aprovação", async () => {
    estado.despachar.mockRejectedValue(new Error("provedor fora do ar"));
    await expect(despacharAvisoEvolucao(ENTREGA)).resolves.toBe(false);
    estado.telefoneCoordenacao.mockRejectedValue(new Error("sem banco"));
    await expect(despacharAvisoEvolucao(ENTREGA)).resolves.toBe(false);
  });
});
