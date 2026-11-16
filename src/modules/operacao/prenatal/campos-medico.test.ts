import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { DefinicaoInstrumento } from "@/lib/instrumentos/schema";
import { camposDeMedico } from "./campos-medico";

const doc1 = JSON.parse(
  readFileSync(
    resolve(__dirname, "../../../../supabase/dados/instrumentos/doc1.json"),
    "utf8",
  ),
) as DefinicaoInstrumento;

describe("campos de médico da entrevista pré-natal (0064)", () => {
  it("acha o nome do obstetra e do pediatra no DOC 1, com o telefone irmão", () => {
    expect(camposDeMedico(doc1)).toEqual({
      "H.nome_do_obstetra": {
        especialidade: "obstetra",
        campoTelefone: "telefone_do_obstetra",
      },
      "H.nome_do_pediatra": {
        especialidade: "pediatra",
        campoTelefone: "telefone_do_pediatra",
      },
    });
  });
});
