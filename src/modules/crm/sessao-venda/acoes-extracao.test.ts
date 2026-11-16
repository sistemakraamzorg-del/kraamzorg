// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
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
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import {
  obterLojaOperacao,
  reiniciarLojaOperacao,
} from "@/lib/dados/demonstracao/operacao";
import {
  obterLojaTranscricao,
  reiniciarLojaTranscricao,
} from "@/lib/dados/demonstracao/transcricao";
import { reiniciarLojaVenda } from "@/lib/dados/demonstracao/venda";
import { GRAVACAO_GRUTA } from "@/lib/dados/demonstracao/venda-fixtures";
import {
  acaoAtualizarDppDaFamilia,
  acaoBuscarDadosNaTranscricao,
  acaoConfirmarSugestaoSessao,
  acaoDecidirSugestao,
  acaoMarcarSugestoesAplicadas,
  acaoGuardarTranscricaoPrenatal,
} from "./acoes-extracao";
import { lerExtracaoTela } from "./dados";
import { estadoInicialSessao } from "./estado-acoes";

/**
 * As ações da transcrição (R6, ações 15 a 17) sobre a loja da demonstração:
 * o envio à IA só acontece com o parâmetro ligado e a chave presente, o que
 * volta é só sugestão pendente e a ficha da entrevista não muda.
 */

const ORIGINAL = { ...process.env };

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

function ligar(valor: boolean) {
  obterLoja().parametros.find(
    (p) => p.chave === "transcricao_extracao_ativa",
  )!.valor = valor;
}

const consultaMarcada = () =>
  obterLojaOperacao().consultas.find((c) => c.status === "agendada")!;

/** A IA de mentira: devolve o que o teste mandar, no formato do chat. */
function iaDevolve(sugestoes: unknown[]) {
  const fetchFalso = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ sugestoes }) } }],
        }),
        { status: 200 },
      ),
  );
  vi.stubGlobal("fetch", fetchFalso);
  return fetchFalso;
}

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_MODELO_EXTRACAO;
  reiniciarLoja();
  reiniciarLojaVenda();
  reiniciarLojaOperacao();
  reiniciarLojaTranscricao();
  await entrar("Perfil Teste Coordenacao");
});

afterEach(() => {
  process.env = { ...ORIGINAL };
  vi.unstubAllGlobals();
});

describe("acaoBuscarDadosNaTranscricao", () => {
  it("com o parâmetro desligado, nada sai para a IA, nem com a chave presente", async () => {
    ligar(false); // a demonstração nasce com ele ligado (parametros.json)
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
    const fetchFalso = iaDevolve([]);
    const resultado = await acaoBuscarDadosNaTranscricao({
      sessaoVendaId: GRAVACAO_GRUTA.sessaoId,
    });
    expect(resultado).toEqual({
      ok: false,
      erro: expect.stringMatching(/está desligada/),
    });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("ligada mas sem chave ou modelo: diz o que falta e não chama ninguém", async () => {
    ligar(true);
    const fetchFalso = iaDevolve([]);
    const resultado = await acaoBuscarDadosNaTranscricao({
      sessaoVendaId: GRAVACAO_GRUTA.sessaoId,
    });
    expect(resultado).toEqual({
      ok: false,
      erro: expect.stringMatching(/^Falta configurar a IA neste ambiente\. /),
    });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("quem não conduziu a sessão não dispara a busca", async () => {
    ligar(true);
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
    const fetchFalso = iaDevolve([]);
    await entrar("Perfil Teste Comercial");
    const resultado = await acaoBuscarDadosNaTranscricao({
      sessaoVendaId: GRAVACAO_GRUTA.sessaoId,
    });
    expect(resultado.ok).toBe(false);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("ligada e configurada: o que a IA acha vira sugestão pendente, e a ficha não muda", async () => {
    ligar(true);
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
    const consulta = consultaMarcada();
    const fichaAntes = structuredClone(consulta.ficha);
    const fetchFalso = iaDevolve([
      { campo: "C.nome_do_bebe", valor: "Lia", trecho: "O nome vai ser Lia." },
      {
        campo: "C.sexo_do_bebe",
        valor: "Menino",
        trecho: "frase que ninguém disse aqui",
      },
      {
        campo: "B.idade_gestacional_atual",
        valor: "34s",
        trecho: "O nome vai ser Lia.",
      },
    ]);

    const resultado = await acaoBuscarDadosNaTranscricao({
      consultaPrenatalId: consulta.id,
      familiaId: consulta.familiaId,
    });
    expect(resultado).toEqual({ ok: true, quantidade: 1, descartadas: 2 });
    expect(fetchFalso).toHaveBeenCalledTimes(1);

    const { quadro } = await lerExtracaoTela({
      consultaPrenatalId: consulta.id,
    });
    // a confirmada na conversa fica; as pendentes foram trocadas pela nova
    expect(quadro?.sugestoes.map((s) => [s.campo, s.valor, s.status])).toEqual([
      ["A.como_chegou", "instagram", "confirmada"],
      ["C.nome_do_bebe", "Lia", "pendente"],
    ]);
    expect(consultaMarcada().ficha).toEqual(fichaAntes);
  });

  it("falha da IA não apaga as sugestões que já existiam", async () => {
    ligar(true);
    process.env.OPENAI_API_KEY = "chave-falsa-de-teste";
    process.env.OPENAI_MODELO_EXTRACAO = "modelo-teste";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("erro", { status: 500 })),
    );
    const consulta = consultaMarcada();
    const resultado = await acaoBuscarDadosNaTranscricao({
      consultaPrenatalId: consulta.id,
      familiaId: consulta.familiaId,
    });
    expect(resultado).toEqual({
      ok: false,
      erro: expect.stringMatching(/não respondeu agora/),
    });
    expect(
      obterLojaTranscricao().sugestoes.filter(
        (s) => s.consultaPrenatalId === consulta.id,
      ),
    ).toHaveLength(5);
  });

  it("pedido malformado é recusado antes de qualquer leitura", async () => {
    const resultado = await acaoBuscarDadosNaTranscricao({
      sessaoVendaId: "não é uuid",
    });
    expect(resultado.ok).toBe(false);
  });
});

describe("acaoDecidirSugestao e acaoGuardarTranscricaoPrenatal", () => {
  it("decide uma vez; a segunda tentativa explica o que houve", async () => {
    ligar(true);
    const [sugestao] = obterLojaTranscricao().sugestoes;
    expect(
      await acaoDecidirSugestao({
        sugestaoId: sugestao!.id,
        decisao: "confirmada",
      }),
    ).toEqual({ ok: true });
    expect(
      await acaoDecidirSugestao({
        sugestaoId: sugestao!.id,
        decisao: "descartada",
      }),
    ).toEqual({
      ok: false,
      erro: expect.stringMatching(/já foi confirmada ou descartada/),
    });
    expect(
      await acaoDecidirSugestao({
        sugestaoId: sugestao!.id,
        decisao: "pendente" as never,
      }),
    ).toEqual({ ok: false, erro: expect.any(String) });
  });

  it("guarda e apaga a transcrição da consulta pré-natal", async () => {
    const consulta = consultaMarcada();
    const formulario = new FormData();
    formulario.set("consultaId", consulta.id);
    formulario.set("familiaId", consulta.familiaId);
    formulario.set("transcricao", "Coordenação: bom dia, vamos começar.");
    formulario.set("origem", "arquivo");
    const guardou = await acaoGuardarTranscricaoPrenatal(
      estadoInicialSessao,
      formulario,
    );
    expect(guardou.sucesso).toMatch(/Transcrição guardada/);
    expect(obterLojaTranscricao().prenatal[consulta.id]?.origem).toBe(
      "arquivo",
    );

    formulario.set("transcricao", "");
    const apagou = await acaoGuardarTranscricaoPrenatal(
      estadoInicialSessao,
      formulario,
    );
    expect(apagou.sucesso).toMatch(/apagada/);
    expect(obterLojaTranscricao().prenatal[consulta.id]).toBeUndefined();
  });

  it("o comercial não guarda transcrição de consulta pré-natal", async () => {
    await entrar("Perfil Teste Comercial");
    const consulta = consultaMarcada();
    const formulario = new FormData();
    formulario.set("consultaId", consulta.id);
    formulario.set("familiaId", consulta.familiaId);
    formulario.set("transcricao", "texto");
    const resultado = await acaoGuardarTranscricaoPrenatal(
      estadoInicialSessao,
      formulario,
    );
    expect(resultado.erro).toMatch(/Seu acesso não permite/);
  });
});

describe("confirmar na família (R6c)", () => {
  const caminho = `/sessoes-venda/${GRAVACAO_GRUTA.sessaoId}`;
  const daGruta = (campo: string) =>
    obterLojaTranscricao().sugestoes.find(
      (s) => s.sessaoVendaId === GRAVACAO_GRUTA.sessaoId && s.campo === campo,
    )!;
  const familiaGruta = () =>
    obterLoja().familias.find((f) =>
      obterLojaTranscricao().sugestoes.some(
        (s) =>
          s.sessaoVendaId === GRAVACAO_GRUTA.sessaoId && s.familiaId === f.id,
      ),
    )!;

  it("confirma na tela da conversa; com a escolha, a DPP da família muda", async () => {
    ligar(true);
    const sexo = daGruta("C.sexo_do_bebe");
    expect(
      await acaoConfirmarSugestaoSessao({
        sugestaoId: sexo.id,
        atualizarDpp: false,
        caminho,
      }),
    ).toEqual({ ok: true, mudou: false });
    expect(sexo.status).toBe("confirmada");

    const dpp = daGruta("B.data_provavel_do_parto");
    const antes = familiaGruta().dpp;
    expect(dpp.valor).not.toBe(antes);
    expect(
      await acaoConfirmarSugestaoSessao({
        sugestaoId: dpp.id,
        atualizarDpp: true,
        caminho,
      }),
    ).toEqual({ ok: true, mudou: true });
    expect(familiaGruta().dpp).toBe(dpp.valor);
  });

  it("as recusas viram frases que dizem o que fazer e nada fica alterado", async () => {
    ligar(true);
    const sexo = daGruta("C.sexo_do_bebe");
    expect(
      await acaoConfirmarSugestaoSessao({
        sugestaoId: sexo.id,
        atualizarDpp: true,
        caminho,
      }),
    ).toEqual({
      ok: false,
      erro: expect.stringMatching(/não atualiza o cadastro da família/),
    });
    expect(sexo.status).toBe("pendente");
    expect(
      await acaoConfirmarSugestaoSessao({
        sugestaoId: "nao-e-uuid",
        atualizarDpp: false,
        caminho,
      }),
    ).toEqual({ ok: false, erro: expect.stringMatching(/Não achei/) });
    expect(
      await acaoConfirmarSugestaoSessao({
        sugestaoId: sexo.id,
        atualizarDpp: false,
        caminho: "/outra/pagina",
      }),
    ).toEqual({ ok: false, erro: expect.stringMatching(/Não achei/) });
  });

  it("o comercial que não conduziu não confirma", async () => {
    ligar(true);
    await entrar("Perfil Teste Comercial");
    const resultado = await acaoConfirmarSugestaoSessao({
      sugestaoId: daGruta("C.sexo_do_bebe").id,
      atualizarDpp: false,
      caminho,
    });
    expect(resultado.ok).toBe(false);
    expect(daGruta("C.sexo_do_bebe").status).toBe("pendente");
  });

  it("entrevista: atualizar a DPP da família depois de confirmar; confirmadas marcadas como aplicadas", async () => {
    ligar(true);
    const consulta = consultaMarcada();
    const dpp = obterLojaTranscricao().sugestoes.find(
      (s) =>
        s.consultaPrenatalId === consulta.id &&
        s.campo === "B.data_provavel_do_parto",
    )!;
    expect(
      await acaoAtualizarDppDaFamilia({
        sugestaoId: dpp.id,
        familiaId: consulta.familiaId,
      }),
    ).toEqual({
      ok: false,
      erro: expect.stringMatching(/Confirme a sugestão antes/),
    });
    await acaoDecidirSugestao({ sugestaoId: dpp.id, decisao: "confirmada" });
    expect(
      await acaoAtualizarDppDaFamilia({
        sugestaoId: dpp.id,
        familiaId: consulta.familiaId,
      }),
    ).toEqual({ ok: true, mudou: true });
    expect(
      obterLojaOperacao().familias.find((f) => f.id === consulta.familiaId)!
        .dpp,
    ).toBe(dpp.valor);

    const confirmada = obterLojaTranscricao().sugestoes.find(
      (s) =>
        s.consultaPrenatalId === consulta.id &&
        s.status === "confirmada" &&
        !s.aplicadaEm,
    )!;
    expect(
      await acaoMarcarSugestoesAplicadas({
        familiaId: consulta.familiaId,
        sugestaoIds: [confirmada.id],
      }),
    ).toEqual({ ok: true });
    expect(confirmada.aplicadaEm).toBeTruthy();
    expect(
      await acaoMarcarSugestoesAplicadas({
        familiaId: consulta.familiaId,
        sugestaoIds: [],
      }),
    ).toEqual({ ok: false, erro: expect.any(String) });
  });
});
