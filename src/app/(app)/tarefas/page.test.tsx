// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado no modo demonstração");
  },
  headers: async () => new Headers(),
}));

import { render, screen } from "@testing-library/react";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { reiniciarLoja } from "@/lib/dados/demonstracao/loja";

vi.mock("@/lib/auth/sessao", () => {
  let sessaoAtual: SessaoUsuario | null = null;
  return {
    obterSessao: async () => sessaoAtual,
    exigirSessao: async (_caminho?: string) => {
      if (!sessaoAtual) throw new Error("sem sessão no teste");
      return sessaoAtual;
    },
    __definirSessao: (s: SessaoUsuario | null) => {
      sessaoAtual = s;
    },
  };
});

function sessaoDe(nome: string): SessaoUsuario {
  const usuario = USUARIOS.find((u) => u.nome === nome);
  if (!usuario) throw new Error(nome);
  return {
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal: "aal2",
    aalPossivel: "aal2",
  };
}

async function logarComo(nome: string) {
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definirSessao: (s: SessaoUsuario | null) => void;
  };
  modulo.__definirSessao(sessaoDe(nome));
}

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(async () => {
  // jsdom não tem scrollIntoView (a BarraPeriodo rola a pílula ativa).
  Element.prototype.scrollIntoView = vi.fn();
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  await logarComo("Perfil Teste Comercial");
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

// A primeira renderização importa a tela inteira; sob carga passa de 5 s.
describe("PaginaTarefas", { timeout: 20_000 }, () => {
  it("lista as tarefas do comercial logado, agrupadas por vencimento", async () => {
    const { default: PaginaTarefas } = await import("./page");
    render(await PaginaTarefas({ searchParams: Promise.resolve({}) }));

    expect(
      screen.getByRole("heading", { name: "Tarefas" }),
    ).toBeInTheDocument();
    // Tarefas do seed atribuídas ao papel comercial ou à pessoa comercial.
    expect(
      screen.getByText("Retomar a conversa com a Beatriz Teste Cedro"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Conferir o formulário do contrato da Vanessa Teste Horizonte",
      ),
    ).toBeInTheDocument();
    // Métricas de período (19/12): a barra e os indicadores do período.
    expect(screen.getByText("Atrasadas no período")).toBeInTheDocument();
    expect(screen.getByText("Concluídas no período")).toBeInTheDocument();
    // Tarefa da coordenação não aparece para o comercial.
    expect(
      screen.queryByText("Agendar a consulta pré-natal da Família Teste Íris"),
    ).not.toBeInTheDocument();
  });

  it("cada tarefa diz por que existe e o que fazer, e a tela explica como as tarefas funcionam", async () => {
    const { default: PaginaTarefas } = await import("./page");
    render(await PaginaTarefas({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText("Como as tarefas funcionam")).toBeInTheDocument();
    const cartoes = screen
      .getAllByRole("heading", { level: 3 })
      .map((titulo) => titulo.closest("[data-tarefa]"))
      .filter((cartao): cartao is Element => cartao !== null);
    expect(cartoes.length).toBeGreaterThan(0);
    for (const cartao of cartoes) {
      expect(cartao).toHaveTextContent("Por que existe");
    }
    // O freio: de onde veio, sem repetir o "o que fazer" que a faixa já diz.
    const freio = screen
      .getByRole("heading", {
        name: "Justificar o freio da Camila Teste Bruma",
      })
      .closest("[data-tarefa]")!;
    expect(freio).toHaveTextContent("Nasceu quando o freio foi acionado");
    expect(freio).not.toHaveTextContent("O que fazer");
    // O follow-up: de onde veio e o que fazer.
    const cedro = screen
      .getByRole("heading", {
        name: "Retomar a conversa com a Beatriz Teste Cedro",
      })
      .closest("[data-tarefa]")!;
    expect(cedro).toHaveTextContent("retorno combinado");
    expect(cedro).toHaveTextContent("O que fazer");
  });

  it("sem sessão, exigirSessao interrompe a renderização", async () => {
    const modulo = (await import("@/lib/auth/sessao")) as unknown as {
      __definirSessao: (s: SessaoUsuario | null) => void;
    };
    modulo.__definirSessao(null);
    const { default: PaginaTarefas } = await import("./page");
    await expect(
      PaginaTarefas({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow();
  });
});
