import { normalizarTexto } from "../../../../n8n/src/code/normalizar-texto.js";
import type { Estado } from "./tipos";
import { texto } from "./tipos";

/**
 * [R7 proativos] Conferências do treinamento v4 (capítulo 9) que o validador
 * das respostas não faz. Só regras de forma; as listas de palavras evitadas
 * ("aguardo seu contato" entre elas) moram em `parametro.validador_listas`.
 *
 * - Depoimento da prova social: aprovado palavra por palavra, então a
 *   mensagem leva o texto exato, sem o modelo mudar nem cortar.
 * - Disponibilidade (D+7, chaves cadencia_a_d7 e cadencia_a_d7_sem_dpp): nunca número de vagas,
 *   nem "últimas vagas". Fora do D+7 "abriu uma vaga na quinta às 19h" é legítimo.
 */

function base(valor: string): string {
  return normalizarTexto(valor)
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Chaves de texto que falam de disponibilidade (D+7): só nelas a regra de vagas vale. */
const CHAVES_DE_DISPONIBILIDADE = new Set(["cadencia_a_d7", "cadencia_a_d7_sem_dpp"]);

function escapar(termo: string): string {
  return termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Número ou termo de quantidade/escassez colado em "vaga(s)", ou "vaga(s)" seguida de número. Os termos
 * moram em `parametro.validador_listas.termos_quantidade_vagas`; sem a lista só o dígito é conferido.
 */
export function citaNumeroDeVagas(mensagem: string, termos: readonly string[] = []): boolean {
  const palavras = termos.map((t) => escapar(base(t))).filter((t) => t !== "");
  const quantidade = ["\\d+", ...palavras].join("|");
  return new RegExp(`\\b(${quantidade})\\s+vagas?\\b|\\bvagas?\\b.{0,30}\\b\\d+\\b`).test(base(mensagem));
}

/** Motivo de reprovação, ou nulo se o texto passa. */
export function conferirTextoProativo(mensagem: string, item: Estado, listas: Estado = {}): string | null {
  if (CHAVES_DE_DISPONIBILIDADE.has(texto(item.chave_texto))) {
    const termos = Array.isArray(listas.termos_quantidade_vagas) ? listas.termos_quantidade_vagas.map(texto) : [];
    if (citaNumeroDeVagas(mensagem, termos)) return "cita_numero_de_vagas";
  }
  const depoimento = texto(item.depoimento).trim();
  if (item.prova_social === true) {
    if (depoimento === "") return "prova_social_sem_depoimento";
    if (!base(mensagem).includes(base(depoimento))) return "depoimento_alterado";
  }
  return null;
}
