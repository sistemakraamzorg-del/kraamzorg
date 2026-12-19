// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "127.0.0.1:3000" }),
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado neste teste");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/sessao", () => {
  let atual: SessaoUsuario | null = null;
  return {
    obterSessao: async () => atual,
    exigirSessao: async () => {
      if (!atual) throw new Error("sem sessão no teste");
      return atual;
    },
    __definir: (s: SessaoUsuario | null) => {
      atual = s;
    },
  };
});

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { familiaPorNome, USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import { reiniciarLojaVenda } from "@/lib/dados/demonstracao/venda";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { acaoMarcarFechado, acaoSalvarProposta } from "./acoes";
import { estadoInicialProposta } from "./estado-acoes";

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

async function entrar(nome: string, aal: "aal1" | "aal2" = "aal2") {
  const usuario = USUARIOS.find((u) => u.nome === nome)!;
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definir: (s: SessaoUsuario | null) => void;
  };
  modulo.__definir({
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal,
    aalPossivel: "aal2",
  });
}

const gruta = familiaPorNome("Gruta").id;

async function formularioDaProposta(condicaoId = "") {
  const { venda } = await obterRepositorios();
  const oportunidadeId = (await venda.oportunidadeDaFamilia(gruta))!;
  const proposta = await venda.obterProposta(oportunidadeId);
  const formulario = new FormData();
  formulario.set("familiaId", gruta);
  formulario.set("oportunidadeId", oportunidadeId);
  formulario.set(
    "pacoteVersaoId",
    proposta.pacotes.find((p) => p.nome === "Essencial")!.pacoteVersaoId,
  );
  formulario.set("parcelas", "3");
  formulario.set("condicaoId", condicaoId);
  formulario.set("paraQuem", "propria");
  formulario.set("descontoPct", "0");
  return { formulario, oportunidadeId, proposta };
}

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaVenda();
  await entrar("Perfil Teste Comercial");
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

const oportunidade = (id: string) =>
  obterLoja().oportunidades.find((o) => o.id === id)!;

/**
 * "Marcar como fechado" (respostas Camila 18/12, item 2): leva a família
 * a Ganho pelo caminho que já existe (api.gerar_link_formulario_contrato),
 * passando antes por Proposta enviada quando ela está em qualificado ou
 * nutrição. Nenhuma transição nova.
 */
describe("marcar como fechado", () => {
  it("com a proposta salva, vai a Ganho e devolve o texto com o link", async () => {
    const { formulario, oportunidadeId } = await formularioDaProposta();
    await acaoSalvarProposta(estadoInicialProposta, formulario);
    const resultado = await acaoMarcarFechado(oportunidadeId, gruta);
    expect(resultado.ok).toBe(true);
    expect(oportunidade(oportunidadeId).estagioP2).toBe("ganho");
  });

  it("em qualificado, passa por Proposta enviada e chega a Ganho", async () => {
    const { formulario, oportunidadeId } = await formularioDaProposta();
    await acaoSalvarProposta(estadoInicialProposta, formulario);
    const o = oportunidade(oportunidadeId);
    o.estagioP2 = null;
    o.estagioP1 = "qualificado";
    o.pipeline = 1;
    const resultado = await acaoMarcarFechado(oportunidadeId, gruta);
    expect(resultado.ok).toBe(true);
    expect(oportunidade(oportunidadeId).estagioP2).toBe("ganho");
  });

  it("sem proposta salva, diz o que fazer e não mexe no estágio", async () => {
    const { oportunidadeId } = await formularioDaProposta();
    const o = oportunidade(oportunidadeId);
    o.estagioP2 = null;
    o.estagioP1 = "qualificado";
    const resultado = await acaoMarcarFechado(oportunidadeId, gruta);
    expect(resultado).toEqual({
      ok: false,
      erro: expect.stringMatching(/proposta/i),
    });
    expect(oportunidade(oportunidadeId).estagioP1).toBe("qualificado");
    expect(oportunidade(oportunidadeId).estagioP2).toBeNull();
  });

  it("desconto sem aprovação: frase simples e o estágio fica onde estava", async () => {
    const { formulario, oportunidadeId } = await formularioDaProposta();
    formulario.set("descontoPct", "10");
    formulario.set("descontoMotivo", "Família indicada por parceira");
    await acaoSalvarProposta(estadoInicialProposta, formulario);
    const resultado = await acaoMarcarFechado(oportunidadeId, gruta);
    expect(resultado).toEqual({
      ok: false,
      erro: expect.stringMatching(/aprovação da diretoria/),
    });
    if (!resultado.ok)
      expect(resultado.erro).not.toMatch(/venda:|[\u2014\u2013]/);
    expect(oportunidade(oportunidadeId).estagioP2).toBe("proposta_enviada");
  });
});
