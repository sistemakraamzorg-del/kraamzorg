import type {
  ListaOcorrencias,
  ListaPosVenda,
  OcorrenciaResumo,
  PosVendaItem,
  ResumoPosVenda,
  SituacaoOcorrencias,
} from "@/lib/dados/tipos-ocorrencia";
import {
  intervaloAnterior,
  noIntervalo,
  type Intervalo,
} from "@/lib/periodo";
import { ocorrenciaFechada } from "./prazo";

/**
 * Recorte por período das ocorrências e do pós-venda (ficha de métricas de
 * 19/12). As funções do banco (`api.ocorrencias`, `api.pos_vendas`) só
 * aceitam a situação, sem data, e migration nova está fora desta entrega: o
 * servidor filtra as linhas que elas devolvem, cada uma pela própria data.
 * ponytail: filtro em memória sobre a lista inteira; vira parâmetro de data na
 * função do banco se a lista passar de alguns milhares de linhas.
 */

/** O instante caiu num dia de Brasília anterior ao começo do período? */
function antesDe(valor: string, p: Intervalo): boolean {
  return noIntervalo(valor, {
    desde: "0001-01-01",
    ate: intervaloAnterior(p).ate,
  });
}

// --- Ocorrências: a data é a abertura (`criadoEm`) ----------------------------

export interface NumerosOcorrencias {
  registradas: number;
  fechadas: number;
  privadas: number;
  /** Das registradas no período, as abertas que passaram do prazo agora. */
  vencidas: number;
}

export function numerosOcorrencias(
  todas: OcorrenciaResumo[],
  p: Intervalo,
): NumerosOcorrencias {
  const doPeriodo = todas.filter((o) => noIntervalo(o.criadoEm, p));
  return {
    registradas: doPeriodo.length,
    fechadas: doPeriodo.filter(ocorrenciaFechada).length,
    privadas: doPeriodo.filter((o) => o.privada).length,
    vencidas: doPeriodo.filter((o) => !ocorrenciaFechada(o) && o.vencida)
      .length,
  };
}

/**
 * A lista da aba (abertas, fechadas ou todas) com as abertas no período, e
 * quantas seguem abertas de antes dele: a fila de trabalho não some sem aviso.
 */
export function listaOcorrenciasDoPeriodo(
  todas: OcorrenciaResumo[],
  situacao: SituacaoOcorrencias,
  p: Intervalo,
): { lista: ListaOcorrencias; abertasAntes: number } {
  const daAba = (o: OcorrenciaResumo) =>
    situacao === "todas" ||
    (situacao === "fechadas" ? ocorrenciaFechada(o) : !ocorrenciaFechada(o));
  const ocorrencias = todas.filter(
    (o) => daAba(o) && noIntervalo(o.criadoEm, p),
  );
  const abertas = ocorrencias.filter((o) => !ocorrenciaFechada(o));
  return {
    lista: {
      resumo: {
        abertas: abertas.length,
        vencidas: abertas.filter((o) => o.vencida).length,
        privadas: abertas.filter((o) => o.privada).length,
      },
      ocorrencias,
    },
    abertasAntes: todas.filter(
      (o) => !ocorrenciaFechada(o) && antesDe(o.criadoEm, p),
    ).length,
  };
}

// --- Pós-venda ------------------------------------------------------------------

/** Arredonda como o `round` do Postgres, igual a `serieNpsMensal`. */
const arredondar = (v: number) => Math.sign(v) * Math.round(Math.abs(v));

export interface NumerosPosVenda {
  /** Respostas com nota no período (data da resposta, regra do painel executivo). */
  respondidas: number;
  promotores: number;
  detratores: number;
  nps: number | null;
  /** Pesquisas enviadas no período e quantas dessas já voltaram. */
  enviadas: number;
  voltaram: number;
  /** Taxa de resposta em %, inteira; nula sem envio. */
  taxa: number | null;
  depoimentos: number;
  comImagem: number;
}

export function numerosPosVenda(
  itens: PosVendaItem[],
  p: Intervalo,
): NumerosPosVenda {
  const respostas = itens.filter(
    (i) =>
      i.nps !== null &&
      i.classificacao !== null &&
      noIntervalo(i.pesquisaRespondidaEm, p),
  );
  const enviadas = itens.filter((i) => noIntervalo(i.pesquisaEnviadaEm, p));
  const voltaram = enviadas.filter((i) => i.pesquisaRespondidaEm).length;
  const promotores = respostas.filter((i) => i.classificacao === "promotor").length;
  const detratores = respostas.filter((i) => i.classificacao === "detrator").length;
  return {
    respondidas: respostas.length,
    promotores,
    detratores,
    nps:
      respostas.length === 0
        ? null
        : arredondar((100 * (promotores - detratores)) / respostas.length),
    enviadas: enviadas.length,
    voltaram,
    taxa:
      enviadas.length === 0
        ? null
        : Math.round((100 * voltaram) / enviadas.length),
    depoimentos: respostas.filter((i) => i.depoimentoAutorizado === true).length,
    comImagem: respostas.filter((i) => i.autorizacaoImagem === true).length,
  };
}

/** Resumo das colunas a partir dos itens já recortados. */
function resumoDosItens(itens: PosVendaItem[]): ResumoPosVenda {
  const respondidas = itens.filter((i) => i.nps !== null);
  const conta = (c: PosVendaItem["classificacao"]) =>
    itens.filter((i) => i.classificacao === c).length;
  return {
    aguardandoEnvio: itens.filter(
      (i) => i.estagio === "protocolo_ultimo_dia_concluido",
    ).length,
    aguardandoResposta: itens.filter((i) => i.estagio === "pesquisa_enviada")
      .length,
    respondidas: respondidas.length,
    promotores: conta("promotor"),
    neutros: conta("neutro"),
    detratores: conta("detrator"),
    nps:
      respondidas.length === 0
        ? null
        : arredondar(
            (100 * (conta("promotor") - conta("detrator"))) /
              respondidas.length,
          ),
  };
}

/**
 * As colunas do pós-venda com as famílias que terminaram o acompanhamento no
 * período (`criadoEm`), e quantas seguem em aberto de antes dele.
 */
export function listaPosVendaDoPeriodo(
  lista: ListaPosVenda,
  p: Intervalo,
): { lista: ListaPosVenda; abertasAntes: number } {
  const itens = lista.itens.filter((i) => noIntervalo(i.criadoEm, p));
  return {
    lista: { resumo: resumoDosItens(itens), itens },
    abertasAntes: lista.itens.filter(
      (i) => i.estagio !== "arquivado" && antesDe(i.criadoEm, p),
    ).length,
  };
}
