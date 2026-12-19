import {
  CATEGORIAS_DESPESA,
  type Dre,
  type Lancamentos,
  type PontoSerieDre,
} from "@/lib/dados/tipos-gestao";
import { somarDias } from "@/lib/agenda/datas";
import { somarMeses } from "@/lib/gestao/financeiro";
import { buscaParaMes } from "@/lib/gestao/formato";
import {
  diasDe,
  noIntervalo,
  type BuscaPeriodo,
  type Intervalo,
} from "@/lib/periodo";

/**
 * DRE e lançamentos de um período qualquer (filtro de período, 19/12). As
 * funções do banco (`api.dre`, `api.lancamentos`) só aceitam um mês; sem
 * migration, a tela lê os lançamentos de cada mês que o período toca e filtra
 * pelo dia. Dá o mesmo número do banco: a receita do DRE (`privado.receita_periodo`)
 * e a de `api.lancamentos` são as cobranças pagas pelo dia do pagamento, e as
 * despesas, as não removidas pela data.
 */

/** Primeiro dia de cada mês que o intervalo toca, em ordem. */
export function mesesDoIntervalo(p: Intervalo): string[] {
  const fim = `${p.ate.slice(0, 7)}-01`;
  const meses: string[] = [];
  for (let m = `${p.desde.slice(0, 7)}-01`; m <= fim; m = somarMeses(m, 1))
    meses.push(m);
  return meses;
}

/** Junta os lançamentos dos meses lidos e deixa só os do intervalo. */
export function lancamentosDoIntervalo(
  meses: Lancamentos[],
  p: Intervalo,
): Lancamentos {
  const vistos = new Set<string>();
  const lancamentos = meses
    .flatMap((m) => m.lancamentos)
    .filter((l) => {
      const chave = `${l.tipo}:${l.id}`;
      if (vistos.has(chave) || !noIntervalo(l.data, p)) return false;
      vistos.add(chave);
      return true;
    })
    .sort((a, b) => a.data.localeCompare(b.data));
  const soma = (tipo: "receita" | "despesa") =>
    lancamentos
      .filter((l) => l.tipo === tipo)
      .reduce((s, l) => s + l.valorCentavos, 0);
  const receitasCentavos = soma("receita");
  const despesasCentavos = soma("despesa");
  return {
    mes: `${p.desde.slice(0, 7)}-01`,
    lancamentos,
    receitasCentavos,
    despesasCentavos,
    saldoCentavos: receitasCentavos - despesasCentavos,
  };
}

/** DRE (regime de caixa) dos lançamentos já filtrados, com a margem do banco (1 casa). */
export function dreDosLancamentos(
  l: Lancamentos,
  serie: PontoSerieDre[] = [],
): Dre {
  const rec = l.receitasCentavos;
  const desp = l.despesasCentavos;
  return {
    mes: l.mes,
    regime: "caixa",
    receitaCentavos: rec,
    despesasCentavos: desp,
    despesasPorCategoria: CATEGORIAS_DESPESA.map((categoria) => ({
      categoria,
      centavos: l.lancamentos
        .filter((x) => x.tipo === "despesa" && x.categoria === categoria)
        .reduce((s, x) => s + x.valorCentavos, 0),
    })),
    resultadoCentavos: rec - desp,
    margemPct: rec > 0 ? Math.round((1000 * (rec - desp)) / rec) / 10 : null,
    serie,
  };
}

/** Receita de cada dia do intervalo, para o mini gráfico. */
export function receitaPorDia(l: Lancamentos, p: Intervalo): number[] {
  const porDia = new Map<string, number>();
  for (const x of l.lancamentos)
    if (x.tipo === "receita")
      porDia.set(x.data, (porDia.get(x.data) ?? 0) + x.valorCentavos);
  return diasDe(p).map((d) => porDia.get(d) ?? 0);
}

/**
 * Link antigo com `?mes=aaaa-mm` (abas de despesas e equipe, favoritos) vira
 * o período equivalente: o mês atual é "Este mês", o anterior "Mês passado",
 * os outros o mês inteiro no personalizado. Com `?periodo`, vale o período.
 */
export function buscaComMesAntigo(
  busca: BuscaPeriodo & { mes?: string | string[] },
  hoje: string,
): BuscaPeriodo {
  const mes = buscaParaMes(typeof busca.mes === "string" ? busca.mes : null);
  if (busca.periodo || !mes || mes > hoje) return busca;
  const atual = `${hoje.slice(0, 7)}-01`;
  if (mes === atual) return { periodo: "mes" };
  if (mes === somarMeses(atual, -1)) return { periodo: "mes-anterior" };
  return {
    periodo: "personalizado",
    de: mes,
    ate: somarDias(somarMeses(mes, 1), -1),
  };
}
