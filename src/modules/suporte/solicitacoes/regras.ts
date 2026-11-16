import type { Papel } from "@/lib/auth/papeis";
import {
  ErroSolicitacao,
  type EstadoSolicitacao,
  type LimitesSolicitacao,
} from "./tipos";

/**
 * Regras da caixa de solicitações (PRD 12 e T-21). O banco é a defesa
 * (migration 0089); a demonstração usa estas funções para se comportar do
 * mesmo jeito, e a tela usa para saber o que oferecer.
 */

/** Quem usa a caixa: todos os papéis da equipe (enfermeira e contadora entram pelo perfil e pela aba Mais). */
export const PAPEIS_DA_CAIXA: readonly Papel[] = [
  "comercial",
  "financeiro",
  "marketing",
  "coordenacao",
  "diretoria",
  "enfermeira",
  "contadora",
];

export function usaACaixa(papeis: readonly Papel[]): boolean {
  return papeis.some((p) => PAPEIS_DA_CAIXA.includes(p));
}

/** Diretoria e coordenação leem as solicitações de todos. */
export function veTodas(papeis: readonly Papel[]): boolean {
  return papeis.includes("diretoria") || papeis.includes("coordenacao");
}

/** Só a diretoria muda o estado para qualquer valor (a Drop atende como diretoria). */
export function ehQuemAtende(papeis: readonly Papel[]): boolean {
  return papeis.includes("diretoria");
}

export function podeVer(
  papeis: readonly Papel[],
  usuarioId: string,
  abertaPor: string,
): boolean {
  return veTodas(papeis) || abertaPor === usuarioId;
}

/**
 * Mudança de estado: a diretoria vai a qualquer valor; quem abriu só reabre a
 * resolvida. Devolve `igual` quando não há o que gravar.
 */
export function decidirMudanca(entrada: {
  papeis: readonly Papel[];
  usuarioId: string;
  abertaPor: string;
  de: EstadoSolicitacao;
  para: EstadoSolicitacao;
}): "mudar" | "igual" {
  const reabre =
    entrada.abertaPor === entrada.usuarioId &&
    entrada.de === "resolvida" &&
    entrada.para === "aberta";
  if (!ehQuemAtende(entrada.papeis) && !reabre) {
    throw new ErroSolicitacao("sem_permissao");
  }
  return entrada.de === entrada.para ? "igual" : "mudar";
}

/**
 * Para quem vai o aviso: o outro lado de quem agiu. Quem não abriu avisa quem
 * abriu; quem abriu avisa quem respondeu por último ou, se ninguém
 * respondeu, a diretoria.
 */
export function destinoDoAviso(entrada: {
  autor: string;
  abertaPor: string;
  respondidaPor: string | null;
}): { usuarioId: string } | { papel: "diretoria" } {
  if (entrada.autor !== entrada.abertaPor)
    return { usuarioId: entrada.abertaPor };
  if (entrada.respondidaPor && entrada.respondidaPor !== entrada.abertaPor)
    return { usuarioId: entrada.respondidaPor };
  return { papel: "diretoria" };
}

/** Texto livre: sem espaços nas pontas, nem vazio nem acima do limite. */
export function validarTexto(
  texto: string,
  max: number,
  codigo: "titulo" | "descricao" | "comentario",
): string {
  const limpo = texto.trim();
  if (limpo === "") throw new ErroSolicitacao(`${codigo}_vazio`);
  if (limpo.length > max) throw new ErroSolicitacao(`${codigo}_grande`);
  return limpo;
}

/** A tela de origem é um caminho do próprio sistema: uma barra só no começo. */
export function validarTela(
  tela: string | null,
  limites: LimitesSolicitacao,
): string | null {
  const limpa = tela?.trim() || null;
  if (limpa === null) return null;
  if (
    !limpa.startsWith("/") ||
    limpa.startsWith("//") ||
    limpa.length > limites.telaMax
  ) {
    throw new ErroSolicitacao("tela_invalida");
  }
  return limpa;
}
