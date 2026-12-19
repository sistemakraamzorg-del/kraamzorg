import "server-only";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type {
  ListaOcorrencias,
  OcorrenciaDetalhe,
  PessoaResponsavel,
  SituacaoOcorrencias,
} from "@/lib/dados/tipos-ocorrencia";
import type { Periodo } from "@/lib/periodo";
import { lerLimiarAmostra } from "@/lib/periodo/variacao";
import {
  listaOcorrenciasDoPeriodo,
  numerosOcorrencias,
  type NumerosOcorrencias,
} from "./periodo";

/**
 * Dados das telas de ocorrência (P42). O recorte por papel é do banco: a
 * coordenação e a diretoria veem todas, inclusive as privadas; a enfermeira só
 * as não privadas em que é responsável. A tela traduz "sem permissão" em uma
 * frase.
 */

export const SITUACOES_OCORRENCIA: readonly SituacaoOcorrencias[] = [
  "abertas",
  "fechadas",
  "todas",
];

export function situacaoDaBusca(
  valor: string | undefined,
): SituacaoOcorrencias {
  return SITUACOES_OCORRENCIA.find((s) => s === valor) ?? "abertas";
}

/** Números do período e do anterior, para a variação (sempre neutra: contexto sensível). */
export interface PeriodoOcorrencias {
  atual: NumerosOcorrencias;
  anterior: NumerosOcorrencias;
  /** Abertas antes do período, que a aba não mostra. */
  abertasAntes: number;
  limiarAmostra: number | null;
}

export type TelaListaOcorrencias =
  | { situacao: "sem_permissao" }
  | { situacao: "ok"; lista: ListaOcorrencias; periodo?: PeriodoOcorrencias };

/**
 * Com `periodo`, a lista é a das ocorrências abertas (registradas) no
 * período. A função do banco não recebe data: lê "todas" uma vez e recorta
 * aqui pelo `criadoEm` (ver ./periodo.ts).
 */
export async function obterTelaListaOcorrencias(
  situacao: SituacaoOcorrencias,
  familiaId?: string,
  periodo?: Periodo,
): Promise<TelaListaOcorrencias> {
  const { ocorrencias, configuracoes } = await obterRepositorios();
  try {
    if (!periodo) {
      return {
        situacao: "ok",
        lista: await ocorrencias.listar(situacao, familiaId),
      };
    }
    const [todas, limiarAmostra] = await Promise.all([
      ocorrencias.listar("todas", familiaId),
      lerLimiarAmostra(configuracoes),
    ]);
    const { lista, abertasAntes } = listaOcorrenciasDoPeriodo(
      todas.ocorrencias,
      situacao,
      periodo,
    );
    return {
      situacao: "ok",
      lista,
      periodo: {
        atual: numerosOcorrencias(todas.ocorrencias, periodo),
        anterior: numerosOcorrencias(todas.ocorrencias, periodo.anterior),
        abertasAntes,
        limiarAmostra,
      },
    };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}

export type TelaOcorrencia =
  | { situacao: "sem_permissao" }
  | { situacao: "nao_encontrada" }
  | {
      situacao: "ok";
      ocorrencia: OcorrenciaDetalhe;
      responsaveis: PessoaResponsavel[];
    };

export async function obterTelaOcorrencia(id: string): Promise<TelaOcorrencia> {
  const { ocorrencias } = await obterRepositorios();
  try {
    const ocorrencia = await ocorrencias.obter(id);
    // A lista de responsáveis é da coordenação e da diretoria; a enfermeira não a lê.
    const responsaveis = ocorrencia.podeGerir
      ? await ocorrencias.responsaveis()
      : [];
    return { situacao: "ok", ocorrencia, responsaveis };
  } catch (erro) {
    if (erro instanceof ErroRepositorio) {
      if (erro.codigo === "sem_permissao") return { situacao: "sem_permissao" };
      if (
        erro.codigo === "nao_encontrado" ||
        /ocorrencia:inexistente/.test(erro.message)
      ) {
        return { situacao: "nao_encontrada" };
      }
    }
    throw erro;
  }
}
