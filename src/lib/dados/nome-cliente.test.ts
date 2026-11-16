// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado neste teste");
  },
  headers: async () => new Headers(),
}));

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { criarRepositoriosDemonstracao } from "./demonstracao";
import { FAMILIAS, USUARIOS } from "./demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "./demonstracao/loja";
import { resolverNomesDemonstracao } from "./demonstracao/nomes-de-clientes";
import { criarRepositorios } from "./fabrica";
import {
  comNomesAExibir,
  idsDeFamilia,
  nomeAExibir,
  resolverDoMapa,
} from "./nome-cliente";
import { comNomesDeClientes, exibirNomes } from "./nomes-a-exibir";
import { baseDoBanco } from "./supabase/evolucao";
import { extratoDoBanco, pagamentoDoBanco } from "./supabase/gestao";
import { consultaResumoDoBanco } from "./supabase/operacao";
import { tarefasEquipeDoBanco } from "./supabase/relacao";
import { criarFonteDeNomesSupabase } from "./supabase/nomes-de-clientes";

/**
 * [v4.8] D-27 (ação 38 da Revisão 2): a tela mostra o nome completo da
 * paciente no lugar de "Família X". Exibição, não modelo: a família continua
 * a entidade raiz e o nome de cadastro continua gravado.
 */
const familiaTeste = (sufixo: string) =>
  FAMILIAS.find((f) => f.nome.endsWith(sufixo))!;
const F1 = "c0000000-0000-4000-8000-000000000001";
const F2 = "c0000000-0000-4000-8000-000000000002";
const nomes = resolverDoMapa(new Map([[F1, "Daniela Teste Um"]]));

describe("a regra do nome a exibir", () => {
  it("usa o nome da paciente e volta para o nome de cadastro sem mãe cadastrada", () => {
    expect(nomeAExibir("Daniela Teste Um", "Família Teste Um")).toBe(
      "Daniela Teste Um",
    );
    expect(nomeAExibir("  Daniela Teste Um ", "Família Teste Um")).toBe(
      "Daniela Teste Um",
    );
    expect(nomeAExibir(null, "Família Teste Um")).toBe("Família Teste Um");
    expect(nomeAExibir(undefined, "Família Teste Um")).toBe("Família Teste Um");
    expect(nomeAExibir("   ", "Família Teste Um")).toBe("Família Teste Um");
  });

  it("acha os ids de família onde eles aparecem nos tipos de domínio", () => {
    const valor = {
      itens: [
        { familiaId: F1, nomeFamilia: "Família Teste Um" },
        { familiaId: null, nomeFamilia: null },
      ],
      familia: { id: F2, nome: "Família Teste Dois" },
      medico: { id: "m-1", nome: "Dra. Teste" },
    };
    expect(idsDeFamilia(valor).sort()).toEqual([F1, F2]);
    expect(idsDeFamilia([{ id: F1, nome: "Família Teste Um" }])).toEqual([]);
    expect(
      idsDeFamilia([{ id: F1, nome: "Família Teste Um" }], {
        raizEhFamilia: true,
      }),
    ).toEqual([F1]);
  });

  it("troca nomeFamilia, familiaNome e nomeExibicao ao lado de familiaId", () => {
    const valor = {
      cartoes: [
        { familiaId: F1, nomeFamilia: "Família Teste Um", dpp: "2027-01-10" },
        { familiaId: F2, nomeFamilia: "Família Teste Dois" },
      ],
      cobranca: { familiaId: F1, familiaNome: "Família Teste Um" },
      visita: { familiaId: F1, nomeExibicao: "Família Teste Um", dia: 3 },
    };
    expect(comNomesAExibir(valor, nomes)).toEqual({
      cartoes: [
        { familiaId: F1, nomeFamilia: "Daniela Teste Um", dpp: "2027-01-10" },
        // sem mãe cadastrada: fica o nome de cadastro
        { familiaId: F2, nomeFamilia: "Família Teste Dois" },
      ],
      cobranca: { familiaId: F1, familiaNome: "Daniela Teste Um" },
      visita: { familiaId: F1, nomeExibicao: "Daniela Teste Um", dia: 3 },
    });
  });

  it("alcança o cabeçalho da evolução, os pagamentos da equipe e o extrato (familiaId ao lado do nome)", () => {
    const base = baseDoBanco({
      acompanhamento: { id: "a-1", familia_id: F1 },
      familia_nome: "Família Teste Um",
    });
    expect(base.familiaId).toBe(F1);
    expect(comNomesAExibir(base, nomes).familiaNome).toBe("Daniela Teste Um");

    const pagamento = pagamentoDoBanco({
      id: "p-1",
      familia_id: F1,
      familia_nome: "Família Teste Um",
    });
    expect(comNomesAExibir(pagamento, nomes).familiaNome).toBe(
      "Daniela Teste Um",
    );
    // a enfermeira não recebe id nem nome da família: nada a trocar
    const meu = pagamentoDoBanco({ id: "p-2" });
    expect([meu.familiaId, meu.familiaNome]).toEqual([null, null]);

    const extrato = extratoDoBanco({
      linhas: [
        { id: "x-1", familia_id: F1, familia_nome: "Família Teste Um" },
        { id: "x-2", despesa_id: "d-1" },
      ],
    });
    expect(
      comNomesAExibir(extrato, nomes).linhas.map((l) => l.familiaNome),
    ).toEqual(["Daniela Teste Um", null]);
  });

  it("alcança o quadro de tarefas por equipe, o radar e a lista de consultas pré-natais", () => {
    const quadro = tarefasEquipeDoBanco({
      equipes: [],
      pessoas: [],
      tarefas: [
        {
          id: "t-1",
          titulo: "Enviar o contrato para a Família Teste Um",
          familia_id: F1,
          familia: "Família Teste Um",
        },
        { id: "t-2", familia_id: F2, familia: "Família Teste Dois" },
        { id: "t-3", titulo: "Sem família" },
      ],
    });
    const trocado = comNomesAExibir(quadro, nomes).tarefas;
    expect(trocado.map((t) => t.familiaNome)).toEqual([
      "Daniela Teste Um",
      "Família Teste Dois",
      null,
    ]);
    // o nome de cadastro gravado dentro do título também vira o da paciente
    expect(trocado[0]!.titulo).toBe("Enviar o contrato para a Daniela Teste Um");
    expect(trocado[2]!.titulo).toBe("Sem família");

    const consulta = consultaResumoDoBanco({
      consulta_id: "c-1",
      familia_id: F1,
      nome: "Família Teste Um",
    });
    expect(comNomesAExibir(consulta, nomes).nomeFamilia).toBe(
      "Daniela Teste Um",
    );
    const aguarda = {
      familiaId: F1,
      nomeFamilia: "Família Teste Um",
      titular: { nome: "Profissional Teste", designacaoId: "d-1" },
    };
    // a enfermeira titular não é a paciente: o nome dela fica como está
    expect(comNomesAExibir(aguarda, nomes)).toEqual({
      ...aguarda,
      nomeFamilia: "Daniela Teste Um",
    });
  });

  it("troca o nome do objeto que é a família (chave familia, ou a raiz quando pedido)", () => {
    expect(
      comNomesAExibir(
        { familia: { id: F1, nome: "Família Teste Um", bairro: "Centro" } },
        nomes,
      ),
    ).toEqual({
      familia: { id: F1, nome: "Daniela Teste Um", bairro: "Centro" },
    });
    expect(
      comNomesAExibir([{ id: F1, nome: "Família Teste Um" }], nomes, {
        raizEhFamilia: true,
      }),
    ).toEqual([{ id: F1, nome: "Daniela Teste Um" }]);
  });

  it("não toca o nome de quem não é a família", () => {
    const valor = {
      // pessoa da família: tem familiaId, mas o campo é `nome`
      pessoas: [{ id: "p-1", familiaId: F1, nome: "Rafael Teste Um" }],
      // objeto com o mesmo id fora da chave familia e fora da raiz
      medico: { id: F1, nome: "Dra. Teste" },
      // nome de família sem id ao lado (portal da própria família)
      portal: { nomeFamilia: "Família Teste Um" },
      nulo: { familiaId: F1, nomeFamilia: null },
    };
    expect(comNomesAExibir(valor, nomes)).toEqual(valor);
  });

  it("devolve cópia: o original (a loja da demonstração) não muda", () => {
    const original = {
      lista: [{ familiaId: F1, nomeFamilia: "Família Teste Um" }],
      quando: new Date("2026-11-16T12:00:00Z"),
    };
    const copia = comNomesAExibir(original, nomes);
    expect(original.lista[0]!.nomeFamilia).toBe("Família Teste Um");
    expect(copia.lista[0]!.nomeFamilia).toBe("Daniela Teste Um");
    expect(copia.quando).toBe(original.quando);
  });
});

describe("a fábrica aplica o nome a exibir aos repositórios", () => {
  const fonte = vi.fn(async () => nomes);

  beforeEach(() => fonte.mockClear());

  it("embrulha os métodos assíncronos, inclusive dos repositórios aninhados", async () => {
    const repositorios = comNomesDeClientes(
      {
        tarefas: {
          listar: async () => [
            { familiaId: F1, nomeFamilia: "Família Teste Um" },
          ],
        },
        familias: {
          listarFamilias: async () => [{ id: F1, nome: "Família Teste Um" }],
          contar: async () => ({ total: 3 }),
        },
        relacao: {
          parceiros: {
            promotoras: async () => [
              { familiaId: F1, nomeExibicao: "Família Teste Um" },
            ],
          },
        },
      },
      fonte,
    );
    expect(await repositorios.tarefas.listar()).toEqual([
      { familiaId: F1, nomeFamilia: "Daniela Teste Um" },
    ]);
    expect(await repositorios.familias.listarFamilias()).toEqual([
      { id: F1, nome: "Daniela Teste Um" },
    ]);
    expect(await repositorios.relacao.parceiros.promotoras()).toEqual([
      { familiaId: F1, nomeExibicao: "Daniela Teste Um" },
    ]);
    // sem id de família no resultado, a fonte nem é consultada
    fonte.mockClear();
    expect(await repositorios.familias.contar()).toEqual({ total: 3 });
    expect(fonte).not.toHaveBeenCalled();
  });

  it("se a fonte dos nomes falha, a tela fica com o nome de cadastro", async () => {
    const valor = [{ familiaId: F1, nomeFamilia: "Família Teste Um" }];
    const saida = await exibirNomes(valor, async () => {
      throw new Error("fora do ar");
    });
    expect(saida).toEqual(valor);
  });
});

describe("fonte dos nomes no Supabase (api.nomes_de_clientes)", () => {
  function clienteFalso(resposta: {
    data: { familia_id: string; nome: string }[] | null;
    error: { message: string } | null;
  }) {
    const rpc = vi.fn(async (_funcao: string, _args: unknown) => resposta);
    const cliente = { schema: () => ({ rpc }) } as unknown as Parameters<
      typeof criarFonteDeNomesSupabase
    >[0];
    return { cliente, rpc };
  }

  it("pede só ids válidos, uma vez por família, e resolve pelo que o banco devolve", async () => {
    const { cliente, rpc } = clienteFalso({
      data: [{ familia_id: F1, nome: "Daniela Teste Um" }],
      error: null,
    });
    const fonte = criarFonteDeNomesSupabase(cliente);
    const resolver = await fonte([F1, F2, F1, "não é uuid"]);
    expect(rpc).toHaveBeenCalledWith("nomes_de_clientes", {
      p_familias: [F1, F2],
    });
    expect(resolver(F1, "Família Teste Um")).toBe("Daniela Teste Um");
    expect(resolver(F2, "Família Teste Dois")).toBe("Família Teste Dois");
    // segunda consulta na mesma requisição: nada novo a buscar
    await fonte([F1, F2]);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("com a função fora do ar (migration não aplicada) fica o nome de cadastro e para de tentar", async () => {
    const { cliente, rpc } = clienteFalso({
      data: null,
      error: { message: "function api.nomes_de_clientes does not exist" },
    });
    const fonte = criarFonteDeNomesSupabase(cliente);
    const resolver = await fonte([F1]);
    expect(resolver(F1, "Família Teste Um")).toBe("Família Teste Um");
    await fonte([F2]);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("demonstração: o mesmo nome em toda tela", () => {
  const ORIGINAL = {
    KZ_DADOS: process.env.KZ_DADOS,
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  };
  const comercial = (): SessaoUsuario => {
    const usuario = USUARIOS.find((u) => u.nome === "Perfil Teste Comercial")!;
    return {
      usuarioId: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      papeis: [...usuario.papeis],
      ativo: true,
      aal: "aal2",
      aalPossivel: "aal2",
    };
  };

  beforeEach(() => {
    process.env.KZ_DADOS = "demonstracao";
    process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
    reiniciarLoja();
  });
  afterEach(() => {
    process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
    process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
  });

  it("resolve pelo id da loja principal e, nas lojas dos módulos, pelo nome de cadastro", () => {
    const resolver = resolverNomesDemonstracao();
    const aurora = familiaTeste("Aurora");
    expect(resolver(aurora.id, aurora.nome)).toBe("Marina Teste Aurora");
    // outra loja, outro id, mesma família fictícia
    expect(resolver("outro-id", "Família Teste Aurora")).toBe(
      "Marina Teste Aurora",
    );
    expect(resolver("outro-id", "Família Teste Sem Cadastro")).toBe(
      "Família Teste Sem Cadastro",
    );
  });

  it("a lista de clientes sai com o nome da paciente e o cadastro continua igual", async () => {
    const repos = await criarRepositorios("demonstracao", comercial());
    const lista = await repos.familias.listarFamilias();
    const aurora = familiaTeste("Aurora");
    expect(lista.find((f) => f.id === aurora.id)?.nome).toBe(
      "Marina Teste Aurora",
    );
    expect(lista.some((f) => f.nome.startsWith("Família Teste"))).toBe(false);
    // a ordem alfabética é pelo nome que a tela mostra, não pelo de cadastro
    const nomes = lista.map((f) => f.nome);
    expect(nomes).toEqual(
      [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR")),
    );
    // a loja (o "banco" da demonstração) não foi alterada
    expect(obterLoja().familias.find((f) => f.id === aurora.id)?.nome).toBe(
      "Família Teste Aurora",
    );
    // a camada de dados crua continua devolvendo o nome de cadastro
    const cru = criarRepositoriosDemonstracao({
      usuarioId: comercial().usuarioId,
      papeis: comercial().papeis,
      aal: "aal2",
    });
    expect(
      (await cru.familias.listarFamilias()).find((f) => f.id === aurora.id)
        ?.nome,
    ).toBe("Família Teste Aurora");
  });

  it("o quadro de vendas, a ficha e as tarefas mostram a paciente", async () => {
    const repos = await criarRepositorios("demonstracao", comercial());
    const aurora = familiaTeste("Aurora");
    const cartoes = [
      ...(await repos.familias.listarPipeline({ pipeline: 1 })),
      ...(await repos.familias.listarPipeline({ pipeline: 2 })),
    ];
    expect(cartoes.find((c) => c.familiaId === aurora.id)?.nomeFamilia).toBe(
      "Marina Teste Aurora",
    );
    const ficha = await repos.ficha.obterFicha(aurora.id);
    expect(ficha?.familia.nome).toBe("Marina Teste Aurora");
    // as pessoas da ficha continuam com o próprio nome
    expect(ficha?.pessoas.map((p) => p.nome)).toContain("Marina Teste Aurora");
    const tarefas = await repos.tarefas.listarTarefas({});
    for (const t of tarefas.filter((x) => x.familiaId === aurora.id)) {
      expect(t.nomeFamilia).toBe("Marina Teste Aurora");
    }
  });

  it("o quadro de tarefas da equipe, o radar e as consultas pré-natais mostram a paciente", async () => {
    const u = USUARIOS.find((x) => x.nome === "Perfil Teste Coordenacao")!;
    const sessao: SessaoUsuario = {
      usuarioId: u.id,
      nome: u.nome,
      email: u.email,
      papeis: [...u.papeis],
      ativo: true,
      aal: "aal2",
      aalPossivel: "aal2",
    };
    const repos = await criarRepositorios("demonstracao", sessao);
    const cru = criarRepositoriosDemonstracao({
      usuarioId: u.id,
      papeis: [...u.papeis],
      aal: "aal2",
    });
    const resolver = resolverNomesDemonstracao();
    const esperado = (id: string, cadastro: string) => resolver(id, cadastro);

    const quadro = await repos.relacao.tarefasEquipe.visao();
    const quadroCru = await cru.relacao.tarefasEquipe.visao();
    const comFamilia = quadroCru.tarefas.filter((t) => t.familiaId);
    expect(comFamilia.length).toBeGreaterThan(0);
    for (const t of comFamilia) {
      const saida = quadro.tarefas.find((x) => x.id === t.id)!;
      expect(saida.familiaNome).toBe(esperado(t.familiaId!, t.familiaNome!));
      expect(saida.titulo).toBe(
        t.titulo
          .split(t.familiaNome!)
          .join(esperado(t.familiaId!, t.familiaNome!)),
      );
    }
    expect(
      quadro.tarefas.some(
        (t) => t.familiaNome && !t.familiaNome.startsWith("Família Teste"),
      ),
    ).toBe(true);

    const radar = await repos.operacao.radar(null);
    const radarCru = await cru.operacao.radar(null);
    for (const f of radarCru.familias) {
      expect(radar.familias.find((x) => x.familiaId === f.familiaId)?.nomeFamilia).toBe(
        esperado(f.familiaId, f.nomeFamilia),
      );
    }
    for (const n of radarCru.nasceram) {
      expect(radar.nasceram.find((x) => x.familiaId === n.familiaId)?.nomeFamilia).toBe(
        esperado(n.familiaId, n.nomeFamilia),
      );
    }
    // as famílias do radar da demonstração não têm mãe cadastrada: com um nome
    // conhecido para uma delas, a troca chega à lista e à ordem que a tela usa
    const alvo = radarCru.familias[0]!;
    const comMae = await exibirNomes(radarCru, async () =>
      resolverDoMapa(new Map([[alvo.familiaId, "Daniela Teste Radar"]])),
    );
    expect(
      comMae.familias.find((x) => x.familiaId === alvo.familiaId)?.nomeFamilia,
    ).toBe("Daniela Teste Radar");
    expect(
      comMae.familias.filter((x) => x.nomeFamilia === "Daniela Teste Radar"),
    ).toHaveLength(1);

    const consultas = await repos.operacao.listarConsultas();
    const consultasCru = await cru.operacao.listarConsultas();
    for (const c of consultasCru) {
      expect(consultas.find((x) => x.consultaId === c.consultaId)?.nomeFamilia).toBe(
        esperado(c.familiaId, c.nomeFamilia),
      );
    }
  });

  it("a busca acha pelo nome da paciente e continua achando pelo nome de cadastro", async () => {
    const repos = await criarRepositorios("demonstracao", comercial());
    const aurora = familiaTeste("Aurora");
    const porPaciente = await repos.familias.listarFamilias({
      busca: "marina",
    });
    expect(porPaciente.map((f) => f.id)).toContain(aurora.id);
    const porCadastro = await repos.familias.listarFamilias({
      busca: "Teste Aurora",
    });
    expect(porCadastro.map((f) => f.id)).toContain(aurora.id);
  });

  it("família sem mãe cadastrada continua com o nome de cadastro", async () => {
    const loja = obterLoja();
    const aurora = familiaTeste("Aurora");
    loja.pessoas = loja.pessoas.filter(
      (p) => !(p.familiaId === aurora.id && p.papel === "mae"),
    );
    const repos = await criarRepositorios("demonstracao", comercial());
    const lista = await repos.familias.listarFamilias();
    expect(lista.find((f) => f.id === aurora.id)?.nome).toBe(
      "Família Teste Aurora",
    );
  });
});
