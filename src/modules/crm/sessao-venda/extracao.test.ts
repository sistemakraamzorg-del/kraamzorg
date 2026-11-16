// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { CampoExtracao } from "@/lib/dados/tipos-transcricao";
import {
  ehIdadeGestacional,
  esquemaJsonExtracao,
  exibicaoDaSugestao,
  instrucaoDosCampos,
  verificarExtracao,
} from "./extracao";

/**
 * Regras da extração (R6, ações 16 e 17; PRD 6.3): o que a IA devolve só
 * vira sugestão se o campo for permitido, o trecho estiver na transcrição e
 * o valor couber no tipo do campo. A idade gestacional nunca passa.
 */

const CAMPOS: CampoExtracao[] = [
  {
    campo: "C.sexo_do_bebe",
    bloco: "C",
    id: "sexo_do_bebe",
    rotulo: "Sexo do bebê",
    tipo: "texto",
    opcoes: [],
  },
  {
    campo: "B.data_provavel_do_parto",
    bloco: "B",
    id: "data_provavel_do_parto",
    rotulo: "Data provável do parto",
    tipo: "data",
    opcoes: [],
  },
  {
    campo: "A.como_chegou",
    bloco: "A",
    id: "como_chegou",
    rotulo: "Como chegou até a Kraamzorg",
    tipo: "opcao_unica",
    opcoes: [
      { valor: "instagram", rotulo: "Instagram" },
      { valor: "indicacao_medica", rotulo: "Indicação médica" },
    ],
  },
];

const TRANSCRICAO = [
  "Coordenação: Vocês já sabem o sexo do bebê?",
  "Helena: Sabemos, é uma menina, estamos muito felizes.",
  "Helena: A data provável do parto é quinze de março de 2027.",
  "Rui: A gente conheceu vocês pela indicação da nossa obstetra.",
].join("\n");

describe("verificarExtracao", () => {
  it("aceita o que a transcrição sustenta e devolve só sugestão, com o trecho", () => {
    const r = verificarExtracao(
      {
        sugestoes: [
          {
            campo: "C.sexo_do_bebe",
            valor: "Menina",
            trecho: "Sabemos, é uma menina",
          },
          {
            campo: "B.data_provavel_do_parto",
            valor: "2027-03-15",
            trecho: "A data provável do parto é quinze de março de 2027",
          },
        ],
      },
      TRANSCRICAO,
      CAMPOS,
    );
    expect(r.descartadas).toBe(0);
    expect(r.sugestoes).toEqual([
      {
        campo: "C.sexo_do_bebe",
        valor: "Menina",
        trecho: "Sabemos, é uma menina",
      },
      {
        campo: "B.data_provavel_do_parto",
        valor: "2027-03-15",
        trecho: "A data provável do parto é quinze de março de 2027",
      },
    ]);
  });

  it("a idade gestacional nunca vira sugestão, nem com o campo na lista", () => {
    const comIg: CampoExtracao[] = [
      ...CAMPOS,
      {
        campo: "B.idade_gestacional_atual",
        bloco: "B",
        id: "idade_gestacional_atual",
        rotulo: "Idade gestacional atual",
        tipo: "texto",
        opcoes: [],
      },
    ];
    const r = verificarExtracao(
      {
        sugestoes: [
          {
            campo: "B.idade_gestacional_atual",
            valor: "32 semanas",
            trecho: "Sabemos, é uma menina",
          },
        ],
      },
      TRANSCRICAO,
      comIg,
    );
    expect(r.sugestoes).toEqual([]);
    expect(r.descartadas).toBe(1);
    expect(ehIdadeGestacional("B.idade_gestacional_atual")).toBe(true);
    expect(ehIdadeGestacional("C.sexo_do_bebe")).toBe(false);
    expect(instrucaoDosCampos(comIg)).not.toContain("idade_gestacional");
  });

  it("descarta campo fora da lista, trecho que não está na transcrição e valor vazio", () => {
    const r = verificarExtracao(
      {
        sugestoes: [
          {
            campo: "D.intercorrencias",
            valor: "x",
            trecho: "Sabemos, é uma menina",
          },
          {
            campo: "C.sexo_do_bebe",
            valor: "Menino",
            trecho: "o bebê é um menino com certeza",
          },
          {
            campo: "C.sexo_do_bebe",
            valor: "  ",
            trecho: "Sabemos, é uma menina",
          },
        ],
      },
      TRANSCRICAO,
      CAMPOS,
    );
    expect(r.sugestoes).toEqual([]);
    expect(r.descartadas).toBe(3);
  });

  it("data só em AAAA-MM-DD e que exista no calendário", () => {
    const trecho = "A data provável do parto é quinze de março de 2027";
    const tentar = (valor: string) =>
      verificarExtracao(
        { sugestoes: [{ campo: "B.data_provavel_do_parto", valor, trecho }] },
        TRANSCRICAO,
        CAMPOS,
      ).sugestoes.length;
    expect(tentar("15/03/2027")).toBe(0);
    expect(tentar("2027-02-30")).toBe(0);
    expect(tentar("quinze de março")).toBe(0);
    expect(tentar("2027-03-15")).toBe(1);
  });

  it("opção só entre as do instrumento; o rótulo vira o código", () => {
    const trecho = "pela indicação da nossa obstetra";
    const com = (valor: string) =>
      verificarExtracao(
        { sugestoes: [{ campo: "A.como_chegou", valor, trecho }] },
        TRANSCRICAO,
        CAMPOS,
      ).sugestoes;
    expect(com("Indicação médica")[0]?.valor).toBe("indicacao_medica");
    expect(com("indicacao_medica")[0]?.valor).toBe("indicacao_medica");
    expect(com("indicação do pediatra")).toEqual([]);
  });

  it("uma sugestão por campo: fica a primeira que conferir", () => {
    const r = verificarExtracao(
      {
        sugestoes: [
          {
            campo: "C.sexo_do_bebe",
            valor: "Menina",
            trecho: "Sabemos, é uma menina",
          },
          {
            campo: "C.sexo_do_bebe",
            valor: "Feminino",
            trecho: "Sabemos, é uma menina",
          },
        ],
      },
      TRANSCRICAO,
      CAMPOS,
    );
    expect(r.sugestoes).toHaveLength(1);
    expect(r.sugestoes[0]?.valor).toBe("Menina");
    expect(r.descartadas).toBe(1);
  });

  it("saída fora do formato não vira nada", () => {
    for (const saida of [
      null,
      "texto",
      {},
      { sugestoes: "x" },
      { sugestoes: [{ campo: 1 }] },
    ]) {
      expect(verificarExtracao(saida, TRANSCRICAO, CAMPOS)).toEqual({
        sugestoes: [],
        descartadas: 0,
      });
    }
  });
});

describe("pedido à IA e exibição", () => {
  it("o esquema da saída só deixa os campos permitidos", () => {
    const esquema = esquemaJsonExtracao(CAMPOS);
    expect(esquema.properties.sugestoes.items.properties.campo.enum).toEqual([
      "C.sexo_do_bebe",
      "B.data_provavel_do_parto",
      "A.como_chegou",
    ]);
    expect(esquema.additionalProperties).toBe(false);
    expect(esquema.properties.sugestoes.items.additionalProperties).toBe(false);
  });

  it("a instrução leva rótulo, formato da data e opções do instrumento", () => {
    const texto = instrucaoDosCampos(CAMPOS);
    expect(texto).toContain("C.sexo_do_bebe: Sexo do bebê");
    expect(texto).toContain("AAAA-MM-DD");
    expect(texto).toContain("indicacao_medica (Indicação médica)");
  });

  it("mostra a data em dd/mm/aaaa e a opção pelo rótulo", () => {
    expect(exibicaoDaSugestao("2027-03-15", CAMPOS[1])).toBe("15/03/2027");
    expect(exibicaoDaSugestao("indicacao_medica", CAMPOS[2])).toBe(
      "Indicação médica",
    );
    expect(exibicaoDaSugestao("Menina", CAMPOS[0])).toBe("Menina");
    expect(exibicaoDaSugestao("Menina", undefined)).toBe("Menina");
  });
});
