import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import parametrosDemo from "@/lib/dados/demonstracao/parametros.json";
import {
  CHAVE_PIPELINE_COLUNAS,
  COLUNAS_P2_PADRAO,
  depoisDoFechamento,
  etiquetasDePendencia,
  indiceDaColuna,
  moverColuna,
  normalizarColunasP2,
  rotuloColuna,
  temPendenciaDeVenda,
} from "./colunas";
import { ORDEM_P2 } from "./estagios";

const padrao = () => normalizarColunasP2(COLUNAS_P2_PADRAO);

describe("colunas do quadro de vendas (PRD 7.2 [v4.8])", () => {
  it("o padrão, achatado, é a ordem dos estágios do P2: nenhum estágio fica sem coluna", () => {
    expect(COLUNAS_P2_PADRAO.flatMap((c) => c.estagios)).toEqual([...ORDEM_P2]);
  });

  it("o padrão é a tabela do PRD: coluna única de assinatura e pagamento, espera do pré-natal e a ordem do fim", () => {
    const nomes = padrao().map(rotuloColuna);
    expect(nomes.slice(2, 12)).toEqual([
      "Pedido de venda",
      "Aguardando assinatura e pagamento",
      "Venda realizada",
      "Nota fiscal emitida",
      "Aguardando consulta pré-natal",
      "Consulta pré-natal agendada",
      "Consulta realizada",
      "Bebê nasceu",
      "Enfermeira designada",
      "Atendimento liberado",
    ]);
    expect(padrao()[3]!.estagios).toEqual([
      "contrato_gerado",
      "aguardando_assinatura",
      "assinado",
      "cobranca_gerada",
    ]);
  });

  it("o padrão do código, o da migration 0071b e o da demonstração são o mesmo valor", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/0071b_pipeline_revisao2.sql"),
      "utf8",
    );
    const json = /\('pipeline_colunas',\s*'(\[[\s\S]*?\])'::jsonb/.exec(sql);
    expect(json).not.toBeNull();
    expect(JSON.parse(json![1]!)).toEqual(COLUNAS_P2_PADRAO);
    expect(
      parametrosDemo.find((p) => p.chave === CHAVE_PIPELINE_COLUNAS)?.valor,
    ).toEqual(COLUNAS_P2_PADRAO);
  });

  it("sem parâmetro, ou com valor que não é lista, vale o padrão", () => {
    for (const valor of [null, undefined, "x", 3, {}]) {
      expect(normalizarColunasP2(valor)).toEqual(padrao());
    }
  });

  it("estágio desconhecido sai, repetido fica na primeira coluna e coluna vazia some", () => {
    const colunas = normalizarColunasP2([
      { estagios: ["ganho", "etapa_inventada"], rotulo: "Pedidos" },
      { estagios: ["ganho"], rotulo: "Repetida" },
      { estagios: [], rotulo: "Vazia" },
      "lixo",
    ]);
    expect(colunas.find((c) => c.estagios.includes("ganho"))).toEqual({
      estagios: ["ganho"],
      rotulo: "Pedidos",
      visivel: true,
    });
    expect(colunas.map(rotuloColuna)).not.toContain("Repetida");
    expect(colunas.map(rotuloColuna)).not.toContain("Vazia");
  });

  it("o que a diretoria gravar nunca deixa estágio sem coluna nem cria estágio", () => {
    const colunas = normalizarColunasP2([
      { estagios: ["bebe_nasceu"], visivel: false },
      { estagios: ["contrato_gerado"] },
    ]);
    const todos = colunas.flatMap((c) => c.estagios);
    expect([...todos].sort()).toEqual([...ORDEM_P2].sort());
    expect(new Set(todos).size).toBe(todos.length);
    // o que faltou volta para junto dos vizinhos do padrão
    expect(colunas.find((c) => c.estagios[0] === "contrato_gerado")!.estagios).toEqual(
      ["contrato_gerado", "aguardando_assinatura", "assinado", "cobranca_gerada"],
    );
    // e a escolha da diretoria fica: coluna escondida continua escondida, no lugar dela
    expect(colunas.find((c) => c.estagios[0] === "bebe_nasceu")!.visivel).toBe(
      false,
    );
  });

  it("estágio que faltou sem vizinho entra depois do estágio anterior do funil", () => {
    const semEspera = padrao().filter(
      (c) => c.estagios[0] !== "aguardando_consulta_prenatal",
    );
    const colunas = normalizarColunasP2(semEspera);
    const i = indiceDaColuna(colunas, "aguardando_consulta_prenatal");
    expect(colunas[i - 1]!.estagios).toEqual(["nota_fiscal_emitida"]);
    expect(rotuloColuna(colunas[i]!)).toBe("Aguardando consulta pré-natal");
  });

  it("normalizar duas vezes dá o mesmo resultado (o que o editor grava volta igual)", () => {
    const trocada = moverColuna(padrao(), 4, 1);
    expect(normalizarColunasP2(trocada)).toEqual(trocada);
  });

  it("mover troca com a vizinha e não sai da borda", () => {
    const antes = padrao();
    const depois = moverColuna(antes, 9, 1);
    expect(rotuloColuna(depois[9]!)).toBe("Enfermeira designada");
    expect(rotuloColuna(depois[10]!)).toBe("Bebê nasceu");
    expect(moverColuna(antes, 0, -1)).toEqual(antes);
    expect(moverColuna(antes, antes.length - 1, 1)).toEqual(antes);
    // não mexe na lista de entrada
    expect(rotuloColuna(antes[9]!)).toBe("Bebê nasceu");
  });

  it("coluna sem rótulo usa o nome do primeiro estágio", () => {
    expect(rotuloColuna({ estagios: ["cancelado"], visivel: true })).toBe(
      "Cancelado",
    );
  });
});

describe("o que o cartão mostra (R6, ações 7, 8 e 9)", () => {
  it("da venda realizada até o atendimento liberado a nota sai; antes dela e nos desvios, fica", () => {
    for (const e of [
      "pagamento_confirmado",
      "nota_fiscal_emitida",
      "aguardando_consulta_prenatal",
      "consulta_prenatal_agendada",
      "consulta_realizada",
      "aguardando_nascimento",
      "bebe_nasceu",
      "enfermeira_designada",
      "aguardando_alta",
      "atendimento_liberado",
    ] as const)
      expect(depoisDoFechamento(e)).toBe(true);
    for (const e of [
      "proposta_enviada",
      "em_negociacao",
      "ganho",
      "contrato_gerado",
      "cobranca_gerada",
      "intercorrencia",
      "perdido",
      "cancelado",
      "distrato",
    ] as const)
      expect(depoisDoFechamento(e)).toBe(false);
    expect(depoisDoFechamento(null)).toBe(false);
  });

  it("as etiquetas valem do contrato gerado até a cobrança gerada", () => {
    expect(
      ORDEM_P2.filter((e) => temPendenciaDeVenda(e)),
    ).toEqual([
      "contrato_gerado",
      "aguardando_assinatura",
      "assinado",
      "cobranca_gerada",
    ]);
  });

  it("uma etiqueta para a assinatura e outra para o pagamento, com os quatro textos da reunião", () => {
    const textos = (contratoAssinado: boolean, pagamentoConfirmado: boolean) =>
      etiquetasDePendencia({ contratoAssinado, pagamentoConfirmado }).map(
        (e) => e.texto,
      );
    expect(textos(false, false)).toEqual([
      "Assinatura pendente",
      "Pagamento pendente",
    ]);
    expect(textos(true, false)).toEqual([
      "Contrato assinado",
      "Pagamento pendente",
    ]);
    // a cobrança pode ser paga antes da assinatura (0051)
    expect(textos(false, true)).toEqual([
      "Assinatura pendente",
      "Pagamento confirmado",
    ]);
    expect(textos(true, true)).toEqual([
      "Contrato assinado",
      "Pagamento confirmado",
    ]);
  });
});
