import type { ClassificacaoContato } from "@/lib/dados/tipos";

/**
 * Coluna "Equipe e parceiros" do quadro 1 (PRD D-40). Não é estágio: lista as
 * conversas que a classificação diz que não são de família (0113 e 0114). A
 * lista de categorias é a mesma de `api.pipeline_equipe`; quem decide de
 * verdade é o banco.
 *
 * Sem `server-only`: o quadro, o cartão e a conversa usam no navegador.
 */

/** O que a equipe escolhe em "É da equipe ou parceiro" (`api.marcar_equipe`). */
export const CATEGORIAS_EQUIPE = [
  "enfermeira",
  "prestador",
  "fornecedor",
  "parceiro_medico",
] as const satisfies readonly ClassificacaoContato[];

export type CategoriaEquipe = (typeof CATEGORIAS_EQUIPE)[number];

/** Tudo o que aparece na coluna: as quatro acima e o que a Isadora já classificava. */
export const ROTULO_CATEGORIA_EQUIPE: Partial<
  Record<ClassificacaoContato, string>
> = {
  enfermeira: "Enfermeira",
  prestador: "Prestador de serviço",
  fornecedor: "Fornecedor",
  parceiro_medico: "Médico ou parceiro",
  candidata: "Candidata a vaga",
  consultorio: "Consultório",
};

export const ROTULO_COLUNA_EQUIPE = "Equipe e parceiros";

export interface CartaoEquipe {
  conversaId: string;
  nome: string | null;
  categoria: ClassificacaoContato;
  familiaId: string | null;
  ultimaAtividadeEm: string;
  /** O telefone é de uma profissional ativa: sai da coluna pelo cadastro dela. */
  automatico: boolean;
}

/** Tira das colunas de lead a família cuja conversa está na coluna da equipe. */
export function semFamiliasDaEquipe<T extends { familiaId: string }>(
  cartoes: T[],
  equipe: readonly CartaoEquipe[],
): T[] {
  const familias = new Set(equipe.map((e) => e.familiaId).filter(Boolean));
  return familias.size === 0
    ? cartoes
    : cartoes.filter((c) => !familias.has(c.familiaId));
}

/** Aviso das visões sem a coluna (lista e tabela): quantos cartões saíram por estarem em Equipe e parceiros. */
export function avisoOcultosDaEquipe(ocultos: number): string | null {
  if (ocultos <= 0) return null;
  return ocultos === 1
    ? `1 contato está em ${ROTULO_COLUNA_EQUIPE} e não aparece nesta visão. Para ver, abra o quadro.`
    : `${ocultos} contatos estão em ${ROTULO_COLUNA_EQUIPE} e não aparecem nesta visão. Para ver, abra o quadro.`;
}
