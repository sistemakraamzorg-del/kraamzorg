// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`NEXT_REDIRECT ${destino}`);
  },
}));

import type { Papel } from "@/lib/auth/papeis";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import {
  notificacoesDemoParaTestes,
  reiniciarNotificacoesDemoParaTestes,
} from "@/modules/mensageria/notificacoes/central";
import type { NotificacaoInterna } from "@/modules/mensageria/notificacoes/tipos";
import {
  abrirSolicitacaoAction,
  comentarSolicitacaoAction,
  mudarEstadoSolicitacaoAction,
} from "./acoes";
import { reiniciarSolicitacoesDemoParaTestes } from "./demonstracao";

// A central da R6b (central.ts) troca a lista crua por lerCentral, que filtra
// por quem está logado; aqui o teste confere o que foi gravado, com papel e destino.
const listarNotificacoes = async (): Promise<NotificacaoInterna[]> =>
  notificacoesDemoParaTestes();
import {
  decidirMudanca,
  destinoDoAviso,
  ehQuemAtende,
  podeVer,
  usaACaixa,
  validarTela,
  validarTexto,
  veTodas,
} from "./regras";
import {
  abrirSolicitacao,
  listarSolicitacoes,
  mudarEstadoSolicitacao,
  obterSolicitacao,
} from "./repositorio";
import { detalheDoBanco, listaDoBanco } from "./supabase";
import { mensagemDoErro, TEXTOS_SOLICITACOES } from "./textos";
import { ErroSolicitacao } from "./tipos";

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

function usuario(papel: Papel) {
  const achado = USUARIOS.find((u) => u.papeis.includes(papel));
  if (!achado) throw new Error(papel);
  return achado;
}

async function logarComo(papel: Papel) {
  const u = usuario(papel);
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definirSessao: (s: SessaoUsuario | null) => void;
  };
  modulo.__definirSessao({
    usuarioId: u.id,
    nome: u.nome,
    email: u.email,
    papeis: [...u.papeis],
    ativo: true,
    aal: "aal2",
    aalPossivel: "aal2",
  });
}

function formulario(campos: Record<string, string>) {
  const f = new FormData();
  for (const [chave, valor] of Object.entries(campos)) f.set(chave, valor);
  return f;
}

function definirParametro(valor: unknown) {
  const p = obterLoja().parametros.find(
    (x) => x.chave === "solicitacoes_suporte",
  );
  if (!p) throw new Error("parametro");
  p.valor = valor as never;
}

function parametro(): Record<string, unknown> {
  const p = obterLoja().parametros.find(
    (x) => x.chave === "solicitacoes_suporte",
  );
  return JSON.parse(JSON.stringify(p?.valor)) as Record<string, unknown>;
}

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarSolicitacoesDemoParaTestes();
  reiniciarNotificacoesDemoParaTestes();
  await logarComo("comercial");
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("regras da caixa", () => {
  it("todos os papéis da equipe usam a caixa", () => {
    for (const p of [
      "comercial",
      "financeiro",
      "marketing",
      "coordenacao",
      "diretoria",
      "enfermeira",
      "contadora",
    ] as const) {
      expect(usaACaixa([p]), p).toBe(true);
    }
  });

  it("diretoria e coordenação veem todas; os outros só as que abriram", () => {
    expect(veTodas(["diretoria"])).toBe(true);
    expect(veTodas(["coordenacao"])).toBe(true);
    expect(veTodas(["comercial"])).toBe(false);
    expect(podeVer(["comercial"], "a", "a")).toBe(true);
    expect(podeVer(["comercial"], "a", "b")).toBe(false);
    expect(podeVer(["coordenacao"], "a", "b")).toBe(true);
  });

  it("só a diretoria atende; quem abriu apenas reabre a resolvida", () => {
    expect(ehQuemAtende(["diretoria"])).toBe(true);
    expect(ehQuemAtende(["coordenacao"])).toBe(false);
    const base = {
      papeis: ["comercial"] as Papel[],
      usuarioId: "a",
      abertaPor: "a",
    };
    expect(decidirMudanca({ ...base, de: "resolvida", para: "aberta" })).toBe(
      "mudar",
    );
    expect(() =>
      decidirMudanca({ ...base, de: "resolvida", para: "aguardando" }),
    ).toThrow(ErroSolicitacao);
    expect(() =>
      decidirMudanca({ ...base, de: "aberta", para: "resolvida" }),
    ).toThrow(ErroSolicitacao);
    expect(() =>
      decidirMudanca({
        ...base,
        usuarioId: "b",
        de: "resolvida",
        para: "aberta",
      }),
    ).toThrow(ErroSolicitacao);
    expect(
      decidirMudanca({
        ...base,
        papeis: ["diretoria"],
        usuarioId: "d",
        de: "aberta",
        para: "aberta",
      }),
    ).toBe("igual");
    expect(
      decidirMudanca({
        ...base,
        papeis: ["diretoria"],
        usuarioId: "d",
        de: "aberta",
        para: "resolvida",
      }),
    ).toBe("mudar");
  });

  it("o aviso vai para o outro lado de quem agiu", () => {
    expect(
      destinoDoAviso({ autor: "d", abertaPor: "a", respondidaPor: "d" }),
    ).toEqual({ usuarioId: "a" });
    expect(
      destinoDoAviso({ autor: "a", abertaPor: "a", respondidaPor: "d" }),
    ).toEqual({ usuarioId: "d" });
    expect(
      destinoDoAviso({ autor: "a", abertaPor: "a", respondidaPor: null }),
    ).toEqual({ papel: "diretoria" });
  });

  it("texto em branco ou acima do limite é recusado; tela só como caminho do sistema", () => {
    expect(validarTexto("  oi  ", 10, "titulo")).toBe("oi");
    expect(() => validarTexto("   ", 10, "titulo")).toThrow(
      "solicitacao:titulo_vazio",
    );
    expect(() => validarTexto("x".repeat(11), 10, "comentario")).toThrow(
      "solicitacao:comentario_grande",
    );
    const limites = {
      tituloMax: 1,
      descricaoMax: 1,
      comentarioMax: 1,
      telaMax: 20,
    };
    expect(validarTela(null, limites)).toBeNull();
    expect(validarTela("  ", limites)).toBeNull();
    expect(validarTela("/agenda", limites)).toBe("/agenda");
    for (const ruim of [
      "//outro.site",
      "https://outro.site",
      "agenda",
      `/${"x".repeat(25)}`,
    ]) {
      expect(() => validarTela(ruim, limites), ruim).toThrow(
        "solicitacao:tela_invalida",
      );
    }
  });
});

describe("textos", () => {
  it("nenhum texto vazio nem com travessão ou meia-risca", () => {
    const textos: [string, string][] = [];
    const visitar = (onde: string, valor: unknown) => {
      if (typeof valor === "string") textos.push([onde, valor]);
      else if (typeof valor === "function")
        textos.push([onde, String((valor as (n: number) => string)(2))]);
      else if (valor && typeof valor === "object")
        for (const [k, v] of Object.entries(valor)) visitar(`${onde}.${k}`, v);
    };
    visitar("T", TEXTOS_SOLICITACOES);
    expect(textos.length).toBeGreaterThan(40);
    for (const [onde, texto] of textos) {
      expect(texto.trim(), onde).not.toBe("");
      expect(texto, onde).not.toMatch(/[—–]/);
    }
  });

  it("o parâmetro de demonstração também não tem travessão nem texto vazio", () => {
    const json = JSON.stringify(parametro());
    expect(json).not.toMatch(/[—–]/);
    const avisos = parametro().avisos as Record<
      string,
      { titulo: string; corpo: string }
    >;
    for (const tipo of ["nova", "comentario", "estado"]) {
      expect(avisos[tipo]?.titulo.trim()).toBeTruthy();
      expect(avisos[tipo]?.corpo.trim()).toBeTruthy();
    }
  });

  it("código desconhecido cai na frase padrão", () => {
    expect(mensagemDoErro("nao_existe")).toBe(TEXTOS_SOLICITACOES.erros.padrao);
    expect(mensagemDoErro(null)).toBe(TEXTOS_SOLICITACOES.erros.padrao);
    expect(mensagemDoErro("resolvida")).toBe(
      TEXTOS_SOLICITACOES.erros.resolvida,
    );
  });
});

describe("demonstração: exemplos e visibilidade", () => {
  it("nasce com exemplos fictícios nos três estados, e cada um vê o que a regra deixa", async () => {
    await logarComo("diretoria");
    const todas = await listarSolicitacoes();
    expect(todas.contagem).toEqual({ aberta: 1, aguardando: 1, resolvida: 1 });
    expect(todas.veTodas).toBe(true);
    expect(todas.podeMudarEstado).toBe(true);
    // a resolvida vai para o fim da lista
    expect(todas.itens.at(-1)?.estado).toBe("resolvida");

    await logarComo("coordenacao");
    const coordenacao = await listarSolicitacoes();
    expect(coordenacao.itens).toHaveLength(3);
    expect(coordenacao.podeMudarEstado).toBe(false);

    await logarComo("comercial");
    const minhas = await listarSolicitacoes();
    expect(minhas.veTodas).toBe(false);
    expect(minhas.itens).toHaveLength(1);
    expect(minhas.itens.every((i) => i.minha)).toBe(true);
    expect(
      minhas.contagem.aberta +
        minhas.contagem.aguardando +
        minhas.contagem.resolvida,
    ).toBe(1);

    await logarComo("marketing");
    expect((await listarSolicitacoes()).itens).toHaveLength(0);
  });

  it("filtra por estado sem mexer na contagem", async () => {
    await logarComo("diretoria");
    const so = await listarSolicitacoes("resolvida");
    expect(so.itens.map((i) => i.estado)).toEqual(["resolvida"]);
    expect(so.contagem.aberta).toBe(1);
  });

  it("não abre a solicitação de outra pessoa; enfermeira e contadora abrem e veem só as próprias", async () => {
    await logarComo("diretoria");
    const alheia = (await listarSolicitacoes()).itens.find((i) => !i.minha)!;
    await logarComo("marketing");
    expect(await obterSolicitacao(alheia.id)).toBeNull();
    for (const papel of ["enfermeira", "contadora"] as const) {
      await logarComo(papel);
      expect((await listarSolicitacoes()).itens, papel).toHaveLength(0);
      expect(await obterSolicitacao(alheia.id), papel).toBeNull();
      const { id } = await abrirSolicitacao({
        titulo: "Pedido de ajuda",
        descricao: "Não consigo abrir a tela.",
        telaOrigem: null,
        prioridade: "normal",
      });
      const lista = await listarSolicitacoes();
      expect(lista.itens.map((i) => i.id), papel).toEqual([id]);
      expect(lista.podeMudarEstado, papel).toBe(false);
    }
  });

  it("a lista corta em lista_max e avisa que é truncada", async () => {
    await logarComo("diretoria");
    expect((await listarSolicitacoes()).truncada).toBe(false);
    definirParametro({ ...parametro(), lista_max: 1 });
    const lista = await listarSolicitacoes();
    expect(lista.truncada).toBe(true);
    expect(lista.itens).toHaveLength(1);
    expect(lista.contagem.aberta + lista.contagem.aguardando).toBeGreaterThan(
      0,
    );
  });
});

describe("demonstração: abrir, comentar e mudar o estado", () => {
  it("abrir grava no estado aberta e avisa a diretoria sem o texto da solicitação", async () => {
    await expect(
      abrirSolicitacaoAction(
        {},
        formulario({
          titulo: "Botão sem resposta",
          descricao: "Ao tocar nada acontece.",
          prioridade: "alta",
          telaOrigem: "/agenda",
        }),
      ),
    ).rejects.toThrow(/NEXT_REDIRECT \/mais\/solicitacoes\/[0-9a-f-]{36}/);
    const lista = await listarSolicitacoes();
    const nova = lista.itens.find((i) => i.titulo === "Botão sem resposta")!;
    expect(nova.estado).toBe("aberta");
    expect(nova.prioridade).toBe("alta");
    expect(nova.telaOrigem).toBe("/agenda");

    await logarComo("diretoria");
    const avisos = (await listarNotificacoes()).filter((n) =>
      n.link?.endsWith(nova.id),
    );
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      papel: "diretoria",
      usuarioId: null,
      prioridade: "alta",
      area: null,
    });
    expect(`${avisos[0]!.titulo} ${avisos[0]!.corpo}`).not.toMatch(
      /Botão|nada acontece/,
    );
  });

  it("recusa título em branco, texto acima do limite do parâmetro e tela fora do sistema", async () => {
    const base = {
      titulo: "T",
      descricao: "D",
      prioridade: "normal",
      telaOrigem: "",
    };
    const vazio = await abrirSolicitacaoAction(
      {},
      formulario({ ...base, titulo: "   " }),
    );
    expect(vazio.erro).toBe(TEXTOS_SOLICITACOES.erros.titulo_vazio);

    const novo = parametro();
    novo.titulo_max = 5;
    definirParametro(novo);
    const grande = await abrirSolicitacaoAction(
      {},
      formulario({ ...base, titulo: "123456" }),
    );
    expect(grande.erro).toBe(TEXTOS_SOLICITACOES.erros.titulo_grande);

    const tela = await abrirSolicitacaoAction(
      {},
      formulario({ ...base, telaOrigem: "//outro.site" }),
    );
    expect(tela.erro).toBe(TEXTOS_SOLICITACOES.erros.tela_invalida);

    const prioridade = await abrirSolicitacaoAction(
      {},
      formulario({ ...base, prioridade: "urgente" }),
    );
    expect(prioridade.erro).toBe(TEXTOS_SOLICITACOES.erros.prioridade_invalida);
  });

  it("sem o parâmetro, nada abre", async () => {
    obterLoja().parametros = obterLoja().parametros.filter(
      (p) => p.chave !== "solicitacoes_suporte",
    );
    const r = await abrirSolicitacaoAction(
      {},
      formulario({
        titulo: "T",
        descricao: "D",
        prioridade: "normal",
        telaOrigem: "",
      }),
    );
    expect(r.erro).toBe(TEXTOS_SOLICITACOES.erros.parametro_ausente);
  });

  it("o ciclo inteiro: coordenação comenta, diretoria muda o estado, quem abriu reabre", async () => {
    const minha = (await listarSolicitacoes()).itens[0]!;
    expect(minha.estado).toBe("aguardando");

    // quem abriu não muda o estado, só comenta
    const bloqueado = await mudarEstadoSolicitacaoAction(
      {},
      formulario({ id: minha.id, estado: "resolvida", texto: "" }),
    );
    expect(bloqueado.erro).toBe(TEXTOS_SOLICITACOES.erros.sem_permissao);
    const resposta = await comentarSolicitacaoAction(
      {},
      formulario({ id: minha.id, texto: "Foi no celular da loja." }),
    );
    expect(resposta.ok).toBe(true);

    // a coordenação comenta, mas não muda o estado
    await logarComo("coordenacao");
    expect(
      (
        await comentarSolicitacaoAction(
          {},
          formulario({ id: minha.id, texto: "Vi aqui também." }),
        )
      ).ok,
    ).toBe(true);
    expect(
      (
        await mudarEstadoSolicitacaoAction(
          {},
          formulario({ id: minha.id, estado: "resolvida", texto: "" }),
        )
      ).erro,
    ).toBe(TEXTOS_SOLICITACOES.erros.sem_permissao);

    // a diretoria resolve, com texto, e o histórico guarda a mudança
    await logarComo("diretoria");
    const resolvida = await mudarEstadoSolicitacaoAction(
      {},
      formulario({
        id: minha.id,
        estado: "resolvida",
        texto: "Ajustado hoje.",
      }),
    );
    expect(resolvida.ok).toBe(true);
    let detalhe = (await obterSolicitacao(minha.id))!;
    expect(detalhe.solicitacao.estado).toBe("resolvida");
    expect(detalhe.solicitacao.resolvidaEm).not.toBeNull();
    expect(detalhe.podeComentar).toBe(false);
    expect(detalhe.comentarios.at(-1)).toMatchObject({
      estadoPara: "resolvida",
      texto: "Ajustado hoje.",
    });
    expect(
      (
        await comentarSolicitacaoAction(
          {},
          formulario({ id: minha.id, texto: "Mais um." }),
        )
      ).erro,
    ).toBe(TEXTOS_SOLICITACOES.erros.resolvida);

    // o mesmo estado não grava de novo
    const antes = detalhe.comentarios.length;
    expect(await mudarEstadoSolicitacao(minha.id, "resolvida")).toEqual({
      alterado: false,
    });
    expect((await obterSolicitacao(minha.id))!.comentarios).toHaveLength(antes);
    const igual = await mudarEstadoSolicitacaoAction(
      {},
      formulario({ id: minha.id, estado: "resolvida", texto: "Mais um." }),
    );
    expect(igual).toEqual({ aviso: TEXTOS_SOLICITACOES.detalhe.estadoIgual });
    expect((await obterSolicitacao(minha.id))!.comentarios).toHaveLength(antes);

    // quem abriu é avisado e reabre
    await logarComo("comercial");
    const avisos = (await listarNotificacoes()).filter(
      (n) =>
        n.link?.endsWith(minha.id) && n.usuarioId === usuario("comercial").id,
    );
    expect(avisos.length).toBeGreaterThanOrEqual(2);
    detalhe = (await obterSolicitacao(minha.id))!;
    expect(detalhe.podeReabrir).toBe(true);
    expect(detalhe.podeMudarEstado).toBe(false);
    const reaberta = await mudarEstadoSolicitacaoAction(
      {},
      formulario({ id: minha.id, estado: "aberta", texto: "" }),
    );
    expect(reaberta.ok).toBe(true);
    detalhe = (await obterSolicitacao(minha.id))!;
    expect(detalhe.solicitacao.estado).toBe("aberta");
    expect(detalhe.solicitacao.resolvidaEm).toBeNull();
    expect(detalhe.podeComentar).toBe(true);
    // quem abriu reabre mas não encerra de novo
    expect(
      (
        await mudarEstadoSolicitacaoAction(
          {},
          formulario({ id: minha.id, estado: "resolvida", texto: "" }),
        )
      ).erro,
    ).toBe(TEXTOS_SOLICITACOES.erros.sem_permissao);
  });

  it("o comentário da coordenação não conta como resposta do suporte: o aviso seguinte vai para a diretoria", async () => {
    await expect(
      abrirSolicitacaoAction(
        {},
        formulario({
          titulo: "Outra dúvida",
          descricao: "Como filtro por data?",
          prioridade: "normal",
          telaOrigem: "",
        }),
      ),
    ).rejects.toThrow(/NEXT_REDIRECT/);
    const nova = (await listarSolicitacoes()).itens.find(
      (i) => i.titulo === "Outra dúvida",
    )!;

    await logarComo("coordenacao");
    await comentarSolicitacaoAction(
      {},
      formulario({ id: nova.id, texto: "Posso ajudar com isso." }),
    );
    expect(
      (await obterSolicitacao(nova.id))!.solicitacao.respondidaPorNome,
    ).toBe(null);

    await logarComo("comercial");
    await comentarSolicitacaoAction(
      {},
      formulario({ id: nova.id, texto: "Obrigado, ainda preciso do suporte." }),
    );
    await logarComo("diretoria");
    const daSolicitacao = (await listarNotificacoes()).filter((n) =>
      n.link?.endsWith(nova.id),
    );
    expect(
      daSolicitacao.filter(
        (n) =>
          n.papel === "diretoria" && n.titulo.startsWith("Há um comentário"),
      ),
    ).toHaveLength(1);
    expect(
      daSolicitacao.some((n) => n.usuarioId === usuario("coordenacao").id),
    ).toBe(false);

    // depois que a diretoria responde, o destino passa a ser ela
    await comentarSolicitacaoAction(
      {},
      formulario({ id: nova.id, texto: "Vamos ver isso hoje." }),
    );
    expect(
      (await obterSolicitacao(nova.id))!.solicitacao.respondidaPorNome,
    ).toBe(usuario("diretoria").nome);
    await logarComo("comercial");
    await comentarSolicitacaoAction(
      {},
      formulario({ id: nova.id, texto: "Combinado." }),
    );
    await logarComo("diretoria");
    expect(
      (await listarNotificacoes()).filter(
        (n) =>
          n.link?.endsWith(nova.id) && n.usuarioId === usuario("diretoria").id,
      ),
    ).toHaveLength(1);
  });

  it("pedido malformado vira a frase de entrada, sem chegar ao repositório", async () => {
    expect(
      (
        await comentarSolicitacaoAction(
          {},
          formulario({ id: "nao-e-uuid", texto: "x" }),
        )
      ).erro,
    ).toBe(TEXTOS_SOLICITACOES.erros.entrada);
    expect(
      (
        await mudarEstadoSolicitacaoAction(
          {},
          formulario({
            id: "00000000-0000-4000-8000-000000000001",
            estado: "apagada",
            texto: "",
          }),
        )
      ).erro,
    ).toBe(TEXTOS_SOLICITACOES.erros.entrada);
  });

  it("solicitação que não existe volta como não encontrada", async () => {
    const r = await comentarSolicitacaoAction(
      {},
      formulario({ id: "00000000-0000-4000-8000-000000000001", texto: "oi" }),
    );
    expect(r.erro).toBe(TEXTOS_SOLICITACOES.erros.nao_encontrada);
    await expect(
      abrirSolicitacao({
        titulo: "",
        descricao: "x",
        telaOrigem: null,
        prioridade: "normal",
      }),
    ).rejects.toBeInstanceOf(ErroSolicitacao);
  });
});

describe("leitura do que o banco devolve", () => {
  it("lista: confere campo a campo e cai no valor seguro", () => {
    const vazia = listaDoBanco(null);
    expect(vazia).toMatchObject({
      truncada: false,
      veTodas: false,
      podeMudarEstado: false,
      itens: [],
      contagem: { aberta: 0, aguardando: 0, resolvida: 0 },
    });
    const lista = listaDoBanco({
      ve_todas: true,
      pode_mudar_estado: true,
      truncada: true,
      contagem: { aberta: 2, aguardando: 1, resolvida: 3 },
      limites: {
        titulo_max: 120,
        descricao_max: 2000,
        comentario_max: 1000,
        tela_max: 200,
      },
      itens: [
        {
          id: "x",
          titulo: "Algo",
          estado: "inventado",
          prioridade: "urgente",
          tela_origem: 5,
          aberta_por_nome: "Pessoa",
          respondida_por_nome: null,
          comentarios: "muitos",
          minha: true,
        },
      ],
    });
    expect(lista.veTodas).toBe(true);
    expect(lista.truncada).toBe(true);
    expect(lista.contagem.resolvida).toBe(3);
    expect(lista.limites.tituloMax).toBe(120);
    expect(lista.itens[0]).toMatchObject({
      estado: "aberta",
      prioridade: "normal",
      telaOrigem: null,
      comentarios: 0,
      minha: true,
    });
  });

  it("detalhe: histórico com a mudança de estado e as permissões da função", () => {
    const d = detalheDoBanco({
      solicitacao: {
        id: "x",
        titulo: "T",
        descricao: "D",
        estado: "resolvida",
        prioridade: "baixa",
      },
      comentarios: [
        {
          id: "1",
          autor_nome: "Ana",
          texto: "Oi",
          estado_para: null,
          meu: true,
        },
        {
          id: "2",
          autor_nome: "Bia",
          texto: null,
          estado_para: "resolvida",
          meu: false,
        },
      ],
      pode_comentar: false,
      pode_mudar_estado: false,
      pode_reabrir: true,
      limites: { comentario_max: 1000 },
    });
    expect(d.solicitacao.descricao).toBe("D");
    expect(d.comentarios[1]).toMatchObject({
      texto: null,
      estadoPara: "resolvida",
    });
    expect(d.podeReabrir).toBe(true);
    expect(d.podeComentar).toBe(false);
    expect(d.limites.comentarioMax).toBe(1000);
  });
});
