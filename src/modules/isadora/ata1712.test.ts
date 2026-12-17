// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validarResposta } from "../../../n8n/src/code/validar-resposta.js";
import { intercorrencia } from "./ata1712";
import { promptDeSistemaDaIsadora } from "./prompts";
import { CONFIG } from "./testes/duble";

// Ata 17/12 no caminho real: o motor nativo lê n8n/prompts/isadora-system.md.
const sistema = promptDeSistemaDaIsadora(CONFIG.textos.contextoRemissao);
const TEXTO = intercorrencia("pergunta", false, true).texto!;

function listasDoSeed() {
  const sql = readFileSync(path.join(process.cwd(), "supabase", "seed.sql"), "utf8");
  const bloco = sql.split("('validador_listas',")[1]!.split("}',")[0] + "}'";
  return JSON.parse([...bloco.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]!.replaceAll("''", "'")).join(""));
}

describe("ata 17/12 no prompt da Isadora", () => {
  it("4: pergunta sobre intercorrência recebe o texto exato, sem 'com urgência'", () => {
    expect(sistema).toContain(TEXTO);
    expect(TEXTO).not.toMatch(/urg[eê]ncia/i);
    expect(sistema).not.toContain("exige transferir_para_equipe com motivo outro para avaliação humana");
    expect(sistema).toMatch(/mera menção[^\n]*segue[^\n]*sem pausa/i);
  });

  it("4: o validador da resposta não barra nem altera o texto exato", () => {
    const r = validarResposta(TEXTO, { listas: listasDoSeed() });
    expect(r.violacoes).toEqual([]);
    expect(r.texto).toBe(TEXTO);
  });

  it("6: comemoração de quem não é a gestante (marido, avó, amiga)", () => {
    expect(sistema).toContain(
      "Comemore com o marido pelo filho ou filha, com a avó pelo neto ou neta e com a amiga diga “que legal”.",
    );
  });
});
