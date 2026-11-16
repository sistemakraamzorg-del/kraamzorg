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
import { reiniciarArmazenamentoMemoria } from "@/lib/armazenamento/memoria";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { reiniciarLojaEvolucao } from "@/lib/dados/demonstracao/evolucao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { textosDoConteudo, type ConteudoEvolucao } from "@/lib/pdf";
import { GET as abrirLink } from "@/app/(publico)/r/[token]/route";
import { estadoInicialEvolucao } from "./estado-acoes";
import { painelDoPeriodo, textoLivreDe } from "./final";
import {
  acaoAprovarEvolucaoFinal,
  acaoCompartilharEvolucao,
  acaoSalvarEvolucaoFinal,
} from "./final-acoes";

/**
 * Evolução final da reunião de 15/10, sobre o repositório de demonstração
 * (que repete a 0052): texto livre por documento, aprovação da
 * coordenação, Compartilhar relatório com link curto que abre o PDF sem
 * sessão e sem nome na URL, e o painel de consulta do período.
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};
const AURORA = "00000000-0000-4000-8610-000000000001";

async function entrar(nome: string) {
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
    aal: "aal2",
    aalPossivel: "aal2",
  });
}

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [chave, valor] of Object.entries(campos)) f.set(chave, valor);
  return f;
}

async function documento(slug: "puerperal" | "bebe-1") {
  const { evolucoes } = await obterRepositorios();
  const base = await evolucoes.base(AURORA);
  const bebeId = slug === "puerperal" ? null : base.bebes[0]!.id;
  const r = base.relatorios.find(
    (x) => x.tipo === (slug === "puerperal" ? "puerperal" : "neonatal") && x.bebeId === bebeId,
  );
  return { base, bebeId, detalhe: r ? await evolucoes.obter(r.id) : null };
}

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLojaEvolucao();
  reiniciarArmazenamentoMemoria();
  await entrar("Perfil Teste Enfermeira");
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

const TEXTO =
  "Puérpera evoluiu bem no período, com sinais vitais estáveis.\n\nAmamentação em livre demanda.";

describe("evolução final em texto livre", () => {
  it("travessão não passa; texto certo salva e vai para a aprovação num toque", async () => {
    const ruim = await acaoSalvarEvolucaoFinal(
      estadoInicialEvolucao,
      formulario({ acompanhamentoId: AURORA, documento: "puerperal", texto: "Bem \u2014 estável", entregar: "1" }),
    );
    expect(ruim.pontos?.join(" ")).toMatch(/travessão/);
    expect((await documento("puerperal")).detalhe?.status).toBe("rascunho");

    const { detalhe: antes } = await documento("puerperal");
    const bom = await acaoSalvarEvolucaoFinal(
      estadoInicialEvolucao,
      formulario({
        acompanhamentoId: AURORA,
        documento: "puerperal",
        texto: TEXTO,
        versao: String(antes!.versao),
        entregar: "1",
      }),
    );
    expect(bom.erro).toBeUndefined();
    const { detalhe } = await documento("puerperal");
    expect(detalhe?.status).toBe("em_revisao");
    expect(textoLivreDe(detalhe?.conteudo)).toBe(TEXTO);
    const conteudo = detalhe!.conteudo.conteudo as unknown as ConteudoEvolucao;
    expect(conteudo.folhaDeRosto?.linhas.map((l) => l.rotulo)).toEqual(
      expect.arrayContaining(["Paciente", "Período do acompanhamento"]),
    );
    expect(textosDoConteudo(conteudo)).toEqual(
      expect.arrayContaining([
        "Puérpera evoluiu bem no período, com sinais vitais estáveis.",
        "Amamentação em livre demanda.",
      ]),
    );
  });

  it("aprovado, o Compartilhar relatório devolve o texto com o link curto, que abre o PDF sem sessão", async () => {
    await acaoSalvarEvolucaoFinal(
      estadoInicialEvolucao,
      formulario({ acompanhamentoId: AURORA, documento: "bebe-1", texto: TEXTO, entregar: "1" }),
    );
    const { detalhe } = await documento("bebe-1");
    // A enfermeira ainda não pode compartilhar: falta a aprovação.
    expect(await acaoCompartilharEvolucao(detalhe!.id)).toHaveProperty("erro");

    await entrar("Perfil Teste Coordenacao");
    expect((await acaoAprovarEvolucaoFinal(detalhe!.id, detalhe!.versao)).erro).toBeUndefined();

    await entrar("Perfil Teste Enfermeira");
    const r = await acaoCompartilharEvolucao(detalhe!.id);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.texto).toContain(r.link);
    expect(r.texto).not.toContain("@@LINK@@");
    expect(r.texto).not.toMatch(/[\u2013\u2014]|\{\w+\}/);
    const token = r.link.split("/r/")[1]!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    // Nada da família no link.
    const { base } = await documento("bebe-1");
    for (const nome of [base.familiaNome, base.paciente?.nome, base.bebes[0]!.nome]) {
      if (nome) expect(r.link).not.toContain(nome);
    }
    expect((await documento("bebe-1")).detalhe?.status).toBe("enviado");

    const pdf = await abrirLink(new Request(r.link), { params: Promise.resolve({ token }) });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("Content-Type")).toBe("application/pdf");
    expect(pdf.headers.get("Cache-Control")).toContain("no-store");

    const falso = await abrirLink(new Request("http://x/r/abc"), {
      params: Promise.resolve({ token: "A".repeat(24) }),
    });
    expect(falso.status).toBe(404);
  }, 60_000);

  it("o painel traz os pesos por dia, o ganho a partir do menor peso e o menor e o maior sinal", async () => {
    const { base, bebeId } = await documento("bebe-1");
    const neo = painelDoPeriodo(base, "neonatal", bebeId);
    expect(neo.pesos.length).toBeGreaterThan(0);
    expect(neo.pesos.map((p) => p.dia)).toEqual([...neo.pesos.map((p) => p.dia)].sort((a, b) => a - b));
    expect(neo.ganhoAbsolutoG).not.toBeNull();
    expect(neo.sinais.map((s) => s.rotulo)).toContain("Temperatura");
    for (const s of neo.sinais) expect(s.faixa.min).toBeLessThanOrEqual(s.faixa.max);

    const pue = painelDoPeriodo(base, "puerperal", null);
    expect(pue.pesos).toEqual([]);
    expect(pue.sinais.map((s) => s.rotulo)).toContain("Pressão sistólica");
  });
});
