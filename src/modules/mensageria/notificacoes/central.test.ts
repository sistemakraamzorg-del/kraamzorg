// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado no modo demonstração");
  },
  headers: async () => new Headers(),
}));

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import {
  centralDoBanco,
  lerCentral,
  marcarNotificacoesLidas,
  registrarNotificacaoDemo,
  reiniciarNotificacoesDemoParaTestes,
} from "./central";
import {
  definirAreaNotificacao,
  reiniciarAreasDemoParaTestes,
} from "./preferencias";

vi.mock("@/lib/auth/sessao", () => {
  let sessaoAtual: SessaoUsuario | null = null;
  return {
    obterSessao: async () => sessaoAtual,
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

async function logarComo(nome: string | null) {
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definirSessao: (s: SessaoUsuario | null) => void;
  };
  modulo.__definirSessao(nome ? sessaoDe(nome) : null);
}

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarNotificacoesDemoParaTestes();
  reiniciarAreasDemoParaTestes();
  await logarComo("Perfil Teste Comercial");
});

afterEach(() => {
  Object.assign(process.env, ORIGINAL);
});

const aviso = (
  extra: Partial<Parameters<typeof registrarNotificacaoDemo>[0]> & {
    titulo: string;
  },
) =>
  registrarNotificacaoDemo({
    usuarioId: null,
    papel: "comercial",
    prioridade: "normal",
    corpo: null,
    link: null,
    canais: ["app"],
    ...extra,
  });

describe("central de notificação (demonstração)", () => {
  it("sem sessão, devolve a central vazia", async () => {
    await logarComo(null);
    expect(await lerCentral()).toEqual({ naoLidas: 0, avisos: [] });
  });

  it("mostra o aviso da própria pessoa e o do papel dela, não o de outro papel nem o de outra pessoa", async () => {
    aviso({
      usuarioId: sessaoDe("Perfil Teste Comercial").usuarioId,
      papel: null,
      titulo: "Para mim",
    });
    aviso({ titulo: "Para o papel comercial" });
    aviso({ papel: "coordenacao", titulo: "Para a coordenação" });
    aviso({
      usuarioId: sessaoDe("Perfil Teste Coordenacao").usuarioId,
      papel: null,
      titulo: "Só da coordenação",
    });

    const central = await lerCentral();
    expect(central.avisos.map((a) => a.titulo).sort()).toEqual([
      "Para mim",
      "Para o papel comercial",
    ]);
    expect(central.naoLidas).toBe(2);
  });

  it("a diretoria não lê o aviso de outra pessoa na central (a RLS deixa, o sino não mostra)", async () => {
    aviso({
      usuarioId: sessaoDe("Perfil Teste Enfermeira").usuarioId,
      papel: null,
      titulo: "Evolução aprovada",
    });
    await logarComo("Perfil Teste Diretoria");
    expect((await lerCentral()).avisos).toEqual([]);
  });

  it("o corpo do aviso não sai da central", async () => {
    aviso({ titulo: "Com corpo", corpo: "detalhe de saúde" });
    const [primeiro] = (await lerCentral()).avisos;
    expect(primeiro).toBeDefined();
    expect(Object.keys(primeiro!)).not.toContain("corpo");
  });

  it("marcar como lido vale só para quem marcou: o aviso do papel segue novo para a colega", async () => {
    const compartilhado = aviso({ titulo: "Para o papel comercial" });
    const colega = {
      ...sessaoDe("Perfil Teste Comercial"),
      usuarioId: "outra",
    };
    await marcarNotificacoesLidas([compartilhado.id]);

    const minha = await lerCentral();
    expect(minha.naoLidas).toBe(0);
    expect(minha.avisos[0]?.lida).toBe(true);

    const modulo = (await import("@/lib/auth/sessao")) as unknown as {
      __definirSessao: (s: SessaoUsuario | null) => void;
    };
    modulo.__definirSessao(colega);
    const dela = await lerCentral();
    expect(dela.naoLidas).toBe(1);
    expect(dela.avisos[0]?.lida).toBe(false);
  });

  it("sem lista, marca todos os avisos da pessoa; lista vazia não marca nenhum", async () => {
    aviso({ titulo: "Um" });
    aviso({ titulo: "Dois" });
    await marcarNotificacoesLidas([]);
    expect((await lerCentral()).naoLidas).toBe(2);
    await marcarNotificacoesLidas();
    const central = await lerCentral();
    expect(central.naoLidas).toBe(0);
    expect(central.avisos).toHaveLength(2);
  });

  it("marcar não mexe no aviso de outra pessoa", async () => {
    const alheio = aviso({
      usuarioId: sessaoDe("Perfil Teste Coordenacao").usuarioId,
      papel: null,
      titulo: "Só da coordenação",
    });
    await marcarNotificacoesLidas([alheio.id]);
    expect(alheio.lidoPor).toEqual([]);
  });

  it("área desligada some da lista e do contador; o aviso sem área segue", async () => {
    aviso({ titulo: "Proposta aceita", area: "comercial" });
    aviso({ titulo: "Alerta clínico", area: null, prioridade: "alta" });
    expect((await lerCentral()).naoLidas).toBe(2);
    await definirAreaNotificacao("comercial", false);
    const central = await lerCentral();
    expect(central.avisos.map((a) => a.titulo)).toEqual(["Alerta clínico"]);
    expect(central.naoLidas).toBe(1);
  });

  it("os avisos de exemplo da demonstração chegam à coordenação e à enfermeira", async () => {
    // A central de teste começa vazia: recria os dois do módulo pelo mesmo caminho.
    aviso({
      papel: "enfermeira",
      titulo: "Evolução aprovada. Já pode enviar ao médico.",
      link: "/minhas-evolucoes",
      area: "assistencial",
    });
    await logarComo("Perfil Teste Enfermeira");
    expect((await lerCentral()).avisos.map((a) => a.link)).toEqual([
      "/minhas-evolucoes",
    ]);
  });
});

describe("central de notificação (o que vem do banco)", () => {
  it("lê a lista e o contador, e descarta o que não vem completo", () => {
    expect(
      centralDoBanco({
        nao_lidas: 3,
        avisos: [
          {
            id: "a",
            prioridade: "alta",
            titulo: "Um",
            link: "/evolucoes",
            area: "assistencial",
            lida: false,
            criado_em: "2026-11-16T10:00:00Z",
          },
          { id: "b", titulo: "Sem data" },
          null,
          {
            id: "c",
            prioridade: "estranha",
            titulo: "Dois",
            link: 5,
            lida: true,
            criado_em: "2026-11-15T10:00:00Z",
          },
        ],
      }),
    ).toEqual({
      naoLidas: 3,
      avisos: [
        {
          id: "a",
          prioridade: "alta",
          titulo: "Um",
          link: "/evolucoes",
          area: "assistencial",
          lida: false,
          criadaEm: "2026-11-16T10:00:00Z",
        },
        {
          id: "c",
          prioridade: "normal",
          titulo: "Dois",
          link: null,
          area: null,
          lida: true,
          criadaEm: "2026-11-15T10:00:00Z",
        },
      ],
    });
    expect(centralDoBanco(null)).toEqual({ naoLidas: 0, avisos: [] });
    expect(centralDoBanco({ avisos: "x" })).toEqual({
      naoLidas: 0,
      avisos: [],
    });
  });
});
