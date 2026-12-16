// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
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
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import { criarRepositorioModulo } from "../dados";
import { reiniciarLojaConfiguracoes } from "../dados/loja";
import { criarPacoteAction } from "./pacotes";

/**
 * O pacote sob medida criado de dentro da proposta usa esta mesma ação: ela
 * devolve o id do pacote, para a proposta marcar o pacote novo sem sair da
 * tela, e continua valendo a regra do banco (só a diretoria cria).
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

let sessao: SessaoUsuario;

async function entrar(nome: string) {
  const usuario = USUARIOS.find((u) => u.nome === nome)!;
  sessao = {
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal: "aal2",
    aalPossivel: "aal2",
  };
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definir: (s: SessaoUsuario | null) => void;
  };
  modulo.__definir(sessao);
}

function formulario() {
  const dados = new FormData();
  dados.set("nome", "Essencial 8 dias");
  dados.set("dias", "8");
  dados.set("horasPorVisita", "4");
  dados.set("valor", "5.600,00");
  dados.set("parcelasMaxSemJuros", "4");
  dados.set("sobMedida", "sim");
  dados.set("vigenciaInicio", "2026-10-27");
  return dados;
}

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaConfiguracoes();
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("criarPacoteAction", () => {
  it("devolve o id do pacote criado pela diretoria", async () => {
    await entrar("Perfil Teste Diretoria");
    const resultado = await criarPacoteAction({}, formulario());
    expect(resultado.erro).toBeUndefined();
    const repositorio = await criarRepositorioModulo("demonstracao", sessao);
    const criado = (await repositorio.listarPacotesComVersoes()).find(
      (p) => p.nome === "Essencial 8 dias",
    )!;
    expect(criado.sobMedida).toBe(true);
    expect(resultado.pacoteId).toBe(criado.id);
  });

  it("recusa quem não é da diretoria, sem devolver pacote", async () => {
    await entrar("Perfil Teste Comercial");
    const resultado = await criarPacoteAction({}, formulario());
    expect(resultado.erro).toBe("A diretoria faz essa alteração.");
    expect(resultado.pacoteId).toBeUndefined();
  });
});
