import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import doc2 from "../../../supabase/dados/instrumentos/doc2.json";
import doc2Secoes from "../../../supabase/dados/instrumentos/doc2-secoes.json";
import { lerDefinicao } from "./schema";

/**
 * Reunião de 15/10: a 0052 só acrescenta as seções da ficha ao DOC 2. O
 * arranjo é o do JSON que a Edilaine valida, e nenhum campo muda.
 */
const SQL = readFileSync(
  join(
    __dirname,
    "..",
    "..",
    "..",
    "supabase",
    "migrations",
    "0052_ficha_visita_evolucao_final.sql",
  ),
  "utf-8",
);

describe("0052: seções da ficha de visita", () => {
  it("o SQL carrega exatamente as seções de doc2-secoes.json", () => {
    const bloco = /\$secoes\$([\s\S]*?)\$secoes\$/.exec(SQL);
    expect(JSON.parse(bloco![1]!)).toEqual(doc2Secoes.secoes);
  });

  it("só acrescenta a chave secoes, em definição com blocos e sem seções", () => {
    expect(SQL).toMatch(/definicao \|\| pg_catalog\.jsonb_build_object\('secoes'/);
    expect(SQL).toMatch(/not \(i\.definicao \? 'secoes'\)/);
  });

  it("o DOC 2 com as seções é uma definição válida e cada bloco cai numa seção só", () => {
    const definicao = lerDefinicao({ ...doc2, secoes: doc2Secoes.secoes });
    const arranjados = doc2Secoes.secoes.flatMap((s) => s.blocos).sort();
    expect(arranjados).toEqual(definicao.blocos.map((b) => b.id).sort());
  });
});
