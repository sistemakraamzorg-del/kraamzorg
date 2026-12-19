import "server-only";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { modoDados } from "@/lib/dados/modo";
import type {
  CobrancaDetalhe,
  ListaCobrancas,
  ResumoCobrancas,
  SituacaoCobranca,
} from "@/lib/dados/tipos-contrato";
import type { Intervalo } from "@/lib/periodo";
import { cobrancasDoIntervalo, resumoDasCobrancas } from "./periodo";

/**
 * Dados das telas de cobrança (P32). Cobrança é tabela financeira: só
 * financeiro e diretoria, sempre em AAL2 (PRD 13). A tela diz isso antes de
 * pedir ao banco, que confere de novo.
 */
export type TelaListaCobrancas =
  | { situacao: "mfa" }
  | { situacao: "sem_permissao" }
  | {
      situacao: "ok";
      /** As do período, com o filtro de situação; o resumo é do período inteiro. */
      lista: ListaCobrancas;
      /** Todas as do período, sem o filtro de situação: os gráficos contam o conjunto. */
      todas: ListaCobrancas["cobrancas"];
      /** Resumo do período anterior, para a variação. */
      anterior: ResumoCobrancas;
      /** O banco devolveu o máximo de linhas: pagas antigas podem faltar. */
      truncada: boolean;
    };

export type TelaDetalheCobranca =
  | { situacao: "mfa" }
  | { situacao: "sem_permissao" }
  | { situacao: "nao_encontrada" }
  | { situacao: "ok"; cobranca: CobrancaDetalhe; demonstracao: boolean };

export const SITUACOES: readonly SituacaoCobranca[] = [
  "aberta",
  "vencida",
  "paga",
];

/** Máximo de linhas de `api.cobrancas` (0019_contrato_cobranca.sql). */
export const LIMITE_COBRANCAS = 300;

export function situacaoDaBusca(valor: string | undefined) {
  return SITUACOES.find((s) => s === valor);
}

/**
 * `api.cobrancas` não filtra por data: o período é filtrado aqui, sobre as
 * linhas (pela data do pagamento na paga, pelo vencimento nas outras).
 */
export async function obterTelaListaCobrancas(
  usuario: SessaoUsuario,
  situacao: SituacaoCobranca | undefined,
  periodo: Intervalo & { anterior: Intervalo },
): Promise<TelaListaCobrancas> {
  if (usuario.aal !== "aal2") return { situacao: "mfa" };
  const { cobrancas } = await obterRepositorios();
  try {
    // ponytail: a função do banco devolve no máximo 300 linhas (as em aberto
    // primeiro); com mais que isso, as pagas mais antigas saem do filtro.
    // Upgrade: api.cobrancas(de, ate) numa migration.
    const linhas = (await cobrancas.listar()).cobrancas;
    const doPeriodo = cobrancasDoIntervalo(linhas, periodo);
    const lista = {
      resumo: resumoDasCobrancas(doPeriodo),
      cobrancas: situacao
        ? doPeriodo.filter((c) => c.situacao === situacao)
        : doPeriodo,
    };
    return {
      situacao: "ok",
      lista,
      todas: doPeriodo,
      truncada: linhas.length >= LIMITE_COBRANCAS,
      anterior: resumoDasCobrancas(
        cobrancasDoIntervalo(linhas, periodo.anterior),
      ),
    };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}

export async function obterTelaDetalheCobranca(
  usuario: SessaoUsuario,
  id: string,
): Promise<TelaDetalheCobranca> {
  if (usuario.aal !== "aal2") return { situacao: "mfa" };
  const { cobrancas } = await obterRepositorios();
  try {
    return {
      situacao: "ok",
      cobranca: await cobrancas.obter(id),
      demonstracao: modoDados() === "demonstracao",
    };
  } catch (erro) {
    if (erro instanceof ErroRepositorio) {
      if (erro.codigo === "sem_permissao") return { situacao: "sem_permissao" };
      if (
        erro.codigo === "nao_encontrado" ||
        /cobranca_inexistente/.test(erro.message)
      ) {
        return { situacao: "nao_encontrada" };
      }
    }
    throw erro;
  }
}
