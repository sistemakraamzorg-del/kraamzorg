// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validarResposta } from "../../../n8n/src/code/validar-resposta.js";
import { intercorrencia } from "./ata1712";
import { lerPrompt, promptDeSistemaDaIsadora } from "./prompts";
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

describe("ata 17/12, item 14: emoji e tópicos", () => {
  it("sem lista fixa de emoji, no máximo um por mensagem e nunca em assunto clínico, intercorrência ou luto", () => {
    expect(sistema).not.toContain("Emoji com parcimônia: 🤍, 😊 ou 👶");
    expect(sistema).toContain("Emoji não é obrigatório nem vem de uma lista fixa");
    expect(sistema).toMatch(/No máximo um por mensagem[^\n]*Nunca em mensagem sobre saúde, assunto clínico, intercorrência, perda ou luto/);
  });

  it("o retorno proativo também não fixa emoji", () => {
    expect(lerPrompt("isadora-followup.md")).not.toContain("(🤍 ou 😊)");
  });

  it("tópicos sem traço nem bolinha", () => {
    expect(sistema).toContain("sem traço, sem bolinha e sem número");
  });

  it("o envio não põe bolinha nos tópicos e tira a que o modelo escrever", async () => {
    const { formatarTopicos } = await import("../../../n8n/src/code/preparar-envio.js");
    expect(formatarTopicos("Os planos:\n• Essencial: 6 dias\n- Imersão: 6 dias")).toBe(
      "Os planos:\n\nEssencial: 6 dias\n\nImersão: 6 dias",
    );
  });
});

describe("cadências B e H (decisão Gabriel 17/12): a Isadora grava o que o banco precisa", () => {
  it("vai conversar com o parceiro: decisao_casal e nome_parceiro pela atualizar_ficha", async () => {
    const { DESCRICOES } = await import("../../../n8n/src/lib/descricoes-ferramentas.mjs");
    expect(DESCRICOES.atualizar_ficha).toMatch(/decisao_casal[^]*nome_parceiro[^]*nome_gestante/);
    expect(sistema).toContain("Registre com `atualizar_ficha` `decisao_casal` e, se ela disse o nome do parceiro, `nome_parceiro`");
  });

  it("presente: o nome da gestante vai em nome_gestante", () => {
    expect(sistema).toContain("no presente, vai em `nome_gestante`");
    expect(sistema).toContain("registre em `nome_gestante` com `atualizar_ficha`");
  });
});
