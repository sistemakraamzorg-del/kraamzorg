import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import parametrosDemo from "@/lib/dados/demonstracao/parametros.json";
import {
  aparaNomes,
  CHAVE_PIPELINE_COLUNAS_ROTULO_MAX,
  COLUNAS_P1_PADRAO,
  criarColuna,
  indiceDaColuna,
  moverEstagio,
  normalizarColunas,
  removerColuna,
  renomearColuna,
  rotuloColuna,
  separarEstagio,
  UNIVERSO_P1,
  UNIVERSO_P2,
  validarColunas,
} from "./colunas";
import type { ColunaConfig, UniversoColunas } from "./colunas";
import { ORDEM_P1 } from "./estagios";

describe("editor de colunas (R6c, ação 10; PRD 7.2 [v4.8, R6c])", () => {
  const universos = [
    ["quadro de entrada (pipeline 1)", UNIVERSO_P1],
    ["quadro de venda e pré-atendimento (pipeline 2)", UNIVERSO_P2],
  ] as const;
  const base = (u: UniversoColunas) => normalizarColunas(u.padrao, u);
  const particao = (u: UniversoColunas, colunas: ColunaConfig[]) => {
    const todos = colunas.flatMap((c) => c.estagios);
    expect([...todos].sort()).toEqual([...u.ordem].sort());
    expect(validarColunas(colunas, u, 40)).toBeNull();
    // dentro da coluna, a ordem do funil: o primeiro estágio é quem a identifica
    for (const c of colunas) {
      const posicoes = c.estagios.map((e) => u.ordem.indexOf(e));
      expect(posicoes).toEqual([...posicoes].sort((a, b) => a - b));
    }
  };

  it("o padrão do quadro de entrada é um estágio por coluna, na ordem do funil", () => {
    expect(COLUNAS_P1_PADRAO.flatMap((c) => c.estagios)).toEqual([...ORDEM_P1]);
    expect(COLUNAS_P1_PADRAO.every((c) => c.estagios.length === 1)).toBe(true);
    expect(normalizarColunas(null, UNIVERSO_P1)).toEqual(COLUNAS_P1_PADRAO);
  });

  it.each(universos)(
    "toda operação do editor devolve uma partição do enum: %s",
    (_nome, u) => {
      const [a, b, c, d] = [u.ordem[0]!, u.ordem[1]!, u.ordem[2]!, u.ordem[5]!];
      let colunas = base(u);
      particao(u, colunas);

      colunas = criarColuna(colunas, u, "  Meu grupo ", [d, a]);
      particao(u, colunas);
      const grupo = colunas.find((x) => x.rotulo === "Meu grupo")!;
      expect(grupo.estagios).toEqual([a, d]);
      // a coluna nova ocupa o lugar da primeira coluna de onde saiu uma etapa
      expect(colunas.indexOf(grupo)).toBe(indiceDaColuna(colunas, a));

      colunas = moverEstagio(colunas, u, b, colunas.indexOf(grupo));
      particao(u, colunas);
      expect(colunas.find((x) => x.rotulo === "Meu grupo")!.estagios).toEqual([
        a,
        b,
        d,
      ]);

      colunas = separarEstagio(colunas, u, b);
      particao(u, colunas);
      expect(colunas.find((x) => x.rotulo === "Meu grupo")!.estagios).toEqual([
        a,
        d,
      ]);
      expect(colunas[indiceDaColuna(colunas, b)]!.estagios).toEqual([b]);

      colunas = renomearColuna(colunas, indiceDaColuna(colunas, c), "Terceira");
      particao(u, aparaNomes(colunas));

      colunas = removerColuna(colunas, u, indiceDaColuna(colunas, a));
      particao(u, colunas);
      expect(colunas.some((x) => x.rotulo === "Meu grupo")).toBe(false);
      // cada etapa da coluna removida voltou sozinha, uma por coluna
      expect(colunas[indiceDaColuna(colunas, a)]!.estagios).toEqual([a]);
      expect(colunas[indiceDaColuna(colunas, d)]!.estagios).toEqual([d]);
    },
  );

  it("juntar tudo numa coluna e separar uma a uma nunca perde etapa", () => {
    const u = UNIVERSO_P2;
    const tudo = criarColuna(base(u), u, "Tudo", [...u.ordem]);
    expect(tudo).toHaveLength(1);
    particao(u, tudo);
    let colunas = tudo;
    for (const e of u.ordem.slice(1)) {
      colunas = separarEstagio(colunas, u, e);
      particao(u, colunas);
    }
    expect(colunas).toHaveLength(u.ordem.length);
  });

  it("coluna que perde a última etapa some, sem deixar a etapa sem coluna", () => {
    const u = UNIVERSO_P2;
    const colunas = moverEstagio(base(u), u, "em_negociacao", 0);
    expect(colunas).toHaveLength(base(u).length - 1);
    expect(colunas[0]!.estagios).toEqual(["proposta_enviada", "em_negociacao"]);
    particao(u, colunas);
  });

  it("remover a coluna única de assinatura e pagamento devolve as quatro etapas, cada uma na sua", () => {
    const u = UNIVERSO_P2;
    const colunas = removerColuna(base(u), u, 3);
    expect(colunas.slice(3, 7).map((c) => c.estagios)).toEqual([
      ["contrato_gerado"],
      ["aguardando_assinatura"],
      ["assinado"],
      ["cobranca_gerada"],
    ]);
    particao(u, colunas);
    // nenhuma coluna solta leva o nome do grupo que ela tinha
    expect(colunas.slice(3, 7).map(rotuloColuna)).toEqual([
      "Contrato gerado",
      "Aguardando assinatura",
      "Assinado",
      "Cobrança gerada",
    ]);
    // "perdido" sem nome no padrão continua sem nome (rotulos-a-confirmar)
    const juntas = criarColuna(base(u), u, "Fim", ["perdido", "cancelado"]);
    const soltas = removerColuna(juntas, u, indiceDaColuna(juntas, "perdido"));
    expect(soltas[indiceDaColuna(soltas, "perdido")]!.rotulo).toBeUndefined();
  });

  it("separar etapa de um grupo não repete o nome do grupo", () => {
    const u = UNIVERSO_P2;
    const colunas = separarEstagio(base(u), u, "contrato_gerado");
    const nomes = colunas.map(rotuloColuna);
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(
      rotuloColuna(colunas[indiceDaColuna(colunas, "contrato_gerado")]!),
    ).toBe("Contrato gerado");
    expect(rotuloColuna(colunas[indiceDaColuna(colunas, "assinado")]!)).toBe(
      "Aguardando assinatura e pagamento",
    );
    // etapa que já tinha coluna própria no padrão volta com o nome dela
    const juntas = criarColuna(base(u), u, "Junta", ["ganho", "em_negociacao"]);
    const solta = removerColuna(juntas, u, indiceDaColuna(juntas, "ganho"));
    expect(rotuloColuna(solta[indiceDaColuna(solta, "ganho")]!)).toBe(
      "Pedido de venda",
    );
  });

  it("renomear e digitar o nome de volta dá o mesmo texto que veio do banco (a tela compara por texto)", () => {
    const u = UNIVERSO_P2;
    const inicial = base(u);
    const outro = renomearColuna(inicial, 1, "Outro nome");
    const volta = renomearColuna(outro, 1, "Negociação");
    expect(JSON.stringify(aparaNomes(volta))).toBe(JSON.stringify(inicial));
    // coluna sem nome que ganha e perde o nome
    const sem = renomearColuna(renomearColuna(inicial, 13, "x"), 13, "");
    expect(JSON.stringify(aparaNomes(sem))).toBe(JSON.stringify(inicial));
    // nome com espaço nas pontas
    expect(
      JSON.stringify(aparaNomes(renomearColuna(inicial, 1, " Negociação "))),
    ).toBe(JSON.stringify(inicial));
  });

  it("o que o editor grava volta igual pela leitura, nos dois quadros", () => {
    for (const [, u] of universos) {
      const feito = criarColuna(base(u), u, "Grupo", [
        u.ordem[1]!,
        u.ordem[3]!,
      ]);
      expect(normalizarColunas(feito, u)).toEqual(feito);
    }
  });

  it("operações com etapa ou coluna que não existe não mudam nada", () => {
    const u = UNIVERSO_P2;
    const antes = base(u);
    expect(criarColuna(antes, u, "Nada", [])).toEqual(antes);
    expect(criarColuna(antes, u, "Nada", ["novo"])).toEqual(antes);
    expect(moverEstagio(antes, u, "ganho", 99)).toEqual(antes);
    expect(separarEstagio(antes, u, "ganho")).toEqual(antes);
    expect(removerColuna(antes, u, -1)).toEqual(antes);
    expect(removerColuna(antes, u, 99)).toEqual(antes);
  });

  it("validar recusa o que não é partição do enum, com o motivo", () => {
    const u = UNIVERSO_P2;
    const certo = base(u);
    const com = (mudanca: Record<string, unknown>) => [
      { ...certo[0], ...mudanca },
      ...certo.slice(1),
    ];
    expect(validarColunas(certo, u, 40)).toBeNull();
    expect(validarColunas([], u, 40)).toMatch(/vazia/);
    expect(validarColunas("x", u, 40)).toMatch(/vazia ou estragada/);
    expect(validarColunas(certo.slice(1), u, 40)).toMatch(/nenhuma família/);
    const repetida = [...certo, { estagios: ["ganho"], visivel: true }];
    expect(validarColunas(repetida, u, 40)).toMatch(/duas colunas/);
    const inventada = [{ estagios: ["etapa_inventada"], visivel: true }];
    expect(validarColunas(inventada, u, 40)).toMatch(/não existe/);
    // etapa do outro quadro não vale
    expect(
      validarColunas([{ estagios: ["novo"], visivel: true }], u, 40),
    ).toMatch(/não existe/);
    expect(validarColunas(com({ visivel: "sim" }), u, 40)).toMatch(
      /se aparece/,
    );
    expect(validarColunas(com({ cor: "x" }), u, 40)).toMatch(/não conhece/);
    expect(validarColunas(com({ rotulo: "   " }), u, 40)).toMatch(/em branco/);
    expect(validarColunas(com({ rotulo: "A—B" }), u, 40)).toMatch(/travessão/);
    expect(validarColunas(com({ rotulo: "A–B" }), u, 40)).toMatch(/travessão/);
    expect(validarColunas(com({ rotulo: "a".repeat(41) }), u, 40)).toMatch(
      /até 40/,
    );
    // sem limite lido, a tela não confere o tamanho (o banco confere)
    expect(validarColunas(com({ rotulo: "a".repeat(41) }), u, null)).toBeNull();
  });

  it("os nomes saem sem espaço nas pontas e coluna em branco volta ao nome da etapa", () => {
    const colunas = renomearColuna(
      renomearColuna(base(UNIVERSO_P2), 0, "  Propostas  "),
      1,
      "   ",
    );
    const limpas = aparaNomes(colunas);
    expect(limpas[0]!.rotulo).toBe("Propostas");
    expect(limpas[1]!.rotulo).toBeUndefined();
    expect(rotuloColuna(limpas[1]!)).toBe("Negociação");
  });

  it("etapa nova no enum, que nenhuma coluna gravada conhece, aparece sozinha", () => {
    const u = UNIVERSO_P1;
    const semUltimo = base(u).slice(0, -1);
    const lido = normalizarColunas(semUltimo, u);
    expect(lido.flatMap((c) => c.estagios)).toEqual([...u.ordem]);
  });

  it("a coluna sem nome usa o nome da primeira etapa, de qualquer quadro", () => {
    expect(rotuloColuna({ estagios: ["nutricao"], visivel: true })).toBe(
      "Nutrição",
    );
    expect(rotuloColuna({ estagios: ["perdido"], visivel: true })).toBe(
      rotuloColuna({ estagios: ["perdido"], visivel: false }),
    );
  });

  it("o limite do nome da coluna é o mesmo na migration 0085 e na demonstração", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/0085_colunas_editor.sql"),
      "utf8",
    );
    const no = /\('pipeline_colunas_rotulo_max',\s*'(\d+)'::jsonb/.exec(sql);
    expect(no).not.toBeNull();
    expect(
      parametrosDemo.find((p) => p.chave === CHAVE_PIPELINE_COLUNAS_ROTULO_MAX)
        ?.valor,
    ).toBe(Number(no![1]));
  });
});
