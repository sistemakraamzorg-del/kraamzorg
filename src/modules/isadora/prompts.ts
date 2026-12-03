import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { extrairPrompt, VARIAVEIS_PROMPT_ISADORA } from "./regras";

/**
 * [v4.9] Textos da Isadora e dos classificadores: moram em `n8n/prompts/*.md`
 * (entre `=== INÍCIO DO PROMPT ===` e `=== FIM DO PROMPT ===`) e mudam só com a
 * aprovação do Leonardo (CLAUDE.md). O motor nativo lê o mesmo arquivo que o n8n.
 *
 * No deploy, a pasta precisa ir junto da função (`outputFileTracingIncludes` no
 * next.config): sem ela a leitura falha e a execução cai em "IA fora do ar".
 */

const PADRAO_VARIAVEL = /\{\{\s*([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*)\s*\}\}/g;

const cache = new Map<string, string>();

export function pastaDosPrompts(): string {
  return path.join(process.cwd(), "n8n", "prompts");
}

export function lerPrompt(arquivo: string): string {
  const guardado = cache.get(arquivo);
  if (guardado !== undefined) return guardado;
  const caminho = path.join(pastaDosPrompts(), arquivo);
  const texto = extrairPrompt(readFileSync(caminho, "utf8"), caminho) as string;
  cache.set(arquivo, texto);
  return texto;
}

/** Troca `{{variavel}}` pelo valor, numa passada só (o valor nunca é reexpandido). */
export function preencherPrompt(
  texto: string,
  valores: Record<string, string>,
): string {
  return texto.replace(PADRAO_VARIAVEL, (_inteiro, nome: string) => {
    const valor = valores[nome];
    if (valor === undefined) {
      throw new Error(`o prompt usa a variável ${nome} sem valor`);
    }
    return valor;
  });
}

/**
 * Prompt de sistema da Isadora, igual em toda mensagem (precisa ser, para o cache
 * de prompt valer). As variáveis `{{ficha}}`, `{{data_hora}}`, `{{planos}}` e as
 * outras mudam a cada mensagem, então não entram aqui: cada uma vira uma remissão
 * ao bloco de contexto, que vai depois do ponto de cache (`contextoDaConversa`).
 */
export function promptDeSistemaDaIsadora(remissao: string): string {
  const bruto = lerPrompt("isadora-system.md");
  // `remissao` vem de parametro.agente_textos_motor.contexto_remissao ({variavel}).
  return bruto.replace(PADRAO_VARIAVEL, (_inteiro, nome: string) =>
    remissao.replaceAll("{variavel}", nome),
  );
}

/** Variáveis que o bloco de contexto leva, na ordem do prompt. */
export const CAMPOS_DO_CONTEXTO: readonly string[] = VARIAVEIS_PROMPT_ISADORA;

/** Bloco de contexto da mensagem (depois do ponto de cache): um campo por linha. */
export function contextoDaConversa(
  campos: Record<string, string>,
  titulo: string,
  extras: readonly string[] = [],
): string {
  const linhas = CAMPOS_DO_CONTEXTO.map((nome) => {
    const valor = campos[nome] ?? "";
    return valor.includes("\n") ? `${nome}:\n${valor}` : `${nome}: ${valor}`;
  });
  return [titulo, "", ...linhas, ...extras].join("\n");
}

const FUSO_DA_KRAAMZORG = "America/Sao_Paulo";

/**
 * Duas linhas de tempo para o bloco de contexto, calculadas do `em` do histórico em
 * horário de Brasília (o servidor roda em UTC): quando foi a última fala da Isadora e
 * se esta é a primeira mensagem do dia. Sem `em` legível, nenhuma linha.
 */
export function linhasDeTempo(mensagens: readonly unknown[], agora: Date): string[] {
  const dia = (d: Date) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_DA_KRAAMZORG, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const hora = (d: Date) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO_DA_KRAAMZORG, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  const instantes = mensagens.flatMap((m) => {
    const dados = m as { de?: unknown; em?: unknown } | null;
    const data = typeof dados?.em === "string" ? new Date(dados.em) : null;
    return data && !Number.isNaN(data.getTime()) ? [{ de: dados?.de, data }] : [];
  });
  if (instantes.length === 0) return [];
  const hoje = dia(agora);
  const ontem = dia(new Date(agora.getTime() - 86_400_000));
  const ultima = [...instantes].reverse().find((i) => i.de === "isadora");
  let ultimaTexto = "nenhuma";
  if (ultima) {
    const dataDaUltima = dia(ultima.data);
    const quando = dataDaUltima === hoje ? "hoje" : dataDaUltima === ontem ? "ontem" : dataDaUltima;
    ultimaTexto = `${quando} ${hora(ultima.data)}`;
  }
  const primeiraDeHoje = !instantes.some((i) => dia(i.data) === hoje);
  return [
    `ultima_fala_da_isadora: ${ultimaTexto}`,
    `primeira_mensagem_de_hoje: ${primeiraDeHoje ? "sim" : "não"}`,
  ];
}

export interface ItemDaBase {
  tipo: string;
  titulo: string;
  texto: string;
  pagina_pdf?: number | null;
}

/** Base de conhecimento no prompt, na ordem que o banco devolve (parte do prefixo do cache). */
export function baseDeConhecimentoEmTexto(
  itens: readonly ItemDaBase[],
): string {
  if (itens.length === 0) return "";
  const blocos = itens.map((item) => {
    const pagina = item.pagina_pdf
      ? ` (página ${item.pagina_pdf} da apresentação)`
      : "";
    return `## ${item.titulo} [${item.tipo}]${pagina}\n${item.texto}`;
  });
  return ["# Base de conhecimento aprovada da Kraamzorg", "", ...blocos].join(
    "\n\n",
  );
}

/** Só para teste: esquece o que foi lido. */
export function esquecerPrompts(): void {
  cache.clear();
}
