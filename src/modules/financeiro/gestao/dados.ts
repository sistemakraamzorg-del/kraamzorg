import "server-only";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type {
  Dre,
  ExtratoVisao,
  Inadimplencia,
  Lancamentos,
  ListaDespesas,
  PagamentosEquipe,
  PrevisaoRecebimentos,
} from "@/lib/dados/tipos-gestao";
import type { Intervalo } from "@/lib/periodo";
import {
  dreDosLancamentos,
  lancamentosDoIntervalo,
  mesesDoIntervalo,
} from "./periodo";

/**
 * Dados das telas do financeiro da Fase 3 (P46). Financeiro e diretoria,
 * sempre em AAL2 (PRD 13). A tela diz isso antes de pedir ao banco, que
 * confere de novo.
 */
export type TelaGestao<T> =
  | { situacao: "mfa" }
  | { situacao: "sem_permissao" }
  | { situacao: "ok"; dados: T };

async function comAcesso<T>(
  usuario: SessaoUsuario,
  ler: () => Promise<T>,
): Promise<TelaGestao<T>> {
  if (usuario.aal !== "aal2") return { situacao: "mfa" };
  try {
    return { situacao: "ok", dados: await ler() };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}

/** Período da consulta e o anterior equivalente (`resolverPeriodo`). */
export interface PeriodoConsulta extends Intervalo {
  anterior: Intervalo;
}

export interface VisaoFinanceira {
  /** Intervalo pedido; o DRE e os lançamentos são só dele. */
  intervalo: Intervalo;
  dre: Dre;
  /** Mesmo DRE no período anterior, para a variação. */
  dreAnterior: Dre;
  lancamentos: Lancamentos;
  /** Fotografia de hoje: o banco não guarda a inadimplência de uma data passada. */
  inadimplencia: Inadimplencia;
  previsao: PrevisaoRecebimentos;
  /** Pagamento da equipe do mês do fim do período (a função do banco é por mês); nulo quando não deu para ler agora. */
  equipe: PagamentosEquipe | null;
}

/**
 * Lançamentos do período e do anterior. `api.lancamentos` só aceita mês: lê
 * cada mês que os dois períodos tocam uma vez e filtra pelo dia.
 */
export async function lancamentosDoPeriodo(
  periodo: PeriodoConsulta,
): Promise<{ atual: Lancamentos; anterior: Lancamentos }> {
  const { gestao } = await obterRepositorios();
  // ponytail: 1 chamada por mês (até 26 no personalizado de 1 ano); vira
  // api.lancamentos(de, ate) numa migration se pesar.
  const meses = [
    ...new Set([
      ...mesesDoIntervalo(periodo.anterior),
      ...mesesDoIntervalo(periodo),
    ]),
  ];
  const lidos = await Promise.all(meses.map((m) => gestao.lancamentos(m)));
  return {
    atual: lancamentosDoIntervalo(lidos, periodo),
    anterior: lancamentosDoIntervalo(lidos, periodo.anterior),
  };
}

export function obterTelaVisaoFinanceira(
  usuario: SessaoUsuario,
  periodo: PeriodoConsulta,
) {
  return comAcesso<VisaoFinanceira>(usuario, async () => {
    const { gestao } = await obterRepositorios();
    const mesFinal = `${periodo.ate.slice(0, 7)}-01`;
    const [lanc, dreMes, inadimplencia, previsao, equipe] = await Promise.all([
      lancamentosDoPeriodo(periodo),
      // Só a série mensal do gráfico de meses; os números vêm dos lançamentos.
      gestao.dre(mesFinal),
      gestao.inadimplencia(),
      gestao.previsaoRecebimentos(),
      gestao.pagamentosEquipe(mesFinal).catch(() => null),
    ]);
    return {
      intervalo: { desde: periodo.desde, ate: periodo.ate },
      dre: dreDosLancamentos(lanc.atual, dreMes.serie),
      dreAnterior: dreDosLancamentos(lanc.anterior),
      lancamentos: lanc.atual,
      inadimplencia,
      previsao,
      equipe,
    };
  });
}

export function obterTelaDespesas(usuario: SessaoUsuario, mes: string | null) {
  return comAcesso<ListaDespesas>(usuario, async () => {
    const { gestao } = await obterRepositorios();
    return gestao.despesas(mes);
  });
}

export function obterTelaEquipe(usuario: SessaoUsuario, mes: string | null) {
  return comAcesso<PagamentosEquipe>(usuario, async () => {
    const { gestao } = await obterRepositorios();
    return gestao.pagamentosEquipe(mes);
  });
}

export function obterTelaExtrato(
  usuario: SessaoUsuario,
  importacaoId: string | null,
) {
  return comAcesso<ExtratoVisao>(usuario, async () => {
    const { gestao } = await obterRepositorios();
    return gestao.extrato(importacaoId);
  });
}
