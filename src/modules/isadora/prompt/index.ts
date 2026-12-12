import { readFileSync } from "node:fs";
import path from "node:path";
import { camposDoPrompt } from "../../../../n8n/src/code/contexto-agente.js";
import { extrairPrompt } from "../../../../n8n/src/lib/prompts.mjs";

/**
 * [v4.9] Carregador dos prompts da Isadora para o motor nativo (PRD 11.15).
 * Os textos moram em `n8n/prompts/*.md` (o motor legado lê os mesmos arquivos).
 * Aqui só se separa o que é estável (vai em cache como `system`) do que muda a
 * cada mensagem (vai numa mensagem de contexto) e se lê o esquema de saída
 * estruturada de cada prompt auxiliar. Nenhum texto da Isadora mora neste
 * arquivo.
 */

/** Linha que divide o prompt de sistema em parte estável e modelo de contexto. */
export const SEPARADOR_CONTEXTO = "=== CONTEXTO DA CONVERSA ===";

const DIRETORIO_PADRAO = path.join(process.cwd(), "n8n", "prompts");

export type PromptAuxiliar =
  | "classificar-mensagem"
  | "classificar-pedido"
  | "reescrever-resposta"
  | "isadora-followup"
  | "classificar-etapa";

function ler(nome: string, diretorio: string): string {
  return readFileSync(path.join(diretorio, `${nome}.md`), "utf8");
}

export interface PromptDeSistema {
  /** Texto sem nenhuma variável: byte a byte igual em toda conversa. */
  estavel: string;
  /** Modelo do contexto, com `{{variaveis}}`, para `renderizarContexto`. */
  modeloContexto: string;
}

export function dividirPromptDeSistema(conteudo: string): PromptDeSistema {
  const completo: string = extrairPrompt(conteudo, "isadora-system.md");
  const linhas: string[] = completo.split("\n");
  const indice = linhas.findIndex((linha) => linha.trim() === SEPARADOR_CONTEXTO);
  if (indice === -1) {
    throw new Error(`isadora-system.md sem a linha "${SEPARADOR_CONTEXTO}"`);
  }
  const estavel = linhas.slice(0, indice).join("\n").trim();
  const modeloContexto = linhas
    .slice(indice + 1)
    .join("\n")
    .trim();
  // Qualquer variável acima da linha de contexto invalidaria o cache a cada
  // conversa (e jogaria dado de família no prefixo estável).
  if (estavel.includes("{{")) {
    throw new Error("a parte estável do prompt da Isadora tem variável {{...}}");
  }
  return { estavel, modeloContexto };
}

export function carregarPromptDeSistema(
  diretorio: string = DIRETORIO_PADRAO,
): PromptDeSistema {
  return dividirPromptDeSistema(ler("isadora-system", diretorio));
}

/**
 * Preenche o modelo do contexto com a saída de `agente.ficha_para_agente`
 * (mesmos campos de `camposDoPrompt`, o que o n8n usava). A mensagem resultante
 * vai como a primeira do turno, antes do histórico.
 */
export function renderizarContexto(
  modeloContexto: string,
  ficha: unknown,
  modo: string,
): string {
  return preencherPrompt(
    modeloContexto,
    camposDoPrompt(ficha, modo) as Record<string, string>,
  );
}

/** Texto de um prompt auxiliar, com `{{variaveis}}` ainda no lugar. */
export function carregarPromptAuxiliar(
  nome: PromptAuxiliar,
  diretorio: string = DIRETORIO_PADRAO,
): string {
  return extrairPrompt(ler(nome, diretorio), `${nome}.md`);
}

/** Troca `{{variavel}}` por valores. Variável sem valor é erro, não texto vazio. */
export function preencherPrompt(
  texto: string,
  valores: Record<string, string>,
): string {
  return texto.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_trecho, nome: string) => {
    const valor = valores[nome];
    if (valor === undefined) throw new Error(`variável "${nome}" sem valor`);
    return valor;
  });
}

export type EsquemaJson = {
  type: "object";
  properties: Record<string, unknown>;
  required: string[];
  additionalProperties: false;
};

/**
 * Esquema da saída estruturada (`output_config.format.schema`), lido do
 * primeiro bloco `json` da seção "Esquema de saída" do próprio arquivo do
 * prompt: o texto documentado e o enviado ao modelo são a mesma coisa.
 */
export function esquemaDeSaida(
  nome: PromptAuxiliar,
  diretorio: string = DIRETORIO_PADRAO,
): EsquemaJson {
  const conteudo = ler(nome, diretorio);
  const secao = conteudo.split(/^## Esquema de saída\s*$/m)[1];
  const bloco = secao?.match(/```json\n([\s\S]*?)\n```/);
  if (!bloco?.[1]) throw new Error(`${nome}.md sem bloco json em "Esquema de saída"`);
  return JSON.parse(bloco[1]) as EsquemaJson;
}
