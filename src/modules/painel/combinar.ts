import type { OrigemLead, PainelExecutivo } from "@/lib/dados/tipos-gestao";

/**
 * Junta o painel de vários meses num só (filtro de período, 19/12). A função
 * do banco `api.painel_executivo` só aceita um mês; sem migration, a tela
 * pede cada mês do recorte e soma aqui. Contagens e dinheiro somam; conversão,
 * ticket, NPS e margem são recalculados com a mesma conta do banco
 * (0026_gestao.sql). O que é "agora" (famílias ativas, ocorrências abertas,
 * capacidade, inadimplência, previsão, congelamento) vem do mês mais recente.
 * As metas são mensais (`parametro.metas_kraamzorg`): no recorte de N meses,
 * a meta de contratos, famílias e faturamento vale N vezes a mensal; a de NPS
 * não muda. Quando os números cobrem só parte dos meses (o mês aberto até
 * hoje), `metasProporcionais` reduz a meta aos dias cobertos.
 */
export function combinarPaineis(paineis: PainelExecutivo[]): PainelExecutivo {
  const [primeiro] = paineis;
  const ultimo = paineis[paineis.length - 1];
  if (!primeiro || !ultimo) throw new Error("combinarPaineis: lista vazia");
  if (paineis.length === 1) return primeiro;

  const soma = (ler: (p: PainelExecutivo) => number) =>
    paineis.reduce((s, p) => s + ler(p), 0);
  const n = paineis.length;

  const leads = soma((p) => p.comercial.leads);
  const contratos = soma((p) => p.comercial.contratosAssinados);
  const faturamento = soma((p) => p.comercial.faturamentoCentavos);
  const respostas = soma((p) => p.experiencia.respostas);
  const promotores = soma((p) => p.experiencia.promotores);
  const detratores = soma((p) => p.experiencia.detratores);
  const min = ultimo.experiencia.amostraMinima;
  const nps =
    respostas >= min && respostas > 0
      ? Math.round((100 * (promotores - detratores)) / respostas)
      : null;
  const recebimentos = soma((p) => p.financeiro.recebimentosCentavos);
  const custos = soma((p) => p.financeiro.custosCentavos);
  const familiasIniciadas = soma((p) => p.operacao.familiasIniciadas);

  return {
    ...ultimo,
    mes: primeiro.mes,
    metas: {
      contratosMes: ultimo.metas.contratosMes * n,
      familiasMes: ultimo.metas.familiasMes * n,
      faturamentoMesCentavos: ultimo.metas.faturamentoMesCentavos * n,
      nps: ultimo.metas.nps,
    },
    progresso: {
      contratos,
      familias: familiasIniciadas,
      faturamentoCentavos: faturamento,
      nps,
    },
    comercial: {
      leads,
      sessoesRealizadas: soma((p) => p.comercial.sessoesRealizadas),
      contratosAssinados: contratos,
      conversaoPct:
        leads > 0 ? Math.round((1000 * contratos) / leads) / 10 : null,
      faturamentoCentavos: faturamento,
      ticketMedioCentavos:
        contratos > 0 ? Math.round(faturamento / contratos) : null,
    },
    marketing: {
      leadsPorOrigem: somarPorChave(
        paineis.flatMap((p) => p.marketing.leadsPorOrigem),
        (x) => x.origem,
        (x) => x.leads,
      ).map(([origem, leads]) => ({ origem: origem as OrigemLead, leads })),
      custoPorCanal: somarPorChave(
        paineis.flatMap((p) => p.marketing.custoPorCanal),
        (x) => x.canal,
        (x) => x.centavos,
      ).map(([canal, centavos]) => ({
        canal: canal as OrigemLead | null,
        centavos,
      })),
      custoTotalCentavos: soma((p) => p.marketing.custoTotalCentavos),
      receitaPorOrigem: somarPorChave(
        paineis.flatMap((p) => p.marketing.receitaPorOrigem),
        (x) => x.origem,
        (x) => x.centavos,
      ).map(([origem, centavos]) => ({
        origem: origem as OrigemLead,
        centavos,
      })),
      receitaPorCampanha: somarPorChave(
        paineis.flatMap((p) => p.marketing.receitaPorCampanha),
        (x) => x.campanha,
        (x) => x.centavos,
      ).map(([campanha, centavos]) => ({
        campanha: campanha as string,
        centavos,
      })),
    },
    operacao: {
      ...ultimo.operacao,
      familiasIniciadas,
      visitasRealizadas: soma((p) => p.operacao.visitasRealizadas),
    },
    experiencia: {
      respostas,
      promotores,
      detratores,
      amostraMinima: min,
      nps,
      indicacoes: soma((p) => p.experiencia.indicacoes),
      depoimentos: soma((p) => p.experiencia.depoimentos),
    },
    financeiro: {
      ...ultimo.financeiro,
      recebimentosCentavos: recebimentos,
      custosCentavos: custos,
      resultadoCentavos: recebimentos - custos,
      margemPct:
        recebimentos > 0
          ? Math.round((1000 * (recebimentos - custos)) / recebimentos) / 10
          : null,
      faturamentoCentavos: faturamento,
    },
  };
}

/** Soma por chave e ordena do maior para o menor, como o banco. */
function somarPorChave<T>(
  itens: T[],
  chave: (x: T) => string | null,
  valor: (x: T) => number,
): [string | null, number][] {
  const total = new Map<string | null, number>();
  for (const x of itens)
    total.set(chave(x), (total.get(chave(x)) ?? 0) + valor(x));
  return [...total.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * Meta proporcional aos dias que os números cobrem (`cobertos`) sobre os dias
 * dos meses do recorte (`total`): 18 contratos no mês, 19 de 31 dias → 11.
 * Contagens arredondam para o inteiro mais próximo, no mínimo 1 quando a meta
 * existe; o faturamento, para o real inteiro. A meta de NPS é uma nota, não soma.
 */
export function metasProporcionais(
  metas: PainelExecutivo["metas"],
  cobertos: number,
  total: number,
): PainelExecutivo["metas"] {
  if (total <= 0 || cobertos >= total) return metas;
  const f = cobertos / total;
  const contagem = (m: number) => (m > 0 ? Math.max(1, Math.round(m * f)) : m);
  return {
    contratosMes: contagem(metas.contratosMes),
    familiasMes: contagem(metas.familiasMes),
    faturamentoMesCentavos:
      Math.round((metas.faturamentoMesCentavos * f) / 100) * 100,
    nps: metas.nps,
  };
}
