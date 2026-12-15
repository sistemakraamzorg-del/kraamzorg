import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/sessao", () => ({
  exigirSessao: async () => ({}),
  obterAutenticacao: () => ({
    iniciarCadastroMfa: async () => ({
      fatorId: "f1",
      qrCodeSvg: "data:image/svg+xml;utf8,<svg/>",
      segredo: "SEGREDOFICTICIO",
    }),
  }),
}));
vi.mock("../../_componentes/formularios", () => ({
  FormularioCadastroMfa: () => null,
}));

import PaginaCadastroMfa from "./page";

const texto = async (busca: Record<string, string>) =>
  renderToStaticMarkup(
    await PaginaCadastroMfa({ searchParams: Promise.resolve(busca) }),
  );

describe("cadastro do MFA", () => {
  it("[R13] vindo da conversa, diz o motivo que a pessoa viu lá e avisa que toda entrada passa a pedir o código", async () => {
    const html = await texto({ proximo: "/conversas/abc" });
    expect(html).toContain(
      "Para abrir arquivos da família é preciso o código do aplicativo autenticador. Depois de ativar, cada entrada também vai pedir esse código.",
    );
    expect(html).not.toContain("dados de saúde ou financeiros");
    expect(html).not.toMatch(/[—–]/);
  });

  it("nos outros caminhos, mantém o motivo de quem vê dado de saúde ou financeiro", async () => {
    const buscas: Record<string, string>[] = [
      {},
      { proximo: "/conversas-outra" },
    ];
    for (const busca of buscas) {
      expect(await texto(busca)).toContain("dados de saúde ou financeiros");
    }
  });
});
