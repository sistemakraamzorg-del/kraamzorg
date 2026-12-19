import "server-only";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { ListaPosVenda, PosVendaItem } from "@/lib/dados/tipos-ocorrencia";
import { serieNpsMensal, type SerieNps } from "@/lib/gestao/nps-mensal";
import { noIntervalo, type Periodo } from "@/lib/periodo";
import { lerLimiarAmostra } from "@/lib/periodo/variacao";
import {
  listaPosVendaDoPeriodo,
  numerosPosVenda,
  type NumerosPosVenda,
} from "./periodo";

/** Números do período e do anterior, para a variação contra o período anterior. */
export interface PeriodoPosVenda {
  atual: NumerosPosVenda;
  anterior: NumerosPosVenda;
  /** Respostas com nota no período (distribuição e respostas recentes). */
  respostas: PosVendaItem[];
  /** Pós-vendas em aberto de famílias que terminaram antes do período. */
  abertasAntes: number;
  limiarAmostra: number | null;
}

/** Dados da tela do pós-venda, pipeline 4 (P42). Coordenação e diretoria, AAL2, conferido no banco. */
export type TelaPosVenda =
  | { situacao: "sem_permissao" }
  | {
      situacao: "ok";
      lista: ListaPosVenda;
      npsMensal: SerieNps | null;
      periodo: PeriodoPosVenda;
    };

export function situacaoPosVenda(
  valor: string | undefined,
): "abertos" | "todos" {
  return valor === "todos" ? "todos" : "abertos";
}

/** Meses (primeiro dia) entre as duas datas, contando as pontas. */
function mesesEntre(desde: string, ate: string): number {
  const [a1, m1] = desde.split("-").map(Number) as [number, number];
  const [a2, m2] = ate.split("-").map(Number) as [number, number];
  return (a2 - a1) * 12 + (m2 - m1) + 1;
}

/**
 * A função do banco (`api.pos_vendas`) não recebe data: o servidor recorta as
 * linhas (./periodo.ts). As colunas mostram quem terminou o acompanhamento no
 * período; NPS e respostas usam a data da resposta (regra do painel
 * executivo); a taxa de resposta, as pesquisas enviadas no período.
 */
export async function obterTelaPosVenda(
  situacao: "abertos" | "todos",
  periodo: Periodo,
): Promise<TelaPosVenda> {
  const { posVenda, gestao, configuracoes } = await obterRepositorios();
  try {
    const [lista, todos, limiarAmostra] = await Promise.all([
      posVenda.listar(situacao),
      posVenda.listar("todos"),
      lerLimiarAmostra(configuracoes),
    ]);
    const recorte = listaPosVendaDoPeriodo(lista, periodo);
    const respostas = todos.itens.filter(
      (i) =>
        i.nps !== null &&
        i.classificacao !== null &&
        noIntervalo(i.pesquisaRespondidaEm, periodo),
    );
    // A amostra mínima é a que o Painel executivo já usa; sem acesso a ele,
    // o mês aparece com qualquer resposta e o gráfico diz quantas foram.
    let amostraMinima = 1;
    try {
      amostraMinima = (await gestao.painelExecutivo(null)).experiencia
        .amostraMinima;
    } catch {
      amostraMinima = 1;
    }
    // Os meses que o período toca, só com as respostas de dentro dele.
    const npsMensal = serieNpsMensal(
      respostas,
      `${periodo.ate.slice(0, 7)}-01`,
      mesesEntre(periodo.desde, periodo.ate),
      amostraMinima,
    );
    return {
      situacao: "ok",
      lista: recorte.lista,
      npsMensal,
      periodo: {
        atual: numerosPosVenda(todos.itens, periodo),
        anterior: numerosPosVenda(todos.itens, periodo.anterior),
        respostas,
        abertasAntes: recorte.abertasAntes,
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
