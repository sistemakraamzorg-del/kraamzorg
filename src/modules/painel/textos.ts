import type { DadoColuna } from "@/components/graficos/colunas";
import type { PainelExecutivo } from "@/lib/dados/tipos-gestao";
import { formatarData, formatarMoeda } from "@/lib/formatacao";
import type { MetaProgresso } from "@/lib/gestao/painel";
import { dataCurta, formatarPct, rotuloMes } from "@/lib/gestao/formato";
import { dataBr, type Intervalo } from "@/lib/periodo";
import {
  ROTULO_COBERTURA,
  ROTULO_NIVEL,
  ESTADO_DA_COLUNA,
  faixaDaSemana,
} from "@/modules/operacao/capacidade/textos";

/**
 * Textos do painel executivo (P52). Cada pergunta da diretoria tem uma frase
 * que responde antes dos números (voz.md, seção 5), e cada número compara com
 * o período anterior ou com a meta. Nada de meta, prazo ou limite escrito aqui:
 * tudo chega de `parametro`.
 */

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

export const PERGUNTAS: Record<
  "comercial" | "marketing" | "operacao" | "experiencia" | "financeiro",
  string
> = {
  comercial: "Como está a venda?",
  marketing: "De onde vêm as famílias e quanto custa trazê-las?",
  operacao: "Como está a operação?",
  experiencia: "Como as famílias estão vivendo o cuidado?",
  financeiro: "Como está o dinheiro?",
};

function maiuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "Dezembro de 2026" para um mês; "De 01/11/2026 a 19/12/2026" para mais. */
export function rotuloDoRecorte(i: Intervalo): string {
  return i.desde.slice(0, 7) === i.ate.slice(0, 7)
    ? maiuscula(rotuloMes(i.desde))
    : `De ${dataBr(i.desde)} a ${dataBr(i.ate)}`;
}

/** Frase de abertura da tela: o período e as metas (o congelamento fica no cartão das metas). */
export function fraseDoPainel(
  p: PainelExecutivo,
  rotulo = maiuscula(rotuloMes(p.mes)),
  metaProporcional = false,
): string {
  const c = p.comercial;
  const meta = p.metas;
  const partes = [
    `${rotulo}: ${plural(c.contratosAssinados, "contrato assinado", "contratos assinados")} de ${meta.contratosMes} e ${formatarMoeda(c.faturamentoCentavos)} de faturamento, para uma meta de ${formatarMoeda(meta.faturamentoMesCentavos)}${metaProporcional ? " (meta proporcional ao período)" : ""}.`,
  ];
  // O congelamento fica só no cartão das metas: repetido na abertura, a
  // frase do mês perdia o foco (passe visual final).
  return partes.join(" ");
}

export function textoDoCongelamento(c: {
  data: string;
  tag: string;
  diasRestantes: number;
}): string {
  // A tag da versão (v1.0.0-rc.1) fica no parâmetro e na documentação; na
  // tela, só a data e o que ela quer dizer para quem usa.
  const data = formatarData(c.data) ?? c.data;
  if (c.diasRestantes > 1) {
    return `A versão final do sistema fecha em ${data}: faltam ${c.diasRestantes} dias para pedir mudanças. Depois disso, só entram correções.`;
  }
  if (c.diasRestantes === 1) {
    return `A versão final do sistema fecha amanhã, ${data}. Depois disso, só entram correções.`;
  }
  if (c.diasRestantes === 0) {
    return `A versão final do sistema fecha hoje, ${data}. A partir de agora, só entram correções.`;
  }
  return `A versão final do sistema fechou em ${data}. Agora só entram correções.`;
}

export function textoDaMeta(m: MetaProgresso): {
  atualTexto: string | null;
  metaTexto: string;
} {
  const fmt = (n: number) =>
    m.unidade === "centavos" ? formatarMoeda(n) : String(n);
  return {
    atualTexto: m.atual === null ? null : fmt(m.atual),
    metaTexto: fmt(m.meta),
  };
}

export function avisoDaMeta(
  m: MetaProgresso,
  amostraMinima: number,
): string | undefined {
  if (m.chave === "nps" && m.atual === null) {
    return `Ainda sem número: o NPS só aparece com pelo menos ${amostraMinima} respostas no período.`;
  }
  return undefined;
}

export function frasesDeOperacao(p: PainelExecutivo): string {
  const o = p.operacao;
  const partes = [
    `${plural(o.familiasAtivas, "família em atendimento", "famílias em atendimento")} agora`,
    `${plural(o.familiasIniciadas, "começou", "começaram")} o acompanhamento no período`,
    `${plural(o.visitasRealizadas, "visita realizada", "visitas realizadas")}`,
  ];
  return `${partes.join(", ")}.`;
}

/** Colunas da capacidade de uma região, no formato do gráfico. */
export function colunasDaCapacidade(
  linhas: PainelExecutivo["operacao"]["capacidade"],
): DadoColuna[] {
  return linhas.map((s) => ({
    id: `${s.regiao}-${s.semana}`,
    rotulo: dataCurta(s.semana),
    valor: s.ocupacaoPct,
    estado: ESTADO_DA_COLUNA[s.nivel],
    valorTexto:
      s.nivel === "folga" ? undefined : `${Math.round(s.ocupacaoPct)}%`,
    detalhe: [
      `Semana de ${faixaDaSemana(s.semana)}`,
      `Ocupação de ${formatarPct(s.ocupacaoPct)}`,
      `Chance de passar o limite: ${formatarPct(s.probExcessoPct)}`,
      ROTULO_COBERTURA[s.cobertura],
      ROTULO_NIVEL[s.nivel],
    ],
  }));
}

export function fraseDeFinanceiro(p: PainelExecutivo): string {
  const f = p.financeiro;
  if (f.recebimentosCentavos === 0 && f.custosCentavos === 0) {
    return "Ainda não há recebimento nem custo lançados no período.";
  }
  return `No período entraram ${formatarMoeda(f.recebimentosCentavos)} e saíram ${formatarMoeda(f.custosCentavos)}${
    f.margemPct !== null ? `, com margem de ${formatarPct(f.margemPct)}` : ""
  }.`;
}

export function fraseDeExperiencia(p: PainelExecutivo): string {
  const e = p.experiencia;
  if (e.nps === null) {
    return `${plural(e.respostas, "resposta da pesquisa", "respostas da pesquisa")} no período. O NPS aparece a partir de ${e.amostraMinima} respostas, porque uma porcentagem sobre poucas famílias engana.`;
  }
  return `NPS de ${e.nps} com ${plural(e.respostas, "resposta", "respostas")}: ${plural(e.promotores, "promotor", "promotores")} e ${plural(e.detratores, "detrator", "detratores")}.`;
}
