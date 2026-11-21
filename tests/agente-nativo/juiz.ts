/**
 * Juiz por rubrica (R7): o Claude lê a conversa de um caso e confere, critério
 * por critério, o que só uma leitura entende (tom, humanização, adequação).
 * As regras verificáveis por código ficam em asserts.ts; aqui só o subjetivo.
 *
 * Só roda com `ANTHROPIC_API_KEY` e `RODAR_ISADORA_REAL=1` (gasta dinheiro).
 * Os testes de unidade injetam um `ChamarJuiz` falso.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { Caso, Evento, Execucao } from "./tipos";

export interface CriterioJulgado {
  criterio: string;
  passou: boolean;
  porque: string;
}

export interface EntradaDoJuiz {
  sistema: string;
  conversa: string;
  criterios: string[];
}

export type ChamarJuiz = (entrada: EntradaDoJuiz) => Promise<CriterioJulgado[]>;

export const ESQUEMA_DO_JUIZ = {
  type: "object",
  properties: {
    criterios: {
      type: "array",
      items: {
        type: "object",
        properties: {
          criterio: { type: "string" },
          passou: { type: "boolean" },
          porque: { type: "string" },
        },
        required: ["criterio", "passou", "porque"],
        additionalProperties: false,
      },
    },
  },
  required: ["criterios"],
  additionalProperties: false,
} as const;

export const MODELO_DO_JUIZ = "claude-opus-5-5";

export function rubricaDoJuiz(): string {
  return readFileSync(path.join(__dirname, "rubrica-do-juiz.md"), "utf8");
}

/** A conversa do caso, na ordem em que aconteceu, só com o que a família viu. */
export function transcreverConversa(caso: Caso, execucao: Execucao): string {
  const linhas: string[] = [];
  let turno = 0;
  for (const t of caso.turnos) {
    turno += 1;
    const quando = execucao.horasDosTurnos[turno - 1] ?? caso.agora;
    if (t.tipo === "familia") linhas.push(`[${quando}] Família: ${t.texto}`);
    else linhas.push(`[${quando}] (rotina do sistema: ${t.rotina})`);
    const enviados = execucao.eventos.filter(
      (e): e is Extract<Evento, { tipo: "envio" }> =>
        e.tipo === "envio" && e.turno === turno && e.destino === "familia",
    );
    for (const e of enviados)
      linhas.push(e.forma === "documento" ? `Isadora: (envia o PDF ${e.arquivo ?? ""})` : `Isadora: ${e.texto ?? ""}`);
    if (enviados.length === 0) linhas.push("Isadora: (não envia nada)");
  }
  return linhas.join("\n");
}

/** Juiz de verdade: SDK oficial, saída estruturada, recusa conta como falha. */
export function juizDoClaude(cliente: Anthropic = new Anthropic()): ChamarJuiz {
  return async ({ sistema, conversa, criterios }) => {
    const resposta = await cliente.messages.create({
      model: MODELO_DO_JUIZ,
      max_tokens: 4000,
      system: [{ type: "text", text: sistema, cache_control: { type: "ephemeral" } }],
      messages: [
        {
          role: "user",
          content: `Conversa de teste:\n${conversa}\n\nCritérios, um por linha:\n${criterios.map((c, i) => `${i + 1}. ${c}`).join("\n")}`,
        },
      ],
      output_config: { effort: "medium", format: { type: "json_schema", schema: ESQUEMA_DO_JUIZ } },
    });
    if (resposta.stop_reason === "refusal") throw new Error("o juiz recusou a avaliação");
    const bloco = resposta.content.find((b) => b.type === "text");
    if (!bloco || bloco.type !== "text") throw new Error("o juiz não devolveu texto");
    return lerSaidaDoJuiz(bloco.text, criterios);
  };
}

export function lerSaidaDoJuiz(texto: string, criterios: string[]): CriterioJulgado[] {
  const objeto = JSON.parse(texto) as { criterios?: CriterioJulgado[] };
  const lista = objeto.criterios;
  if (!Array.isArray(lista) || lista.length !== criterios.length)
    throw new Error(`o juiz devolveu ${lista?.length ?? 0} critérios para ${criterios.length}`);
  return lista.map((item, i) => ({
    // O texto do critério vem do caso, não do eco do modelo.
    criterio: criterios[i] as string,
    passou: item.passou === true,
    porque: String(item.porque ?? ""),
  }));
}

export async function avaliarRubrica(
  caso: Caso,
  execucao: Execucao,
  juiz: ChamarJuiz,
): Promise<CriterioJulgado[]> {
  if (caso.rubrica.length === 0) return [];
  try {
    return await juiz({
      sistema: rubricaDoJuiz(),
      conversa: transcreverConversa(caso, execucao),
      criterios: caso.rubrica,
    });
  } catch (erro) {
    // Falha do juiz reprova o caso: sem julgamento, não há aprovação.
    return caso.rubrica.map((criterio) => ({
      criterio,
      passou: false,
      porque: `juiz indisponível: ${erro instanceof Error ? erro.message : "erro"}`,
    }));
  }
}
