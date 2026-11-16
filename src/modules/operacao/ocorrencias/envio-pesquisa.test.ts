// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3000" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`REDIRECT:${destino}`);
  },
}));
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
  obterLojaOcorrencias,
  reiniciarLojaOcorrencias,
} from "@/lib/dados/demonstracao/ocorrencia";
import { montarRespostasDaPesquisa } from "@/lib/dados/respostas-pesquisa";
import type { Mensageiro, PedidoEnvio } from "@/lib/messaging";
import { acaoRespostasPosVenda } from "./acoes";
import {
  enviarPesquisaAutomatica,
  obterPortaEnvioPesquisa,
  reiniciarEnviosDemoParaTestes,
  type PortaEnvioPesquisa,
  type PreparoEnvio,
} from "./envio-pesquisa";

/**
 * R6, ações 47 e 48 (PRD 7.4 e 6.6 [v4.8]): envio automático da pesquisa pelo
 * adaptador, com o freio reconsultado no instante de sair e a tarefa humana
 * como reserva; e o cartão com todas as respostas. Sobre a demonstração, que
 * repete as regras da 0078 (a prova do banco é o supabase/tests/078).
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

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

/** Mensageiro de teste: chama o verificador como os de verdade e guarda o que sairia. */
function mensageiroDeTeste(enviados: PedidoEnvio[], falha = false): Mensageiro {
  return {
    canal: "cloud_api",
    async enviar(pedido, verificar) {
      const v = await verificar({
        familiaId: pedido.familiaId,
        categoria: pedido.categoria,
        canal: "cloud_api",
      });
      if (!v.pode) return { ok: false, motivo: v.motivo, codigo: v.codigo };
      if (falha) return { ok: false, motivo: "fora do ar", codigo: "rede" };
      enviados.push(pedido);
      return {
        ok: true,
        canal: "cloud_api",
        modo: "enviado",
        texto: pedido.texto,
      };
    },
  };
}

/** O pós-venda da demonstração que ainda espera o envio (protocolo concluído). */
function aguardandoEnvio() {
  return obterLojaOcorrencias().posVendas.find(
    (p) => p.estagio === "protocolo_ultimo_dia_concluido" && !p.enviadaEm,
  )!;
}

/** O convite da pesquisa na loja de demonstração (texto fictício), no status pedido. */
function aprovarConvite(status: "aprovado" | "rascunho" = "aprovado") {
  const modelos = obterLoja().mensagensModelo;
  const atual = modelos.find((m) => m.chave === "pesquisa_convite");
  if (atual) {
    atual.status = status;
    return;
  }
  modelos.push({
    chave: "pesquisa_convite",
    canal: "whatsapp",
    destinatario: "familia",
    texto: "Oi, {nome}! Conta para a gente como foi: {link}",
    variaveis: ["nome", "link"],
    status,
    aprovadoEm: status === "aprovado" ? new Date().toISOString() : null,
  });
}

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaOcorrencias();
  reiniciarEnviosDemoParaTestes();
  const p = aguardandoEnvio();
  obterLoja().familias.find((f) => f.id === p.familiaId)!.estadoSensivel =
    "normal";
  obterLoja().familias.find((f) => f.id === p.familiaId)!.naoContatar = false;
  await entrar("Perfil Teste Coordenacao");
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("envio automático da pesquisa", () => {
  it("com o texto aprovado, envia pelo adaptador com o link de uso único e anda o pipeline 4", async () => {
    aprovarConvite();
    const p = aguardandoEnvio();
    const enviados: PedidoEnvio[] = [];
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo/", {
      mensageiro: () => mensageiroDeTeste(enviados),
    });
    expect(r).toEqual({ enviado: true });
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.categoria).toBe("marketing");
    expect(enviados[0]!.destinatario).toBe("familia");
    expect(enviados[0]!.texto).toContain(
      `https://app.exemplo/pesquisa/${p.token}`,
    );
    expect(enviados[0]!.texto).not.toContain("@@LINK@@");
    expect(p.estagio).toBe("pesquisa_enviada");
    expect(p.enviadaEm).not.toBeNull();
  });

  it("texto em rascunho não sai sozinho: fica para a tarefa humana", async () => {
    aprovarConvite("rascunho");
    const p = aguardandoEnvio();
    const enviados: PedidoEnvio[] = [];
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo", {
      mensageiro: () => mensageiroDeTeste(enviados),
    });
    expect(r).toEqual({ enviado: false, motivo: "texto_nao_aprovado" });
    expect(enviados).toHaveLength(0);
    expect(p.estagio).toBe("protocolo_ultimo_dia_concluido");
  });

  it("família fora de normal não recebe: o freio barra antes de preparar", async () => {
    aprovarConvite();
    const p = aguardandoEnvio();
    obterLoja().familias.find((f) => f.id === p.familiaId)!.estadoSensivel =
      "atencao";
    const enviados: PedidoEnvio[] = [];
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo", {
      mensageiro: () => mensageiroDeTeste(enviados),
    });
    expect(r).toEqual({ enviado: false, motivo: "freio_atencao" });
    expect(enviados).toHaveLength(0);
    expect(p.token).toBeNull();
  });

  it("família que pediu para não ser contatada não recebe", async () => {
    aprovarConvite();
    const p = aguardandoEnvio();
    obterLoja().familias.find((f) => f.id === p.familiaId)!.naoContatar = true;
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo", {
      mensageiro: () => mensageiroDeTeste([]),
    });
    expect(r).toEqual({ enviado: false, motivo: "nao_contatar" });
  });

  it("o freio é reconsultado no instante de sair: se subiu depois do preparo, nada sai e o link deixa de valer", async () => {
    aprovarConvite();
    const p = aguardandoEnvio();
    const enviados: PedidoEnvio[] = [];
    const base = mensageiroDeTeste(enviados);
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo", {
      mensageiro: () => ({
        canal: "cloud_api",
        async enviar(pedido, verificar) {
          // O freio sobe entre o preparo e o envio.
          obterLoja().familias.find(
            (f) => f.id === p.familiaId,
          )!.estadoSensivel = "bloqueio_total";
          return base.enviar(pedido, verificar);
        },
      }),
    });
    expect(r).toEqual({ enviado: false, motivo: "freio_bloqueio_total" });
    expect(enviados).toHaveLength(0);
    expect(p.estagio).toBe("protocolo_ultimo_dia_concluido");
    expect(p.token).toBeNull();
  });

  it("falha do canal não marca como enviada, e a segunda tentativa automática não acontece", async () => {
    aprovarConvite();
    const p = aguardandoEnvio();
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo", {
      mensageiro: () => mensageiroDeTeste([], true),
    });
    expect(r).toEqual({ enviado: false, motivo: "rede" });
    expect(p.estagio).toBe("protocolo_ultimo_dia_concluido");

    const enviados: PedidoEnvio[] = [];
    const de_novo = await enviarPesquisaAutomatica(
      p.id,
      "https://app.exemplo",
      {
        mensageiro: () => mensageiroDeTeste(enviados),
      },
    );
    expect(de_novo).toEqual({ enviado: false, motivo: "ja_tentado" });
    expect(enviados).toHaveLength(0);
  });

  it("sem preparo liberado, o adaptador nem é montado e nada é registrado", async () => {
    const registrar = vi.fn();
    const montar = vi.fn();
    const porta: PortaEnvioPesquisa = {
      preparar: async (): Promise<PreparoEnvio> => ({
        enviar: false,
        motivo: "parametro_desligado",
      }),
      liberado: async () => ({ pode: true, motivo: "" }),
      registrar,
    };
    const r = await enviarPesquisaAutomatica("x", "https://app.exemplo", {
      porta,
      mensageiro: montar,
    });
    expect(r).toEqual({ enviado: false, motivo: "parametro_desligado" });
    expect(montar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });

  it("adaptador que lança erro vira falha registrada, nunca envio", async () => {
    const registrar = vi.fn();
    const porta: PortaEnvioPesquisa = {
      preparar: async () => ({
        enviar: true,
        execucaoId: "e1",
        familiaId: "f1",
        telefone: "+5511900000000",
        canal: "uazapi",
        mensagemChave: "pesquisa_convite",
        nome: "Marina",
        texto: "Oi @@LINK@@",
        token: "tok",
        ultimaEntradaEm: null,
        janelaHoras: 24,
        modelo: null,
      }),
      liberado: async () => ({ pode: true, motivo: "" }),
      registrar,
    };
    const r = await enviarPesquisaAutomatica("x", "https://app.exemplo", {
      porta,
      mensageiro: () => ({
        canal: "uazapi",
        enviar: async () => {
          throw new Error("canal mal configurado");
        },
      }),
    });
    expect(r).toEqual({ enviado: false, motivo: "falha_no_envio" });
    expect(registrar).toHaveBeenCalledWith("e1", false, "falha_no_envio");
  });

  it("captura de homologação não é envio: registra como não enviado e a tarefa humana segue aberta", async () => {
    aprovarConvite();
    const p = aguardandoEnvio();
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo", {
      // O que o cloud_api devolve sem credencial em homologação: ok, mas só capturado.
      mensageiro: () => ({
        canal: "cloud_api",
        enviar: async (pedido) => ({
          ok: true,
          canal: "cloud_api",
          modo: "enviado",
          texto: pedido.texto,
          capturado: true,
        }),
      }),
    });
    expect(r).toEqual({ enviado: false, motivo: "capturado" });
    expect(p.estagio).toBe("protocolo_ultimo_dia_concluido");
    expect(p.enviadaEm).toBeFalsy();
    // O link que ninguém recebeu deixa de valer.
    expect(p.token).toBeNull();
  });

  it("mensagem que saiu com o registro recusado pelo banco não volta como resultado limpo", async () => {
    aprovarConvite();
    const p = aguardandoEnvio();
    const demo = obterPortaEnvioPesquisa();
    const r = await enviarPesquisaAutomatica(p.id, "https://app.exemplo", {
      porta: { ...demo, registrar: async () => false },
      mensageiro: () => mensageiroDeTeste([]),
    });
    expect(r).toEqual({ enviado: true, motivo: "registro_recusado" });
  });
});

describe("todas as respostas da pesquisa", () => {
  const PERGUNTAS = [
    {
      id: "nps",
      tipo: "escala_0_10" as const,
      obrigatoria: true,
      texto: "De 0 a 10?",
    },
    {
      id: "aspecto",
      tipo: "opcao" as const,
      obrigatoria: false,
      texto: "Pontualidade",
      opcoes: [{ valor: "muito_satisfeita", rotulo: "Muito satisfeita" }],
    },
    {
      id: "depoimento_autorizado",
      tipo: "sim_nao" as const,
      obrigatoria: false,
      texto: "Autoriza o depoimento?",
    },
    {
      id: "destaque",
      tipo: "texto" as const,
      obrigatoria: false,
      texto: "O que foi bom?",
    },
  ];

  it("mostra pergunta por pergunta, na ordem do formulário, com o rótulo da opção e Sim ou Não", () => {
    const itens = montarRespostasDaPesquisa(
      {
        destaque: "  A calma dela.  ",
        aspecto: "muito_satisfeita",
        nps: 9,
        depoimento_autorizado: false,
      },
      PERGUNTAS,
    );
    expect(itens).toEqual([
      { id: "nps", pergunta: "De 0 a 10?", resposta: "9 de 10" },
      { id: "aspecto", pergunta: "Pontualidade", resposta: "Muito satisfeita" },
      {
        id: "depoimento_autorizado",
        pergunta: "Autoriza o depoimento?",
        resposta: "Não",
      },
      { id: "destaque", pergunta: "O que foi bom?", resposta: "A calma dela." },
    ]);
  });

  it("resposta a pergunta que saiu do formulário continua aparecendo; chave interna e vazio ficam de fora", () => {
    const itens = montarRespostasDaPesquisa(
      { antiga: "Gostei muito.", enfermeiras: "a,b", destaque: "   " },
      PERGUNTAS,
    );
    expect(itens).toEqual([
      { id: "antiga", pergunta: null, resposta: "Gostei muito." },
    ]);
  });

  it("a coordenação abre as respostas de um pós-venda respondido, inclusive a de pergunta antiga", async () => {
    const respondido = obterLojaOcorrencias().posVendas.find(
      (p) => p.respostas && "comentario_livre" in p.respostas,
    )!;
    const r = await acaoRespostasPosVenda(respondido.id);
    expect(r.erro).toBeUndefined();
    const respostas = r.respostas!.itens;
    expect(respostas.find((i) => i.id === "destaque")?.resposta).toBe(
      "A presença todos os dias.",
    );
    expect(respostas.find((i) => i.id === "comentario_livre")).toEqual({
      id: "comentario_livre",
      pergunta: null,
      resposta: "A orientação sobre o banho ajudou muito.",
    });
  });

  it("quem não é da coordenação nem da diretoria não abre as respostas", async () => {
    await entrar("Perfil Teste Comercial");
    const respondido = obterLojaOcorrencias().posVendas.find(
      (p) => p.respostas,
    )!;
    const r = await acaoRespostasPosVenda(respondido.id);
    expect(r.respostas).toBeUndefined();
    expect(r.erro).toBeTruthy();
  });
});
