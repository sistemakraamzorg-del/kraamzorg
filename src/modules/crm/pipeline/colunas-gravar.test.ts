// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error(
      "cookies() não deveria ser chamado neste teste (modo demonstração)",
    );
  },
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import {
  COLUNAS_P1_PADRAO,
  CHAVE_PIPELINE_COLUNAS,
  CHAVE_PIPELINE_COLUNAS_P1,
  criarColuna,
  normalizarColunas,
  UNIVERSO_P1,
  UNIVERSO_P2,
} from "./colunas";
import {
  gravarColunasPipeline,
  lerColunasPipeline,
  lerRotuloMaxColunas,
} from "./dados";
import { salvarColunasPipelineAction } from "./acoes-colunas";

vi.mock("@/lib/auth/sessao", () => {
  let sessaoAtual: SessaoUsuario | null = null;
  return {
    obterSessao: async () => sessaoAtual,
    exigirSessao: async () => {
      if (!sessaoAtual) throw new Error("sem sessão no teste");
      return sessaoAtual;
    },
    __definirSessao: (s: SessaoUsuario | null) => {
      sessaoAtual = s;
    },
  };
});

async function logarComo(nome: string) {
  const usuario = USUARIOS.find((u) => u.nome === nome);
  if (!usuario) throw new Error(nome);
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definirSessao: (s: SessaoUsuario | null) => void;
  };
  modulo.__definirSessao({
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal: "aal2",
    aalPossivel: "aal2",
  });
}

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

const formulario = (pipeline: number, colunas: unknown) => {
  const f = new FormData();
  f.set("pipeline", String(pipeline));
  f.set("colunas", JSON.stringify(colunas));
  return f;
};

describe("gravar e ler as colunas dos dois quadros (R6c, ação 10)", () => {
  it("o limite do nome da coluna vem do parâmetro, não do código", async () => {
    await logarComo("Perfil Teste Diretoria");
    expect(await lerRotuloMaxColunas()).toBe(40);
    const loja = obterLoja();
    loja.parametros.find(
      (p) => p.chave === "pipeline_colunas_rotulo_max",
    )!.valor = 5;
    expect(await lerRotuloMaxColunas()).toBe(5);
    const colunas = criarColuna(
      normalizarColunas(null, UNIVERSO_P2),
      UNIVERSO_P2,
      "Nome comprido",
      ["ganho"],
    );
    expect(await gravarColunasPipeline(2, colunas)).toMatch(/até 5/);
  });

  it("quadro de entrada: sem parâmetro vale um estágio por coluna; depois de gravar, a coordenação lê o regrupamento", async () => {
    await logarComo("Perfil Teste Diretoria");
    expect(await lerColunasPipeline(1)).toEqual(COLUNAS_P1_PADRAO);
    expect(
      obterLoja().parametros.some((p) => p.chave === CHAVE_PIPELINE_COLUNAS_P1),
    ).toBe(false);

    const novas = criarColuna(
      normalizarColunas(null, UNIVERSO_P1),
      UNIVERSO_P1,
      "Entrada",
      ["novo", "em_conversa_ia"],
    );
    expect(await gravarColunasPipeline(1, novas)).toBeNull();

    await logarComo("Perfil Teste Coordenacao");
    const lidas = await lerColunasPipeline(1);
    expect(lidas[0]).toEqual({
      estagios: ["novo", "em_conversa_ia"],
      rotulo: "Entrada",
      visivel: true,
    });
    // o quadro 2 não foi tocado
    expect(await lerColunasPipeline(2)).toEqual(
      normalizarColunas(null, UNIVERSO_P2),
    );
  });

  it("quadro de venda: regrava o parâmetro que já existe, com histórico", async () => {
    await logarComo("Perfil Teste Diretoria");
    const novas = criarColuna(
      normalizarColunas(null, UNIVERSO_P2),
      UNIVERSO_P2,
      "  Pós-fechamento  ",
      ["nota_fiscal_emitida", "aguardando_consulta_prenatal"],
    );
    expect(await gravarColunasPipeline(2, novas)).toBeNull();
    const gravado = obterLoja().parametros.find(
      (p) => p.chave === CHAVE_PIPELINE_COLUNAS,
    )!.valor as { rotulo?: string }[];
    expect(gravado.some((c) => c.rotulo === "Pós-fechamento")).toBe(true);
  });

  it("a tela não conserta: recusa o que deixaria família sem coluna e não grava", async () => {
    await logarComo("Perfil Teste Diretoria");
    const antes = JSON.stringify(
      obterLoja().parametros.find((p) => p.chave === CHAVE_PIPELINE_COLUNAS)!
        .valor,
    );
    const faltando = normalizarColunas(null, UNIVERSO_P2).slice(1);
    expect(await gravarColunasPipeline(2, faltando)).toMatch(/nenhuma família/);
    expect(
      JSON.stringify(
        obterLoja().parametros.find((p) => p.chave === CHAVE_PIPELINE_COLUNAS)!
          .valor,
      ),
    ).toBe(antes);
  });

  it("a action só deixa a diretoria gravar e confere o quadro e o valor", async () => {
    const certo = normalizarColunas(null, UNIVERSO_P1);
    await logarComo("Perfil Teste Comercial");
    expect(await salvarColunasPipelineAction({}, formulario(1, certo))).toEqual(
      { erro: "A diretoria faz essa alteração." },
    );

    await logarComo("Perfil Teste Diretoria");
    expect(
      (await salvarColunasPipelineAction({}, formulario(3, certo))).erro,
    ).toMatch(/Tente de novo/);
    expect(
      (await salvarColunasPipelineAction({}, formulario(1, { a: 1 }))).erro,
    ).toMatch(/Tente de novo/);
    expect(
      (await salvarColunasPipelineAction({}, formulario(1, certo.slice(1))))
        .erro,
    ).toMatch(/nenhuma família/);
    const ok = await salvarColunasPipelineAction({}, formulario(1, certo));
    expect(ok.sucesso).toMatch(/quadro de entrada/);
  });
});
