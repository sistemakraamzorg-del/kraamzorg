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

/**
 * Resumo estruturado da sessão de venda por IA (P29 item 3). Só no
 * servidor: a chave da OpenAI nunca chega ao navegador. Desligado quando
 * falta a chave (OPENAI_API_KEY) ou o modelo (OPENAI_MODELO_RESUMO), e a
 * tela diz isso com calma: a pessoa escreve o resumo à mão e ele fica
 * guardado do mesmo jeito. O prompt mora em
 * src/modules/crm/prompts/resumo-sessao.md (mudança de texto passa pela
 * mesma aprovação dos textos da Isadora).
 *
 * Nada da transcrição vai para log: em qualquer falha, só o motivo volta.
 */

const URL_OPENAI = "https://api.openai.com/v1/chat/completions";
const CAMINHO_PROMPT = path.join(
  process.cwd(),
  "src",
  "modules",
  "crm",
  "prompts",
  "resumo-sessao.md",
);

export interface ConfiguracaoResumoIa {
  chave: string;
  modelo: string;
}

export function configuracaoResumoIa(): ConfiguracaoResumoIa | null {
  const chave = process.env.OPENAI_API_KEY?.trim();
  const modelo = process.env.OPENAI_MODELO_RESUMO?.trim();
  return chave && modelo ? { chave, modelo } : null;
}

export function resumoIaLigado(): boolean {
  return configuracaoResumoIa() !== null;
}

export type ResultadoResumoIa =
  | ({ ok: true; modelo: string } & ResumoVerificado)
  | { ok: false; motivo: "desligado" | "falhou" | "sem_transcricao" };

interface RespostaChat {
  choices?: { message?: { content?: string | null } }[];
}

/**
 * Uma chamada ao chat da OpenAI com saída em JSON. `formato` é o
 * response_format (json_object no resumo, json_schema na extração). Devolve
 * o JSON já lido, ou null em qualquer falha: nada da transcrição vai para log.
 */
async function pedirJson(
  configuracao: ConfiguracaoResumoIa,
  prompt: string,
  conteudo: string,
  formato: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  try {
    const resposta = await fetchImpl(URL_OPENAI, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${configuracao.chave}`,
      },
      body: JSON.stringify({
        model: configuracao.modelo,
        response_format: formato,
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: conteudo },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
      cache: "no-store",
    });
    if (!resposta.ok) return null;
    const corpo = (await resposta.json()) as RespostaChat;
    const texto = corpo.choices?.[0]?.message?.content;
    return texto ? (JSON.parse(texto) as unknown) : null;
  } catch {
    return null;
  }
}

export async function gerarResumoIa(
  transcricao: string,
  fetchImpl: typeof fetch = fetch,
  lerPrompt: () => Promise<string> = () => readFile(CAMINHO_PROMPT, "utf8"),
): Promise<ResultadoResumoIa> {
  const configuracao = configuracaoResumoIa();
  if (!configuracao) return { ok: false, motivo: "desligado" };
  if (!transcricao.trim()) return { ok: false, motivo: "sem_transcricao" };

  let prompt: string;
  try {
    prompt = await lerPrompt();
  } catch {
    return { ok: false, motivo: "falhou" };
  }
  const saida = await pedirJson(
    configuracao,
    prompt,
    transcricao,
    { type: "json_object" },
    fetchImpl,
  );
  if (saida === null) return { ok: false, motivo: "falhou" };
  return {
    ok: true,
    modelo: configuracao.modelo,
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
 * Chave e modelo da extração só por variável de ambiente (OPENAI_API_KEY e
 * OPENAI_MODELO_EXTRACAO). Sem um dos dois, a extração fica desligada e a
 * tela diz o que falta. Ter a chave não basta: o envio da transcrição só
 * acontece com parametro.transcricao_extracao_ativa ligado (L-06), o que a
 * ação confere antes de chamar aqui.
 */
export function configuracaoExtracaoIa(): ConfiguracaoResumoIa | null {
  const chave = process.env.OPENAI_API_KEY?.trim();
  const modelo = process.env.OPENAI_MODELO_EXTRACAO?.trim();
  return chave && modelo ? { chave, modelo } : null;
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
  fetchImpl: typeof fetch = fetch,
  lerPrompt: () => Promise<string> = () =>
    readFile(CAMINHO_PROMPT_EXTRACAO, "utf8"),
): Promise<ResultadoExtracaoIa> {
  const configuracao = configuracaoExtracaoIa();
  if (!configuracao || campos.length === 0) {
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
    configuracao,
    prompt,
    transcricao,
    {
      type: "json_schema",
      json_schema: {
        name: "sugestoes_da_transcricao",
        strict: true,
        schema: esquemaJsonExtracao(campos),
      },
    },
    fetchImpl,
  );
  if (saida === null) return { ok: false, motivo: "falhou" };
  return {
    ok: true,
    modelo: configuracao.modelo,
    ...verificarExtracao(saida, transcricao, campos),
  };
}
