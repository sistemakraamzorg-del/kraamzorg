import "server-only";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { AvaliacoesEnfermeira } from "@/lib/dados/tipos-ocorrencia";

export type TelaAvaliacoes =
  | { situacao: "sem_permissao" }
  | { situacao: "ok"; avaliacoes: AvaliacoesEnfermeira };

/**
 * Avaliações ligadas às enfermeiras na pesquisa (0067). A enfermeira recebe só
 * as dela; coordenação e diretoria recebem o resumo de todas e, com
 * `profissionalId`, os comentários de uma. Quem decide é o banco.
 */
export async function obterTelaAvaliacoes(
  profissionalId?: string | null,
): Promise<TelaAvaliacoes> {
  const { posVenda } = await obterRepositorios();
  try {
    return {
      situacao: "ok",
      avaliacoes: await posVenda.avaliacoes(profissionalId ?? null),
    };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}
