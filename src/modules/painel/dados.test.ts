// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ordem: string[] = [];
const painelExecutivo = vi.fn();
const listar = vi.fn();

vi.mock("@/lib/dados/fabrica", () => ({
  obterRepositorios: async () => ({
    gestao: { painelExecutivo },
    posVenda: { listar },
  }),
}));

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { obterTelaPainel } from "./dados";

const diretoria: SessaoUsuario = {
  usuarioId: "u1",
  nome: "Diretoria Teste",
  email: "diretoria@exemplo.invalid",
  papeis: ["diretoria"],
  ativo: true,
  aal: "aal2",
  aalPossivel: "aal2",
};

function painel(mes: string) {
  return {
    mes,
    experiencia: { amostraMinima: 5 },
    metas: {
      contratosMes: 18,
      familiasMes: 6,
      faturamentoMesCentavos: 100,
      nps: 70,
    },
  };
}

describe("obterTelaPainel: respostas da pesquisa saem junto com o painel do mês", () => {
  it("pede as respostas antes de o painel do mês voltar", async () => {
    ordem.length = 0;
    painelExecutivo.mockImplementation(async (mes: string | null) => {
      ordem.push(`painel:${mes ?? "atual"}`);
      return painel(mes ?? "2026-11-01");
    });
    listar.mockImplementation(async () => {
      ordem.push("respostas");
      return { itens: [] };
    });
    const tela = await obterTelaPainel(diretoria, null);
    expect(tela.situacao).toBe("ok");
    // As duas leituras iniciais começam antes de qualquer uma esperar a outra.
    expect(ordem.slice(0, 2).sort()).toEqual(["painel:atual", "respostas"]);
    expect(ordem[2]).toBe("painel:2026-10-01");
  });

  it("falha das respostas deixa o painel de pé, sem a série de NPS", async () => {
    painelExecutivo.mockImplementation(async (mes: string | null) =>
      painel(mes ?? "2026-11-01"),
    );
    listar.mockRejectedValue(new Error("fora do ar"));
    const tela = await obterTelaPainel(diretoria, null);
    expect(tela.situacao).toBe("ok");
    if (tela.situacao === "ok") expect(tela.dados.npsMensal).toBeNull();
  });

  it("sem MFA nem chega ao banco", async () => {
    painelExecutivo.mockClear();
    listar.mockClear();
    const tela = await obterTelaPainel({ ...diretoria, aal: "aal1" }, null);
    expect(tela.situacao).toBe("mfa");
    expect(painelExecutivo).not.toHaveBeenCalled();
    expect(listar).not.toHaveBeenCalled();
  });

  it("com período, pede cada mês e o mesmo número de meses logo antes", async () => {
    // A soma de vários meses tem teste próprio (combinar.test.ts); aqui, um mês.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T15:00:00Z"));
    painelExecutivo.mockReset();
    painelExecutivo.mockImplementation(async (mes: string) => painel(mes));
    listar.mockResolvedValue({ itens: [] });
    const tela = await obterTelaPainel(diretoria, {
      desde: "2026-12-01",
      ate: "2026-12-19",
    });
    const pedidos = painelExecutivo.mock.calls.map((c) => c[0]).sort();
    expect(pedidos).toEqual(["2026-11-01", "2026-12-01"]);
    expect(tela.situacao).toBe("ok");
    if (tela.situacao === "ok") {
      expect(tela.dados.recorte.meses).toBe(1);
      expect(tela.dados.recorte.atual.desde).toBe("2026-12-01");
      expect(tela.dados.recorte.anterior).toEqual({
        desde: "2026-11-01",
        ate: "2026-11-30",
      });
      // Um mês só, aberto até o dia 19: fica a meta cheia do mês (18).
      expect(tela.dados.recorte.metaProporcional).toBe(false);
      expect(tela.dados.atual.metas.contratosMes).toBe(18);
    }
    vi.useRealTimers();
  });
});
