/**
 * Quando a tela de conversas pode se atualizar sozinha (revisão 2, item 12).
 * O webhook da Isadora pausa, transfere e muda o estado por fora da tela, e
 * a lista não tem realtime: a tela pede o estado de novo a cada poucos
 * segundos. Puro, sem React, para o teste unitário ler direto.
 */

/** Intervalo entre uma atualização e a próxima, com a aba visível. */
export const INTERVALO_ATUALIZACAO_MS = 25_000;

/** Elemento que recebe digitação: enquanto houver, a tela não atualiza. */
export interface ElementoAtivo {
  tagName: string;
  isContentEditable: boolean;
}

/**
 * Atualiza só com a aba visível e sem ninguém digitando, para não apagar
 * o que a pessoa escreve numa resposta. Sem elemento em foco, pode atualizar.
 */
export function podeAtualizarAgora(
  visibilidade: DocumentVisibilityState,
  ativo: ElementoAtivo | null,
): boolean {
  if (visibilidade !== "visible") return false;
  if (!ativo) return true;
  const campoDeTexto =
    ativo.tagName === "TEXTAREA" || ativo.tagName === "INPUT";
  return !campoDeTexto && !ativo.isContentEditable;
}
