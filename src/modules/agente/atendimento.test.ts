// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`NEXT_REDIRECT ${destino}`);
  },
}));

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { ErroRepositorio } from "@/lib/dados/erros";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import {
  lerCentral,
  notificacoesDemoParaTestes,
  reiniciarNotificacoesDemoParaTestes,
} from "@/modules/mensageria/notificacoes/central";
import {
  acaoAssumirTransferencia,
  acaoPausarConversa,
  acaoRetomarAgenteComercial,
} from "./acoes";
import {
  obterAtendimentoDaConversa,
  obterAtendimentoGeral,
  obterMinutosIntencaoResposta,
  receberMensagemDoAparelhoDemonstracao,
  registrarIntencaoResposta,
  transferirConversa,
} from "./atendimento";
import { ATENDIMENTO_PADRAO } from "./atendimento-regras";
import {
  acaoEnviarMensagemConversa,
  acaoRegistrarIntencaoResposta,
  acaoTransferirConversa,
} from "./conversa-detalhe/acoes";
import { obterLojaExtra, reiniciarLojaExtra } from "./loja-extra";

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

function usuario(nome: string) {
  const achado = USUARIOS.find((u) => u.nome === nome);
  if (!achado) throw new Error(nome);
  return achado;
}

async function logarComo(nome: string) {
  const u = usuario(nome);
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

const COMERCIAL = usuario("Perfil Teste Comercial").id;
const COORDENACAO = usuario("Perfil Teste Coordenacao").id;
const ENFERMEIRA = usuario("Perfil Teste Enfermeira").id;

const idConversaAurora = "00000000-0000-4000-8009-000000000001"; // lead, com a Isadora
const idConversaHorizonte = "00000000-0000-4000-8009-000000000007"; // com a equipe
const idConversaBruma = "00000000-0000-4000-8009-000000000003"; // transferência aberta
const idTransferenciaBruma = "00000000-0000-4000-8010-000000000001";

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaExtra();
  reiniciarNotificacoesDemoParaTestes();
  await logarComo("Perfil Teste Comercial");
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

function formulario(campos: Record<string, string>) {
  const f = new FormData();
  for (const [chave, valor] of Object.entries(campos)) f.set(chave, valor);
  return f;
}

function definirParametro(chave: string, valor: unknown) {
  const p = obterLoja().parametros.find((x) => x.chave === chave);
  if (!p) throw new Error(chave);
  p.valor = valor as never;
}

async function assumirAurora() {
  const r = await acaoPausarConversa(
    {},
    formulario({ conversaId: idConversaAurora, origem: "assumir" }),
  );
  expect(r.erro).toBeUndefined();
}

describe("quem pode atender e a configuração (D-29)", () => {
  it("lista só quem lê conversas: comercial, coordenação e diretoria", async () => {
    const { pessoas, config } = await obterAtendimentoGeral();
    expect(pessoas.map((p) => p.nome).sort()).toEqual([
      "Perfil Teste Comercial",
      "Perfil Teste Coordenacao",
      "Perfil Teste Diretoria",
    ]);
    expect(config.respostaNoApp).toBe(true);
    expect(config.notaMax).toBe(500);
  });

  it("papel sem acesso às conversas não recebe nada", async () => {
    await logarComo("Perfil Teste Enfermeira");
    expect(await obterAtendimentoGeral()).toEqual(ATENDIMENTO_PADRAO);
    expect(
      (await obterAtendimentoDaConversa(idConversaHorizonte)).mencoes,
    ).toEqual([]);
  });
});

describe("assumir registra quem está atendendo", () => {
  it("assumir a conversa põe quem assumiu na etiqueta", async () => {
    expect(
      (await obterAtendimentoGeral()).porConversa[idConversaAurora],
    ).toBeUndefined();
    await assumirAurora();
    expect((await obterAtendimentoGeral()).porConversa[idConversaAurora]).toBe(
      COMERCIAL,
    );
  });

  it("assumir a transferência também", async () => {
    await logarComo("Perfil Teste Coordenacao");
    const r = await acaoAssumirTransferencia(
      {},
      formulario({
        transferenciaId: idTransferenciaBruma,
        conversaId: idConversaBruma,
      }),
    );
    expect(r.erro).toBeUndefined();
    expect((await obterAtendimentoGeral()).porConversa[idConversaBruma]).toBe(
      COORDENACAO,
    );
  });

  it("devolver à Isadora limpa a etiqueta", async () => {
    await assumirAurora();
    await acaoRetomarAgenteComercial(
      {},
      formulario({ conversaId: idConversaAurora }),
    );
    expect(
      (await obterAtendimentoGeral()).porConversa[idConversaAurora],
    ).toBeUndefined();
  });
});

describe("transferência por menção", () => {
  it("o colega vira a etiqueta, é avisado e a troca fica no histórico", async () => {
    await assumirAurora();
    const antes = obterLoja().conversas.find((c) => c.id === idConversaAurora);
    const encerradoEm = antes?.agenteEncerradoEm;
    const eventosAntes = obterLoja().eventos.length;

    const r = await acaoTransferirConversa(
      {},
      formulario({
        conversaId: idConversaAurora,
        paraPerfilId: COORDENACAO,
        nota: "  Recado fictício de teste  ",
      }),
    );
    expect(r.erro).toBeUndefined();
    expect(r.sucesso).toContain("avisada");

    const geral = await obterAtendimentoGeral();
    expect(geral.porConversa[idConversaAurora]).toBe(COORDENACAO);
    const { mencoes } = await obterAtendimentoDaConversa(idConversaAurora);
    expect(mencoes).toHaveLength(1);
    expect(mencoes[0]).toMatchObject({
      porPerfilId: COMERCIAL,
      dePerfilId: COMERCIAL,
      paraPerfilId: COORDENACAO,
      nota: "Recado fictício de teste",
    });

    // a menção não muda o modo nem devolve à Isadora (PRD 11.7)
    const depois = obterLoja().conversas.find((c) => c.id === idConversaAurora);
    expect(depois?.agenteEncerradoEm).toBe(encerradoEm);
    expect(depois?.agenteEncerradoMotivo).toBe("assumida_pela_equipe");
    expect(obterLoja().eventos.length).toBe(eventosAntes + 1);

    // quem marcou não recebe o aviso; a pessoa marcada recebe
    expect((await lerCentral()).avisos).toHaveLength(0);
    await logarComo("Perfil Teste Coordenacao");
    const avisos = (await lerCentral()).avisos;
    expect(avisos).toHaveLength(1);
    expect(avisos[0]?.link).toBe(`/conversas/${idConversaAurora}`);
    const gravado = notificacoesDemoParaTestes();
    expect(gravado[0]?.usuarioId).toBe(COORDENACAO);
    // sem o recado e sem nome de família no aviso
    const textoAviso = `${gravado[0]?.titulo} ${gravado[0]?.corpo}`;
    expect(textoAviso).not.toContain("Recado fictício");
    expect(textoAviso).not.toContain("Aurora");
  });

  it("os dois continuam lendo a mesma conversa", async () => {
    await assumirAurora();
    await transferirConversa(idConversaAurora, COORDENACAO, null);
    const meu = await obterAtendimentoDaConversa(idConversaAurora);
    await logarComo("Perfil Teste Coordenacao");
    const dela = await obterAtendimentoDaConversa(idConversaAurora);
    expect(dela).toEqual(meu);
  });

  it("recusa marcar a si mesmo e quem não lê conversas", async () => {
    await assumirAurora();
    for (const para of [COMERCIAL, ENFERMEIRA, "perfil-que-nao-existe"]) {
      await expect(
        transferirConversa(idConversaAurora, para, null),
      ).rejects.toMatchObject({ codigo: "recusado" });
    }
    expect(obterLojaExtra().mencoes).toHaveLength(0);
    expect((await obterAtendimentoGeral()).porConversa[idConversaAurora]).toBe(
      COMERCIAL,
    );
  });

  it("recusa perfil inativo", async () => {
    const coordenacao = obterLoja().usuarios.find((u) => u.id === COORDENACAO);
    if (coordenacao) coordenacao.ativo = false;
    await expect(
      transferirConversa(idConversaHorizonte, COORDENACAO, null),
    ).rejects.toMatchObject({ codigo: "recusado" });
  });

  it("recusa recado maior que o limite do parâmetro", async () => {
    definirParametro("conversa_mencao", {
      nota_max: 10,
      aviso_titulo: "Aviso fictício",
      evento_titulo: "Evento fictício",
    });
    await expect(
      transferirConversa(idConversaHorizonte, COORDENACAO, "x".repeat(11)),
    ).rejects.toMatchObject({ codigo: "recusado" });
    await expect(
      transferirConversa(idConversaHorizonte, COORDENACAO, "x".repeat(10)),
    ).resolves.toBeUndefined();
  });

  it("sem o texto do aviso no parâmetro, recusa e diz o que falta", async () => {
    definirParametro("conversa_mencao", { nota_max: 10, canais: ["app"] });
    const r = await acaoTransferirConversa(
      {},
      formulario({
        conversaId: idConversaHorizonte,
        paraPerfilId: COORDENACAO,
      }),
    );
    expect(r.erro).toContain("Falta o texto do aviso");
    expect(obterLojaExtra().mencoes).toHaveLength(0);
  });

  it("o aviso usa os canais do parâmetro, sem canal desconhecido", async () => {
    definirParametro("conversa_mencao", {
      aviso_titulo: "Aviso fictício",
      evento_titulo: "Evento fictício",
      canais: ["app", "canal_que_nao_existe"],
    });
    await transferirConversa(idConversaHorizonte, COORDENACAO, null);
    await logarComo("Perfil Teste Coordenacao");
    expect(notificacoesDemoParaTestes()[0]?.canais).toEqual(["app"]);
  });

  it("marcar quem já atende não cria outra passagem", async () => {
    await transferirConversa(idConversaHorizonte, COORDENACAO, null);
    await logarComo("Perfil Teste Diretoria");
    await transferirConversa(idConversaHorizonte, COORDENACAO, null);
    expect(obterLojaExtra().mencoes).toHaveLength(1);
  });

  it("quem não lê conversas não transfere", async () => {
    await logarComo("Perfil Teste Enfermeira");
    await expect(
      transferirConversa(idConversaHorizonte, COORDENACAO, null),
    ).rejects.toBeInstanceOf(ErroRepositorio);
    const r = await acaoTransferirConversa(
      {},
      formulario({
        conversaId: idConversaHorizonte,
        paraPerfilId: COORDENACAO,
      }),
    );
    expect(r.erro).toContain("Seu acesso não permite");
  });

  it("sem escolher o colega, a tela diz o que falta", async () => {
    const r = await acaoTransferirConversa(
      {},
      formulario({ conversaId: idConversaHorizonte }),
    );
    expect(r.erro).toBe("Escolha para quem passar a conversa.");
  });
});

describe("cada resposta identifica quem respondeu, só para a equipe", () => {
  it("resposta pelo sistema fica gravada com o autor e o texto sem assinatura", async () => {
    const antes = obterLoja().mensagens.length;
    const r = await acaoEnviarMensagemConversa(
      {},
      formulario({
        conversaId: idConversaHorizonte,
        texto: "Mensagem fictícia de teste",
        // campos forjados no formulário não contam: o destino vem do servidor
        telefoneE164: "+5511999999999",
        familiaId: "familia-forjada",
      }),
    );
    expect(r.erro).toBeUndefined();
    expect(r.link).toBeUndefined();

    const novas = obterLoja().mensagens.slice(antes);
    expect(novas).toHaveLength(1);
    expect(novas[0]).toMatchObject({
      conversaId: idConversaHorizonte,
      enviadoPor: "humano",
      // o que a família recebe não muda: nenhum nome entra no texto
      conteudo: "Mensagem fictícia de teste",
    });
    const { autores } = await obterAtendimentoDaConversa(idConversaHorizonte);
    expect(autores[novas[0]?.id ?? ""]).toBe(COMERCIAL);
  });

  it("pelo número da Kraamzorg só responde quem já assumiu: com a Isadora conduzindo, nada sai", async () => {
    const antes = obterLoja().mensagens.length;
    const pedido = formulario({
      conversaId: idConversaAurora,
      texto: "Mensagem fictícia de teste",
    });
    const recusada = await acaoEnviarMensagemConversa({}, pedido);
    expect(recusada.erro).toContain("Assuma a conversa");
    expect(obterLoja().mensagens.length).toBe(antes);

    await assumirAurora();
    const enviada = await acaoEnviarMensagemConversa({}, pedido);
    expect(enviada.erro).toBeUndefined();
    expect(obterLoja().mensagens.length).toBe(antes + 1);
  });

  it("no canal manual o app só monta o link e não grava autor", async () => {
    definirParametro("conversa_resposta_canal", "manual");
    const antes = obterLoja().mensagens.length;
    const r = await acaoEnviarMensagemConversa(
      {},
      formulario({ conversaId: idConversaHorizonte, texto: "Texto fictício" }),
    );
    expect(r.link).toContain("wa.me");
    expect(obterLoja().mensagens.length).toBe(antes);
  });

  it("com a resposta pelo sistema desligada, o servidor não envia", async () => {
    definirParametro("comercial_resposta_no_app", false);
    const antes = obterLoja().mensagens.length;
    const r = await acaoEnviarMensagemConversa(
      {},
      formulario({ conversaId: idConversaHorizonte, texto: "Texto fictício" }),
    );
    expect(r.erro).toContain("está desligada");
    expect(obterLoja().mensagens.length).toBe(antes);
  });

  it("conversa sem família não envia pelo app", async () => {
    const r = await acaoEnviarMensagemConversa(
      {},
      formulario({
        conversaId: "00000000-0000-4000-8009-000000000004",
        texto: "Texto fictício",
      }),
    );
    expect(r.erro).toContain("ainda não está ligada a uma família");
  });
});

describe("resposta manual com autor: a intenção de envio (D-29, 0086)", () => {
  beforeEach(() => {
    definirParametro("conversa_resposta_canal", "manual");
  });

  async function autorDe(mensagemId: string) {
    const { autores } = await obterAtendimentoDaConversa(idConversaHorizonte);
    return autores[mensagemId];
  }

  it("quem tocou em Abrir no WhatsApp leva o nome na mensagem que volta igual", async () => {
    await acaoRegistrarIntencaoResposta(
      idConversaHorizonte,
      "Oi, tudo bem?  Segue o formulário.",
    );
    const r = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Oi, tudo bem?\nSegue o formulário.",
    );
    expect(r.autorPerfilId).toBe(COMERCIAL);
    expect(await autorDe(r.mensagemId)).toBe(COMERCIAL);
  });

  it("o texto que a família recebe não muda: nenhum nome entra nele (C-44)", async () => {
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    const r = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Texto fictício",
    );
    const msg = obterLoja().mensagens.find((m) => m.id === r.mensagemId);
    expect(msg?.conteudo).toBe("Texto fictício");
  });

  it("escrito direto no celular, com o texto mudado, ou sem tocar: Equipe", async () => {
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    const mudado = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Texto fictício, mudei",
    );
    expect(mudado.autorPerfilId).toBeNull();
    expect(await autorDe(mudado.mensagemId)).toBeUndefined();

    const semToque = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Nunca toquei por este",
    );
    expect(semToque.autorPerfilId).toBeNull();
  });

  it("cada intenção vale uma mensagem", async () => {
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    const primeira = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Texto fictício",
    );
    const segunda = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Texto fictício",
    );
    expect(primeira.autorPerfilId).toBe(COMERCIAL);
    expect(segunda.autorPerfilId).toBeNull();
  });

  it("tocar de novo só renova a validade", async () => {
    await registrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    await registrarIntencaoResposta(idConversaHorizonte, " Texto  fictício ");
    expect(obterLojaExtra().intencoes).toHaveLength(1);
  });

  it("depois da validade do parâmetro, a mensagem fica como Equipe", async () => {
    definirParametro("conversa_resposta_intencao", { validade_minutos: 10 });
    await registrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    const em11Minutos = Date.now() + 11 * 60_000;
    const r = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Texto fictício",
      em11Minutos,
    );
    expect(r.autorPerfilId).toBeNull();
    const em9Minutos = Date.now() + 9 * 60_000;
    expect(
      receberMensagemDoAparelhoDemonstracao(
        idConversaHorizonte,
        "Texto fictício",
        em9Minutos,
      ).autorPerfilId,
    ).toBe(COMERCIAL);
  });

  it("a tela lê a validade do parâmetro, sem teto no código; sem valor inteiro e positivo, nulo", async () => {
    expect(await obterMinutosIntencaoResposta()).toBe(30);
    definirParametro("conversa_resposta_intencao", { validade_minutos: 2880 });
    expect(await obterMinutosIntencaoResposta()).toBe(2880);
    for (const valor of [0, -5, 1.5, "30", null]) {
      definirParametro("conversa_resposta_intencao", {
        validade_minutos: valor,
      });
      expect(await obterMinutosIntencaoResposta()).toBeNull();
    }
    definirParametro("conversa_resposta_intencao", {});
    expect(await obterMinutosIntencaoResposta()).toBeNull();
  });

  it("sem a validade no parâmetro nada é gravado (a ação não quebra a tela)", async () => {
    definirParametro("conversa_resposta_intencao", {});
    await expect(
      registrarIntencaoResposta(idConversaHorizonte, "Texto fictício"),
    ).rejects.toMatchObject({ codigo: "recusado" });
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    expect(obterLojaExtra().intencoes).toHaveLength(0);
  });

  it("outra conversa com o mesmo texto não casa", async () => {
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    const r = receberMensagemDoAparelhoDemonstracao(
      idConversaBruma,
      "Texto fictício",
    );
    expect(r.autorPerfilId).toBeNull();
  });

  it("duas pessoas com o mesmo texto vivo na mesma conversa: ambíguo, vale Equipe", async () => {
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    await logarComo("Perfil Teste Coordenacao");
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    const r = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Texto fictício",
    );
    expect(r.autorPerfilId).toBeNull();
    expect(obterLojaExtra().intencoes.every((i) => !i.usada)).toBe(true);
  });

  it("quem deixou de atender não conta como autor", async () => {
    await acaoRegistrarIntencaoResposta(idConversaHorizonte, "Texto fictício");
    const u = obterLoja().usuarios.find((x) => x.id === COMERCIAL);
    if (!u) throw new Error("comercial");
    u.ativo = false;
    const r = receberMensagemDoAparelhoDemonstracao(
      idConversaHorizonte,
      "Texto fictício",
    );
    expect(r.autorPerfilId).toBeNull();
  });

  it("enfermeira não grava intenção", async () => {
    await logarComo("Perfil Teste Enfermeira");
    await expect(
      registrarIntencaoResposta(idConversaHorizonte, "Texto fictício"),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });
  });

  it("texto vazio e conversa que não existe não gravam", async () => {
    await expect(
      registrarIntencaoResposta(idConversaHorizonte, "   "),
    ).rejects.toMatchObject({ codigo: "recusado" });
    await expect(
      registrarIntencaoResposta("conversa-que-nao-existe", "Texto fictício"),
    ).rejects.toMatchObject({ codigo: "nao_encontrado" });
    expect(obterLojaExtra().intencoes).toHaveLength(0);
  });

  it("o link montado pelo app no canal manual também guarda a intenção", async () => {
    const r = await acaoEnviarMensagemConversa(
      {},
      formulario({ conversaId: idConversaHorizonte, texto: "Texto fictício" }),
    );
    expect(r.link).toContain("wa.me");
    expect(
      receberMensagemDoAparelhoDemonstracao(
        idConversaHorizonte,
        "Texto fictício",
      ).autorPerfilId,
    ).toBe(COMERCIAL);
  });
});
