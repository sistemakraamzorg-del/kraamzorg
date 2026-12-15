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
import { reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import { listarPipelineTela } from "./dados";
import {
  acaoCriarLead,
  acaoMarcarEquipe,
  acaoMarcarPerdido,
  acaoTransicionar,
  acaoVoltarParaLeads,
} from "./acoes";
import { estadoInicialPipeline } from "./estado-acoes";

// D-40: o banco recusa as duas trocas de uma família que já contratou; a tela
// diz o contrário conforme o sentido.
vi.mock("./dados", async (original) => ({
  ...(await original<typeof import("./dados")>()),
  marcarEquipe: async () => {
    throw new Error("equipe:conversa_de_cliente");
  },
  voltarParaLeads: async () => {
    throw new Error("equipe:conversa_de_cliente");
  },
}));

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

function sessaoDe(nome: string, aal: "aal1" | "aal2" = "aal2"): SessaoUsuario {
  const usuario = USUARIOS.find((u) => u.nome === nome);
  if (!usuario) throw new Error(nome);
  return {
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal,
    aalPossivel: "aal2",
  };
}

async function logarComo(nome: string, aal: "aal1" | "aal2" = "aal2") {
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definirSessao: (s: SessaoUsuario | null) => void;
  };
  modulo.__definirSessao(sessaoDe(nome, aal));
}

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  await logarComo("Perfil Teste Comercial", "aal1");
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("acaoTransicionar", () => {
  it("move a oportunidade e revalida a tela", async () => {
    const [aurora] = await listarPipelineTela({ pipeline: 1, busca: "Aurora" });
    const formulario = new FormData();
    formulario.set("oportunidadeId", aurora!.oportunidadeId);
    formulario.set("pipeline", "1");
    formulario.set("para", "em_conversa_ia");

    const resultado = await acaoTransicionar(estadoInicialPipeline, formulario);
    expect(resultado.erro).toBeUndefined();
    expect(resultado.sucesso).toBeTruthy();

    const [depois] = await listarPipelineTela({ pipeline: 1, busca: "Aurora" });
    expect(depois?.estagioP1).toBe("em_conversa_ia");
  });

  it("campo faltando devolve erro em português, sem mexer em nada", async () => {
    const formulario = new FormData();
    formulario.set("pipeline", "1");
    const resultado = await acaoTransicionar(estadoInicialPipeline, formulario);
    expect(resultado.erro).toBeTruthy();
    expect(resultado.erro).not.toMatch(/[-–—]/); // sem travessão nem meia-risca
  });
});

describe("acaoMarcarPerdido", () => {
  it("sem motivo, pede para escolher um (o motivo alimenta o relatório de perdas)", async () => {
    const [cedro] = await listarPipelineTela({ pipeline: 1, busca: "Cedro" });
    const formulario = new FormData();
    formulario.set("oportunidadeId", cedro!.oportunidadeId);
    formulario.set("pipeline", "1");
    const resultado = await acaoMarcarPerdido(
      estadoInicialPipeline,
      formulario,
    );
    expect(resultado.erro).toBe(
      "Escolha um motivo. Ele alimenta o relatório de perdas.",
    );
  });

  it("com motivo, marca como perdida", async () => {
    const [cedro] = await listarPipelineTela({ pipeline: 1, busca: "Cedro" });
    const formulario = new FormData();
    formulario.set("oportunidadeId", cedro!.oportunidadeId);
    formulario.set("pipeline", "1");
    formulario.set("motivo", "preco");
    formulario.set("detalhe", "Achou caro.");
    const resultado = await acaoMarcarPerdido(
      estadoInicialPipeline,
      formulario,
    );
    expect(resultado.sucesso).toBeTruthy();

    const [depois] = await listarPipelineTela({ pipeline: 1, busca: "Cedro" });
    expect(depois?.estagioP1).toBe("perdido");
    expect(depois?.motivoPerda).toBe("preco");
  });
});

describe("acaoCriarLead", () => {
  function formularioValido() {
    const formulario = new FormData();
    formulario.set("nomeFamilia", "Família Teste Ação de Cadastro");
    formulario.set("nomeContato", "Juliana");
    formulario.set("papelContato", "mae");
    formulario.set("telefoneE164", "11955554444");
    formulario.set("origem", "site");
    return formulario;
  }

  it("cadastra e a família aparece no pipeline", async () => {
    const resultado = await acaoCriarLead(
      estadoInicialPipeline,
      formularioValido(),
    );
    expect(resultado.sucesso).toBeTruthy();
    const cartoes = await listarPipelineTela({
      pipeline: 1,
      busca: "Ação de Cadastro",
    });
    expect(cartoes).toHaveLength(1);
  });

  it("nome muito curto devolve erro sem cadastrar nada", async () => {
    const formulario = formularioValido();
    formulario.set("nomeFamilia", "A");
    const resultado = await acaoCriarLead(estadoInicialPipeline, formulario);
    expect(resultado.erro).toBeTruthy();
    const cartoes = await listarPipelineTela({ pipeline: 1 });
    expect(cartoes.some((c) => c.nomeFamilia === "A")).toBe(false);
  });

  it("papel diferente de comercial ou diretoria não cadastra", async () => {
    await logarComo("Perfil Teste Coordenacao");
    const resultado = await acaoCriarLead(
      estadoInicialPipeline,
      formularioValido(),
    );
    expect(resultado.erro).toBeTruthy();
  });

  // [v4.8] D-26 (ações 41 e 42 da Revisão 2)
  async function origemDoCartao(busca: string) {
    const cartoes = await listarPipelineTela({ pipeline: 1, busca });
    expect(cartoes).toHaveLength(1);
    return { origem: cartoes[0]?.origem, outro: cartoes[0]?.origemOutro };
  }

  it("origem outro guarda o texto livre, que aparece no cartão", async () => {
    const formulario = formularioValido();
    formulario.set("origem", "outro");
    formulario.set("origemOutro", "  Palestra na maternidade  ");
    const resultado = await acaoCriarLead(estadoInicialPipeline, formulario);
    expect(resultado.sucesso).toBeTruthy();
    expect(await origemDoCartao("Ação de Cadastro")).toEqual({
      origem: "outro",
      outro: "Palestra na maternidade",
    });
  });

  it("indicação do obstetra e do pediatra são origens próprias, sem texto livre", async () => {
    const formulario = formularioValido();
    formulario.set("origem", "indicacao_pediatra");
    formulario.set("origemOutro", "não deveria ficar");
    const resultado = await acaoCriarLead(estadoInicialPipeline, formulario);
    expect(resultado.sucesso).toBeTruthy();
    expect(await origemDoCartao("Ação de Cadastro")).toEqual({
      origem: "indicacao_pediatra",
      outro: null,
    });
  });

  it("texto livre acima do limite devolve erro e não cadastra", async () => {
    const formulario = formularioValido();
    formulario.set("origem", "outro");
    formulario.set("origemOutro", "a".repeat(201));
    const resultado = await acaoCriarLead(estadoInicialPipeline, formulario);
    expect(resultado.erro).toBe("Escreva a origem em até 200 letras.");
    const cartoes = await listarPipelineTela({
      pipeline: 1,
      busca: "Ação de Cadastro",
    });
    expect(cartoes).toHaveLength(0);
  });
});

describe("recusa de quem já contratou (D-40)", () => {
  const CONVERSA = "0b7d3f8e-9d5c-4a0e-8f43-6f2f4f1d9a11";

  it("ao marcar, diz que a conversa não pode ir para Equipe e parceiros", async () => {
    const f = new FormData();
    f.set("categoria", "prestador");
    f.set("conversaId", CONVERSA);
    const r = await acaoMarcarEquipe(estadoInicialPipeline, f);
    expect(r.erro).toContain("não pode ir para Equipe e parceiros");
  });

  it("ao voltar, não diz que não pode ir para a Equipe", async () => {
    const f = new FormData();
    f.set("conversaId", CONVERSA);
    const r = await acaoVoltarParaLeads(estadoInicialPipeline, f);
    expect(r.erro).toContain("não volta para a lista de leads");
    expect(r.erro).not.toContain("ir para Equipe");
  });
});
