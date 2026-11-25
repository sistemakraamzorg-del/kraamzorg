import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CampoExtracao } from "@/lib/dados/tipos-transcricao";
import {
  esquemaJsonExtracao,
  instrucaoDosCampos,
  verificarExtracao,
  type ExtracaoVerificada,
} from "./extracao";
import { verificarSaidaIa, type ResumoVerificado } from "./resumo";
import {
  chamarClaude,
  clienteClaude,
  MODELO_CLAUDE,
  textoDaResposta,
} from "@/lib/integracoes/claude";

/**
 * Resumo estruturado da sessão de venda por IA (P29 item 3), pelo Claude.
 * Só no servidor: a chave nunca chega ao navegador. Desligado quando falta
 * ANTHROPIC_API_KEY, e a tela diz isso com calma: a pessoa escreve o resumo
 * à mão e ele fica guardado do mesmo jeito. O prompt mora em
 * src/modules/crm/prompts/resumo-sessao.md (mudança de texto passa pela
 * mesma aprovação dos textos da Isadora).
 *
 * Nada da transcrição vai para log: em qualquer falha, só o motivo volta.
 */

const CAMINHO_PROMPT = path.join(
  process.cwd(),
  "src",
  "modules",
  "crm",
  "prompts",
  "resumo-sessao.md",
);

export function resumoIaLigado(): boolean {
  return clienteClaude() !== null;
}

export type ResultadoResumoIa =
  | ({ ok: true; modelo: string } & ResumoVerificado)
  | { ok: false; motivo: "desligado" | "falhou" | "sem_transcricao" };

const ITEM_RESUMO = {
  type: "object",
  properties: { texto: { type: "string" }, trecho: { type: "string" } },
  required: ["texto", "trecho"],
  additionalProperties: false,
} as const;

const ESQUEMA_RESUMO = {
  type: "object",
  properties: {
    duvidas: { type: "array", items: ITEM_RESUMO },
    objecoes: { type: "array", items: ITEM_RESUMO },
    plano_interesse: { anyOf: [ITEM_RESUMO, { type: "null" }] },
    proximos_passos: { type: "array", items: ITEM_RESUMO },
  },
  required: ["duvidas", "objecoes", "plano_interesse", "proximos_passos"],
  additionalProperties: false,
} as const;

/**
 * Uma chamada ao Claude com saída presa ao esquema. Devolve o JSON já lido,
 * ou null em qualquer falha: nada da transcrição vai para log.
 */
async function pedirJson(
  prompt: string,
  conteudo: string,
  esquema: Record<string, unknown>,
  fetchImpl?: typeof fetch,
): Promise<unknown> {
  const cliente = clienteClaude(fetchImpl);
  if (!cliente) return null;
  try {
    const resposta = await chamarClaude(cliente, {
      system: prompt,
      messages: [{ role: "user", content: conteudo }],
      output_config: { format: { type: "json_schema", schema: esquema } },
    });
    if (!resposta || resposta.stop_reason === "max_tokens") return null;
    const texto = textoDaResposta(resposta.content);
    return texto ? (JSON.parse(texto) as unknown) : null;
  } catch {
    return null;
  }
}

export async function gerarResumoIa(
  transcricao: string,
  fetchImpl?: typeof fetch,
  lerPrompt: () => Promise<string> = () => readFile(CAMINHO_PROMPT, "utf8"),
): Promise<ResultadoResumoIa> {
  if (!resumoIaLigado()) return { ok: false, motivo: "desligado" };
  if (!transcricao.trim()) return { ok: false, motivo: "sem_transcricao" };

  let prompt: string;
  try {
    prompt = await lerPrompt();
  } catch {
    return { ok: false, motivo: "falhou" };
  }
  const saida = await pedirJson(prompt, transcricao, ESQUEMA_RESUMO, fetchImpl);
  if (saida === null) return { ok: false, motivo: "falhou" };
  return {
    ok: true,
    modelo: MODELO_CLAUDE,
    ...verificarSaidaIa(saida, transcricao),
  };
}

// --- Extração de dados da transcrição (R6, ações 16 e 17; PRD 6.3, D-30) ------

const CAMINHO_PROMPT_EXTRACAO = path.join(
  process.cwd(),
  "src",
  "modules",
  "crm",
  "prompts",
  "extracao-transcricao.md",
);

/**
 * A extração usa a mesma chave do Claude. Ter a chave não basta: o envio da
 * transcrição só acontece com parametro.transcricao_extracao_ativa ligado
 * (L-06), o que a ação confere antes de chamar aqui.
 */
export function extracaoIaLigada(): boolean {
  return clienteClaude() !== null;
}

export type ResultadoExtracaoIa =
  | ({ ok: true; modelo: string } & ExtracaoVerificada)
  | { ok: false; motivo: "desligado" | "falhou" | "sem_transcricao" };

/**
 * Pede à IA os dados que a transcrição traz para os campos permitidos, com
 * saída estruturada (json_schema) e validada por zod (extracao.ts). O que
 * volta é só sugestão: nada aqui grava em lugar nenhum.
 */
export async function extrairDadosIa(
  transcricao: string,
  campos: CampoExtracao[],
  fetchImpl?: typeof fetch,
  lerPrompt: () => Promise<string> = () =>
    readFile(CAMINHO_PROMPT_EXTRACAO, "utf8"),
): Promise<ResultadoExtracaoIa> {
  if (!extracaoIaLigada() || campos.length === 0) {
    return { ok: false, motivo: "desligado" };
  }
  if (!transcricao.trim()) return { ok: false, motivo: "sem_transcricao" };

  let prompt: string;
  try {
    prompt = `${await lerPrompt()}\n\n${instrucaoDosCampos(campos)}`;
  } catch {
    return { ok: false, motivo: "falhou" };
  }
  const saida = await pedirJson(
    prompt,
    transcricao,
    esquemaJsonExtracao(campos),
    fetchImpl,
  );
  if (saida === null) return { ok: false, motivo: "falhou" };
  return {
    ok: true,
    modelo: MODELO_CLAUDE,
    ...verificarExtracao(saida, transcricao, campos),
  };
}
