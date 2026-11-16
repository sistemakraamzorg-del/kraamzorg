import type { NumeroPipeline } from "@/lib/dados/tipos";
import {
  depoisDoFechamento,
  etapaDentroDaColuna,
  etiquetasDePendencia,
  indiceDaColuna,
  rotuloColuna,
  temPendenciaDeVenda,
} from "./colunas";
import type { ColunaConfig } from "./colunas";
import { ORDEM_P1, ORDEM_P2, rotuloEstagio } from "./estagios";
import {
  ROTULO_COLUNA_SESSAO_NAO_REALIZADA,
  ROTULO_SITUACAO_SESSAO,
} from "./sessao-nao-realizada";
import type { CartaoPipelineTela } from "./tipos";
import { ROTULO_ETIQUETA, etiquetaDoEstagio } from "../ficha/lista-familias";

/**
 * Lista e Tabela do pipeline de Vendas (Auditoria 2, item 49): as mesmas
 * famílias do Kanban, com os mesmos filtros e a mesma coluna "Sessão não
 * realizada", só que em linhas. A visão e a ordem moram na URL
 * (`?visao=lista|tabela&ordem=etapa&dir=desc`).
 */

export type VisaoPipeline = "kanban" | "lista" | "tabela";

export const VISOES: readonly { valor: VisaoPipeline; rotulo: string }[] = [
  { valor: "kanban", rotulo: "Kanban" },
  { valor: "lista", rotulo: "Lista" },
  { valor: "tabela", rotulo: "Tabela" },
];

export function visaoValida(valor: string | undefined): VisaoPipeline {
  return valor === "lista" || valor === "tabela" ? valor : "kanban";
}

export type ColunaOrdenavel =
  "familia" | "etapa" | "etiqueta" | "responsavel" | "ultima" | "proxima";

export const COLUNAS_ORDENAVEIS: readonly {
  chave: ColunaOrdenavel;
  rotulo: string;
}[] = [
  { chave: "familia", rotulo: "Família" },
  { chave: "etapa", rotulo: "Etapa" },
  { chave: "etiqueta", rotulo: "Etiqueta" },
  { chave: "responsavel", rotulo: "Responsável" },
  { chave: "ultima", rotulo: "Última interação" },
  { chave: "proxima", rotulo: "Próxima ação" },
];

export function colunaValida(valor: string | undefined): ColunaOrdenavel {
  return COLUNAS_ORDENAVEIS.find((c) => c.chave === valor)?.chave ?? "etapa";
}

export interface LinhaPipeline {
  oportunidadeId: string;
  familiaId: string;
  familia: string;
  /** Posição da etapa no funil, para ordenar (a coluna virtual vem depois de "Sessão agendada"). */
  posicaoEtapa: number;
  etapa: string;
  /** "Cancelada", "Não compareceu" ou "Reagendada" quando está na coluna virtual. */
  situacaoSessao: string | null;
  etiqueta: string;
  responsavel: string;
  ultimaInteracao: string;
  proximaAcao: string | null;
  semanas: string | null;
  lugar: string | null;
  emFreio: boolean;
}

const ROTULO_CLASSIFICACAO = {
  quente: "Quente",
  morno: "Morno",
  frio: "Frio",
} as const;

/**
 * Posição da etapa; a coluna virtual de sessão não realizada fica logo depois
 * da coluna de "sessao_venda_agendada". Com as colunas de exibição (os dois
 * quadros), vale a posição da coluna: a mesma ordem do Kanban (PRD 7.2 [v4.8, R6c]).
 */
function posicaoDaEtapa(
  pipeline: NumeroPipeline,
  c: CartaoPipelineTela,
  colunas?: readonly ColunaConfig[],
): number {
  if (colunas) {
    if (pipeline === 1 && c.situacaoSessao !== null)
      return indiceDaColuna(colunas, "sessao_venda_agendada") + 0.5;
    return indiceDaColuna(colunas, pipeline === 1 ? c.estagioP1 : c.estagioP2);
  }
  const ordem: readonly string[] = pipeline === 1 ? ORDEM_P1 : ORDEM_P2;
  const estagio = pipeline === 1 ? c.estagioP1 : c.estagioP2;
  if (pipeline === 1 && c.situacaoSessao !== null) {
    return ordem.indexOf("sessao_venda_agendada") + 0.5;
  }
  return ordem.indexOf(estagio ?? "");
}

export function montarLinhas(
  pipeline: NumeroPipeline,
  cartoes: readonly CartaoPipelineTela[],
  nomes: ReadonlyMap<string, string>,
  localidade: (bairro: string | null, cidade: string | null) => string | null,
  /** Colunas de exibição do quadro; sem elas, uma etapa por estágio. */
  colunas?: readonly ColunaConfig[],
): LinhaPipeline[] {
  return cartoes.map((c) => {
    const estagio = pipeline === 1 ? c.estagioP1 : c.estagioP2;
    const coluna = colunas
      ? colunas[
          indiceDaColuna(colunas, pipeline === 1 ? c.estagioP1 : c.estagioP2)
        ]
      : undefined;
    // Entre o contrato e a venda realizada, a etiqueta vem dos fatos
    // (assinatura e pagamento), nunca do estágio; sem leitura, fica em branco.
    const comPendencia = pipeline === 2 && temPendenciaDeVenda(c.estagioP2);
    const etiquetaP2 =
      pipeline === 2 && !comPendencia
        ? etiquetaDoEstagio(c.estagioP2, "atendimento")
        : null;
    const etiquetaPendencia =
      comPendencia && c.pendencias
        ? etiquetasDePendencia(c.pendencias)
            .map((e) => e.texto)
            .join(" · ")
        : null;
    const sensivel = c.estadoSensivel !== "normal";
    // Do fechamento em diante a nota do lead sai (PRD 7.2 [v4.8]): a
    // classificação (quente, morno, frio) é a leitura dela.
    const classificacao =
      c.classificacao && !(pipeline === 2 && depoisDoFechamento(c.estagioP2))
        ? ROTULO_CLASSIFICACAO[c.classificacao]
        : null;
    // Sem as etiquetas dos fatos, a coluna que junta estágios diz em qual
    // deles a família está (o estágio como ele é, nunca um fato deduzido).
    const etapaNaColuna = coluna
      ? etapaDentroDaColuna(estagio, coluna.estagios, rotuloColuna(coluna))
      : null;
    return {
      oportunidadeId: c.oportunidadeId,
      familiaId: c.familiaId,
      familia: c.nomeFamilia,
      posicaoEtapa: posicaoDaEtapa(pipeline, c, colunas),
      etapa:
        c.situacaoSessao !== null
          ? ROTULO_COLUNA_SESSAO_NAO_REALIZADA
          : coluna
            ? rotuloColuna(coluna)
            : estagio
              ? rotuloEstagio(pipeline, estagio)
              : "—",
      situacaoSessao: c.situacaoSessao
        ? ROTULO_SITUACAO_SESSAO[c.situacaoSessao]
        : null,
      // Família em freio não leva palavra de venda (DESIGN.md, 11.8).
      etiqueta: sensivel
        ? ""
        : comPendencia
          ? (etiquetaPendencia ?? etapaNaColuna ?? "")
          : etiquetaP2
            ? ROTULO_ETIQUETA[etiquetaP2]
            : pipeline === 1
              ? // quadro de entrada: a nota continua, e a etapa dentro da coluna vem antes dela
                [etapaNaColuna, classificacao].filter(Boolean).join(" · ")
              : (etapaNaColuna ?? classificacao ?? ""),
      responsavel: c.responsavelId ? (nomes.get(c.responsavelId) ?? "") : "",
      ultimaInteracao: c.atualizadoEm,
      proximaAcao: c.proximoContatoEm,
      semanas: !sensivel ? c.idadeGestacional : null,
      lugar: localidade(c.bairro, c.cidade),
      emFreio: sensivel,
    };
  });
}

/** Ordena sem mexer na entrada. Vazio vai sempre para o fim, nas duas direções. */
export function ordenarLinhas(
  linhas: readonly LinhaPipeline[],
  coluna: ColunaOrdenavel,
  direcao: "asc" | "desc",
): LinhaPipeline[] {
  const sinal = direcao === "desc" ? -1 : 1;
  const texto = (a: string, b: string) => a.localeCompare(b, "pt-BR");
  const chave = (l: LinhaPipeline): string | number | null => {
    switch (coluna) {
      case "familia":
        return l.familia;
      case "etapa":
        return l.posicaoEtapa;
      case "etiqueta":
        return l.etiqueta || null;
      case "responsavel":
        return l.responsavel || null;
      case "ultima":
        return Date.parse(l.ultimaInteracao) || null;
      case "proxima":
        return l.proximaAcao ? Date.parse(l.proximaAcao) || null : null;
    }
  };
  return [...linhas].sort((a, b) => {
    const ka = chave(a);
    const kb = chave(b);
    if (ka === null && kb === null) return texto(a.familia, b.familia);
    if (ka === null) return 1;
    if (kb === null) return -1;
    const r =
      typeof ka === "number" && typeof kb === "number"
        ? ka - kb
        : texto(String(ka), String(kb));
    return r !== 0 ? sinal * r : texto(a.familia, b.familia);
  });
}

/** Mantém os filtros da URL ao trocar de visão ou de ordem. */
export function consultaDaTela(
  atual: Record<string, string | string[] | undefined>,
  mudancas: Record<string, string | null>,
): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(atual)) {
    const valor = Array.isArray(v) ? v[0] : v;
    if (valor) params.set(k, valor);
  }
  for (const [k, v] of Object.entries(mudancas)) {
    if (v === null) params.delete(k);
    else params.set(k, v);
  }
  return params.toString();
}
