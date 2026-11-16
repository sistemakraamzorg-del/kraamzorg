import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import doc1 from "../../../supabase/dados/instrumentos/doc1.json";
import proposta from "../../../supabase/dados/instrumentos/doc1-v2-proposta.json";
import { lerDefinicao } from "./schema";

/**
 * [v4.8] K-32 (ações 41 e 42 da Revisão 2): a origem com obstetra, pediatra
 * e "outro" na entrevista pré-natal é campo do instrumento clínico. A
 * versão nova do DOC 1 entra só como proposta, desligada, até a aprovação
 * formal da coordenadora (PRD 9.1). A v1 não muda.
 */
const RAIZ = join(__dirname, "..", "..", "..");
const SQL = readFileSync(
  join(RAIZ, "supabase", "migrations", "0072b_origem_outro_nomes_clientes.sql"),
  "utf-8",
);

/** Valores das opções de um campo do JSON (o tipo do import não as garante). */
function valores(campo: unknown): string[] {
  return ((campo as { opcoes?: { valor: string }[] }).opcoes ?? []).map(
    (o) => o.valor,
  );
}

describe("proposta v2 do DOC 1 (origem separada)", () => {
  const v1 = lerDefinicao(doc1);
  const v2 = lerDefinicao(proposta);

  it("valida no esquema e é outra versão do mesmo instrumento", () => {
    expect(v2.codigo).toBe("DOC1_ENTREVISTA");
    expect(v2.versao).toBe("v2-2026-11");
    expect(v1.versao).toBe("v1-2026-09");
  });

  it("muda só o bloco A: obstetra e pediatra no lugar de indicação médica, e outro com texto livre", () => {
    expect(v2.blocos.slice(1)).toEqual(v1.blocos.slice(1));
    const [comoChegou, outro, ...resto] = proposta.blocos[0]!.campos;
    expect(resto).toEqual([]);
    expect(comoChegou!.id).toBe("como_chegou");
    expect(valores(comoChegou)).toEqual([
      "instagram",
      "indicacao_de_amigo",
      "indicacao_obstetra",
      "indicacao_pediatra",
      "presente",
      "outro",
    ]);
    expect(outro).toMatchObject({
      id: "como_chegou_outro",
      tipo: "texto",
      aparece_se: { campo: "A.como_chegou", operador: "=", valor: "outro" },
    });
  });

  it("a v1 em uso continua com a origem de antes", () => {
    expect(valores(doc1.blocos[0]!.campos[0])).toEqual([
      "instagram",
      "indicacao_de_amigo",
      "indicacao_medica",
      "presente",
    ]);
  });

  it("não tem travessão, meia-risca nem os termos proibidos", () => {
    const texto = JSON.stringify(proposta);
    expect(texto).not.toMatch(new RegExp("[\\u2014\\u2013]"));
    expect(texto.toLowerCase()).not.toMatch(/mãezinha|mamãe|papai/);
  });

  it("a 0072b carrega a proposta igual ao JSON, desligada e sem aprovar", () => {
    const blocos = [
      ...SQL.matchAll(
        /values \('(\w+)', '([\w-]+)', \$instrumento\$([\s\S]*?)\$instrumento\$::jsonb, (\w+)\)\non conflict \(codigo, versao\) do nothing;/g,
      ),
    ];
    expect(blocos.map((m) => [m[1], m[2], m[4]])).toEqual([
      ["DOC1_ENTREVISTA", "v2-2026-11", "false"],
    ]);
    expect(JSON.parse(blocos[0]![3]!)).toEqual(proposta);
    expect(SQL).not.toMatch(
      /aprovado_por\s*=|aprovado_em\s*=|vigente\s*=\s*true/,
    );
    expect(SQL).not.toMatch(/update\s+public\.instrumento/i);
  });
});
