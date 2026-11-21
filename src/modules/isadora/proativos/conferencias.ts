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
 * - Disponibilidade (D+7): nunca número de vagas, nem "últimas vagas".
 */

function base(valor: string): string {
  return normalizarTexto(valor)
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Número, número por extenso ou "poucas/últimas" colado em "vaga(s)", ou "vaga(s)" seguida de número.
const CITA_NUMERO_DE_VAGAS =
  /\b(\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|poucas?|ultimas?)\s+vagas?\b|\bvagas?\b.{0,30}\b\d+\b/;

export function citaNumeroDeVagas(mensagem: string): boolean {
  return CITA_NUMERO_DE_VAGAS.test(base(mensagem));
}

/** Motivo de reprovação, ou nulo se o texto passa. */
export function conferirTextoProativo(mensagem: string, item: Estado): string | null {
  if (citaNumeroDeVagas(mensagem)) return "cita_numero_de_vagas";
  const depoimento = texto(item.depoimento).trim();
  if (item.prova_social === true) {
    if (depoimento === "") return "prova_social_sem_depoimento";
    if (!base(mensagem).includes(base(depoimento))) return "depoimento_alterado";
  }
  return null;
}
