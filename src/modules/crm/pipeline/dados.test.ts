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

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { FAMILIAS, USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import {
  criarLeadManual,
  detalhePerdaDemo,
  listarEquipeTela,
  listarPipelineTela,
  marcarEquipe,
  marcarPerdido,
  reiniciarDetalhesPerdaDemoParaTestes,
  transicionarEstagio,
  voltarParaLeads,
} from "./dados";
import { avisoOcultosDaEquipe, semFamiliasDaEquipe } from "./equipe";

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
  reiniciarDetalhesPerdaDemoParaTestes();
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definirSessao: (s: SessaoUsuario | null) => void;
  };
  modulo.__definirSessao(null);
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("listarPipelineTela: sobre o repositório da fundação, com o que a tela acrescenta", () => {
  it("calcula a idade gestacional e o tempo no estágio de cada cartão", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const cartoes = await listarPipelineTela({ pipeline: 1 });
    // [v4.8] D-27: o cartão chega com o nome completo da paciente
    const aurora = cartoes.find((c) => c.nomeFamilia === "Marina Teste Aurora");
    expect(aurora?.idadeGestacional).toMatch(/^\d+s\dd$/);
    expect(aurora?.tempoNoEstagio).toMatch(/^(Hoje|Há \d+ dias?)$/);
  });

  it("filtra por semanas de gestação (calculadas, nunca gravadas)", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const todos = await listarPipelineTela({ pipeline: 1 });
    const comDpp = todos.filter((c) => c.idadeGestacional);
    expect(comDpp.length).toBeGreaterThan(0);

    const filtrados = await listarPipelineTela({
      pipeline: 1,
      semanasMin: 0,
      semanasMax: 0,
    });
    // Nenhuma família do seed está com 0 semanas exatas: o filtro restringe de verdade.
    expect(filtrados.length).toBeLessThan(comDpp.length);
  });

  it('"só as minhas" filtra pelo responsável da sessão', async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const minhas = await listarPipelineTela({ pipeline: 1, minhas: true });
    const todos = await listarPipelineTela({ pipeline: 1 });
    expect(minhas.length).toBe(todos.length); // o único responsável do seed é o comercial de teste

    await logarComo("Perfil Teste Diretoria");
    const daDiretoria = await listarPipelineTela({ pipeline: 1, minhas: true });
    expect(daDiretoria).toEqual([]); // a diretoria não é responsável de nenhuma
  });
});

describe("transicionarEstagio", () => {
  it("muda o estágio pela mesma porta do repositório (api.transicionar)", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const [aurora] = await listarPipelineTela({ pipeline: 1, busca: "Aurora" });
    expect(aurora?.estagioP1).toBe("novo");
    await transicionarEstagio({
      oportunidadeId: aurora!.oportunidadeId,
      pipeline: 1,
      para: "em_conversa_ia",
    });
    const [depois] = await listarPipelineTela({ pipeline: 1, busca: "Aurora" });
    expect(depois?.estagioP1).toBe("em_conversa_ia");
  });
});

describe("marcarPerdido: grava motivo e detalhe, e só depois transiciona (P15 item 2)", () => {
  it("grava o motivo, move para perdido e some do pipeline", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const [cedro] = await listarPipelineTela({ pipeline: 1, busca: "Cedro" });
    expect(cedro?.estagioP1).toBe("qualificado");

    await marcarPerdido({
      oportunidadeId: cedro!.oportunidadeId,
      pipeline: 1,
      motivo: "preco",
      detalhe: "Achou o pacote Imersão caro.",
    });

    const l = obterLoja();
    const oportunidade = l.oportunidades.find(
      (o) => o.id === cedro!.oportunidadeId,
    );
    expect(oportunidade?.estagioP1).toBe("perdido");
    expect(oportunidade?.motivoPerda).toBe("preco");
    expect(detalhePerdaDemo(cedro!.oportunidadeId)).toBe(
      "Achou o pacote Imersão caro.",
    );
  });

  it("sem detalhe, não deixa detalhe de uma tentativa anterior grudado", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const [cedro] = await listarPipelineTela({ pipeline: 1, busca: "Cedro" });
    await marcarPerdido({
      oportunidadeId: cedro!.oportunidadeId,
      pipeline: 1,
      motivo: "sem_resposta",
    });
    expect(detalhePerdaDemo(cedro!.oportunidadeId)).toBeUndefined();
  });

  it("transição proibida (a partir de perdido, para um estágio sem regra) é recusada como no banco", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const [flor] = await listarPipelineTela({ pipeline: 1, busca: "Flor" });
    expect(flor?.estagioP1).toBe("perdido");
    await expect(
      transicionarEstagio({
        oportunidadeId: flor!.oportunidadeId,
        pipeline: 1,
        para: "sessao_venda_realizada",
      }),
    ).rejects.toMatchObject({ codigo: "recusado" });
  });
});

describe("criarLeadManual: família, pessoa e oportunidade, com origem (P15 item 4)", () => {
  it("cadastra em Novo, no pipeline 1, com o responsável sendo quem cadastrou", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const resultado = await criarLeadManual({
      nomeFamilia: "Família Teste Nova Captação",
      nomeContato: "Sandra Nova",
      papelContato: "mae",
      telefoneE164: "(11) 98888-7777",
      origem: "site",
    });
    expect(resultado.familiaId).toBeTruthy();
    expect(resultado.oportunidadeId).toBeTruthy();

    const cartoes = await listarPipelineTela({
      pipeline: 1,
      busca: "Nova Captação",
    });
    expect(cartoes).toHaveLength(1);
    expect(cartoes[0]?.estagioP1).toBe("novo");
    expect(cartoes[0]?.responsavelId).toBe(
      sessaoDe("Perfil Teste Comercial").usuarioId,
    );

    const l = obterLoja();
    const pessoa = l.pessoas.find((p) => p.familiaId === resultado.familiaId);
    expect(pessoa?.telefoneE164).toBe("+5511988887777");
  });

  it("recusa telefone que não parece um número", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    await expect(
      criarLeadManual({
        nomeFamilia: "Família Teste Telefone Ruim",
        nomeContato: "Alguém",
        papelContato: "mae",
        telefoneE164: "123",
        origem: "outro",
      }),
    ).rejects.toMatchObject({ codigo: "recusado" });
  });

  it("só comercial e diretoria cadastram lead manual", async () => {
    await logarComo("Perfil Teste Coordenacao");
    await expect(
      criarLeadManual({
        nomeFamilia: "Família Teste Sem Permissão",
        nomeContato: "Alguém",
        papelContato: "mae",
        telefoneE164: "11900001234",
        origem: "outro",
      }),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });
  });
});

// Só para conferir que a fixture ainda tem o formato esperado por estes testes.
describe("pré-condição das fixtures", () => {
  it("Cedro está qualificado e Flor está perdida, como os testes assumem", () => {
    expect(FAMILIAS.find((f) => f.nome.endsWith("Cedro"))).toBeTruthy();
    expect(FAMILIAS.find((f) => f.nome.endsWith("Flor"))).toBeTruthy();
  });
});

describe("colunas e etiquetas do quadro de vendas (R6, ações 8 e 10; PRD 7.2 [v4.8])", () => {
  it("quem lê o quadro lê as colunas, mesmo sem ler a tabela de parâmetros", async () => {
    const { lerColunasPipeline } = await import("./dados");
    const { COLUNAS_P2_PADRAO } = await import("./colunas");
    await logarComo("Perfil Teste Comercial", "aal1");
    expect(await lerColunasPipeline()).toEqual(
      COLUNAS_P2_PADRAO.map((c) => ({ ...c })),
    );
  });

  it("a ordem que a diretoria grava no parâmetro vale para o comercial e a coordenação", async () => {
    const { lerColunasPipeline } = await import("./dados");
    const { CHAVE_PIPELINE_COLUNAS, moverColuna, rotuloColuna } =
      await import("./colunas");
    await logarComo("Perfil Teste Diretoria");
    const padrao = await lerColunasPipeline();
    const parametro = obterLoja().parametros.find(
      (p) => p.chave === CHAVE_PIPELINE_COLUNAS,
    )!;
    parametro.valor = moverColuna(padrao, 0, 1) as never;

    await logarComo("Perfil Teste Coordenacao");
    const lidas = await lerColunasPipeline();
    expect(lidas.slice(0, 2).map(rotuloColuna)).toEqual([
      "Negociação",
      "Proposta enviada",
    ]);
  });

  it("parâmetro estragado não derruba o quadro: volta o padrão", async () => {
    const { lerColunasPipeline } = await import("./dados");
    const { CHAVE_PIPELINE_COLUNAS, COLUNAS_P2_PADRAO } =
      await import("./colunas");
    obterLoja().parametros.find(
      (p) => p.chave === CHAVE_PIPELINE_COLUNAS,
    )!.valor = "texto solto";
    await logarComo("Perfil Teste Comercial", "aal1");
    expect((await lerColunasPipeline()).length).toBe(COLUNAS_P2_PADRAO.length);
  });

  it("as etiquetas vêm do contrato e da cobrança, para comercial, coordenação e diretoria, só com MFA", async () => {
    const { reiniciarLojaVenda } =
      await import("@/lib/dados/demonstracao/venda");
    reiniciarLojaVenda();
    const horizonte = async () =>
      (await listarPipelineTela({ pipeline: 2, busca: "Horizonte" }))[0];
    const estado = { contratoAssinado: true, pagamentoConfirmado: false };

    await logarComo("Perfil Teste Comercial", "aal2");
    expect((await horizonte())?.estagioP2).toBe("assinado");
    expect((await horizonte())?.pendencias).toEqual(estado);

    // a coordenação recebe o estado (PRD 13 [v4.8, R6c]): só os dois sim ou não
    await logarComo("Perfil Teste Coordenacao", "aal2");
    expect((await horizonte())?.pendencias).toEqual(estado);
    expect(Object.keys((await horizonte())!.pendencias!).sort()).toEqual([
      "contratoAssinado",
      "pagamentoConfirmado",
    ]);
    await logarComo("Perfil Teste Diretoria", "aal2");
    expect((await horizonte())?.pendencias).toEqual(estado);

    // sem MFA nenhum papel recebe: o cartão fica sem etiqueta
    await logarComo("Perfil Teste Comercial", "aal1");
    expect((await horizonte())?.pendencias).toBeNull();
    // a coordenação em AAL1 nem lê o quadro: sem cartão, sem estado
    await logarComo("Perfil Teste Coordenacao", "aal1");
    expect(await horizonte()).toBeUndefined();
  });

  it("fora da coluna de assinatura e pagamento o cartão não leva etiquetas", async () => {
    await logarComo("Perfil Teste Diretoria");
    const cartoes = await listarPipelineTela({ pipeline: 2 });
    expect(cartoes.length).toBeGreaterThan(0);
    const comEtiqueta = [
      "contrato_gerado",
      "aguardando_assinatura",
      "assinado",
      "cobranca_gerada",
    ];
    for (const c of cartoes) {
      if (!comEtiqueta.includes(c.estagioP2 ?? ""))
        expect(c.pendencias).toBeNull();
    }
  });
});

describe("[D-40] coluna Equipe e parceiros", () => {
  it("o que a classificação já dizia que não é família aparece na coluna, com a categoria", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const equipe = await listarEquipeTela();
    expect(equipe.map((e) => e.categoria)).toContain("candidata");
    expect(equipe.every((e) => e.categoria !== "lead")).toBe(true);
  });

  it("marcar pelo cartão tira a família das colunas de lead sem mexer na etapa, e voltar devolve", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    const conversa = obterLoja().conversas.find(
      (c) => c.classificacao === "lead" && c.familiaId,
    )!;
    const familiaId = conversa.familiaId!;
    const etapa = () =>
      obterLoja().oportunidades.find((o) => o.familiaId === familiaId)
        ?.estagioP1;
    const antes = etapa();

    await marcarEquipe({ categoria: "fornecedor", familiaId });
    const equipe = await listarEquipeTela();
    expect(equipe.find((e) => e.conversaId === conversa.id)?.categoria).toBe(
      "fornecedor",
    );
    expect(etapa()).toBe(antes);
    const leads = semFamiliasDaEquipe(
      [{ familiaId }, { familiaId: "outra" }],
      equipe,
    );
    expect(leads).toEqual([{ familiaId: "outra" }]);

    await voltarParaLeads(conversa.id);
    expect(
      (await listarEquipeTela()).some((e) => e.conversaId === conversa.id),
    ).toBe(false);
    expect(conversa.classificacao).toBe("lead");
  });

  it("o aviso da lista e da tabela conta os cartões que saíram, no singular e no plural", () => {
    expect(avisoOcultosDaEquipe(0)).toBeNull();
    expect(avisoOcultosDaEquipe(1)).toMatch(
      /^1 contato está em Equipe e parceiros/,
    );
    expect(avisoOcultosDaEquipe(3)).toMatch(
      /^3 contatos estão em Equipe e parceiros/,
    );
  });

  it("família sem conversa não tem o que marcar", async () => {
    await logarComo("Perfil Teste Comercial", "aal1");
    await expect(
      marcarEquipe({ categoria: "enfermeira", familiaId: "sem-conversa" }),
    ).rejects.toThrow("equipe:sem_conversa");
  });

  it("quem não lê conversa (financeiro) recebe a coluna vazia, sem erro", async () => {
    await logarComo("Perfil Teste Financeiro");
    expect(await listarEquipeTela()).toEqual([]);
  });
});
