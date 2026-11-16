import { describe, expect, it } from "vitest";
import {
  lerValor,
  type RespostasFormulario,
} from "@/lib/instrumentos/respostas";
import { lerDefinicao } from "@/lib/instrumentos/schema";
import doc1 from "../../../../supabase/dados/instrumentos/doc1.json";
import { preencherConfirmadas } from "./preencher-confirmadas";

/**
 * O que foi confirmado na conversa de orientação preenche o DOC 1 quando a
 * entrevista abre (R6c, PRD 6.3), sem nunca sobrescrever resposta.
 */

const DEFINICAO = lerDefinicao(doc1);
const VAZIAS: RespostasFormulario = { blocos: {}, por_bebe: {} };

const confirmada = (campo: string, valor: string, id = campo) => ({
  id,
  campo,
  valor,
});

describe("preencherConfirmadas", () => {
  it("preenche os campos vazios e devolve o que gravar pelo caminho de quem digita", () => {
    const { respostas, gravar } = preencherConfirmadas(DEFINICAO, VAZIAS, [
      confirmada("C.sexo_do_bebe", "Menina"),
      confirmada("B.data_provavel_do_parto", "2027-03-15"),
    ]);
    expect(lerValor(respostas, { bloco: "C", campo: "sexo_do_bebe" })).toBe(
      "Menina",
    );
    expect(
      gravar.map((g) => [`${g.endereco.bloco}.${g.endereco.campo}`, g.valor]),
    ).toEqual([
      ["C.sexo_do_bebe", "Menina"],
      ["B.data_provavel_do_parto", "2027-03-15"],
    ]);
  });

  it("nunca sobrescreve resposta que já existe, nem a do aparelho", () => {
    const comResposta: RespostasFormulario = {
      blocos: { C: { sexo_do_bebe: "Menino" } },
      por_bebe: {},
    };
    const { respostas, gravar } = preencherConfirmadas(DEFINICAO, comResposta, [
      confirmada("C.sexo_do_bebe", "Menina"),
    ]);
    expect(lerValor(respostas, { bloco: "C", campo: "sexo_do_bebe" })).toBe(
      "Menino",
    );
    expect(gravar).toEqual([]);
  });

  it("ignora campo que não existe no DOC 1 e endereço mal formado", () => {
    const { gravar } = preencherConfirmadas(DEFINICAO, VAZIAS, [
      confirmada("Z.campo_que_nao_existe", "x"),
      confirmada("sem_ponto", "x"),
      confirmada("C.nome_do_bebe", "Lia"),
    ]);
    expect(gravar).toHaveLength(1);
    expect(gravar[0]?.valor).toBe("Lia");
  });
});
