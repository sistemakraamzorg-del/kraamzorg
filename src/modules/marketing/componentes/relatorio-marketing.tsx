import { CardBody, Kpi, Nota } from "@/components/mockup";
import { VazioPeriodo } from "@/components/blocos/vazio-periodo";
import { calcularVariacao } from "@/lib/periodo/variacao";
import { TabelaLista } from "@/components/ui/tabela-lista";
import { formatarMoedaCurta, formatarPct } from "@/lib/gestao/formato";
import {
  BarrasMock,
  RoscaMock,
  type FatiaMock,
  type TomMock,
} from "@/modules/financeiro/graficos-mock";
import {
  BlocoTabela,
  CartaoGrafico,
  CLASSE_TABELA,
  Grade,
  SemDado,
} from "@/modules/financeiro/mockup-ui";
import type {
  ContagensMarketing,
  RelatorioMarketing,
} from "@/lib/dados/tipos-relacao";
import { formatarMoeda } from "@/lib/formatacao";
import { ROTULO_ORIGEM } from "@/modules/relacao/rotulos";

const dividir = (a: number | null, b: number | null): number | null =>
  a !== null && b !== null && b > 0 ? Math.round(a / b) : null;

const dinheiro = (v: number | null) =>
  v === null ? "sem acesso" : formatarMoeda(v);

/** Frase do topo do relatório: número em frase, sem grade de KPIs (DESIGN.md 11.10). */
export function fraseRelatorio(r: RelatorioMarketing): string {
  const t = r.total;
  const partes: string[] = [];
  partes.push(
    t.leads === 0
      ? "Nenhum lead entrou neste período."
      : `${t.leads} ${t.leads === 1 ? "lead entrou" : "leads entraram"} neste período, ${t.qualificados} qualificados e ${t.ganhos} com contrato.`,
  );
  if (r.veValores && t.receitaCentavos !== null) {
    partes.push(
      `Pagamentos confirmados: ${formatarMoeda(t.receitaCentavos)}, de ${t.contratosPagos ?? 0} ${t.contratosPagos === 1 ? "contrato" : "contratos"}.`,
    );
    if ((t.custoCentavos ?? 0) > 0) {
      partes.push(`Custo lançado: ${formatarMoeda(t.custoCentavos ?? 0)}.`);
    }
  }
  return partes.join(" ");
}

/**
 * Os números do período com a variação contra o período anterior (ficha de
 * métricas, seção 2). Custo por lead é menor-melhor; o resto, maior-melhor.
 */
function Indicadores({
  relatorio,
  anterior,
  limiarAmostra,
}: {
  relatorio: RelatorioMarketing;
  anterior: RelatorioMarketing | null;
  limiarAmostra: number | null;
}) {
  const t = relatorio.total;
  const a = anterior?.total;
  const v = (
    atual: number,
    antes: number | null | undefined,
    sentido: "maior-melhor" | "menor-melhor",
  ) => calcularVariacao(atual, antes, { sentido, limiarAmostra });
  const cpl = dividir(t.custoCentavos, t.leads);
  const cplAntes = a ? dividir(a.custoCentavos, a.leads) : null;
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-5">
      <Kpi
        rotulo="Leads"
        valor={t.leads}
        variacao={v(t.leads, a?.leads, "maior-melhor")}
      />
      <Kpi
        rotulo="Qualificados"
        valor={t.qualificados}
        variacao={v(t.qualificados, a?.qualificados, "maior-melhor")}
      />
      <Kpi
        rotulo="Contratos"
        valor={t.ganhos}
        variacao={v(t.ganhos, a?.ganhos, "maior-melhor")}
      />
      {relatorio.veValores && t.receitaCentavos !== null ? (
        <Kpi
          rotulo="Receita"
          valor={formatarMoeda(t.receitaCentavos)}
          variacao={v(t.receitaCentavos, a?.receitaCentavos, "maior-melhor")}
          diferencaTexto={formatarMoeda}
        />
      ) : null}
      {relatorio.veValores && cpl !== null ? (
        <Kpi
          rotulo="Custo por lead"
          valor={formatarMoeda(cpl)}
          variacao={v(cpl, cplAntes, "menor-melhor")}
          diferencaTexto={formatarMoeda}
        />
      ) : null}
    </div>
  );
}

function celulasValores(c: ContagensMarketing) {
  return {
    leads: String(c.leads),
    qualificados: String(c.qualificados),
    ganhos: String(c.ganhos),
    receita: dinheiro(c.receitaCentavos),
    custo: dinheiro(c.custoCentavos),
    custoLead:
      c.custoCentavos === null
        ? "sem acesso"
        : dividir(c.custoCentavos, c.leads) !== null
          ? formatarMoeda(dividir(c.custoCentavos, c.leads)!)
          : "não se aplica",
    custoContrato:
      c.custoCentavos === null
        ? "sem acesso"
        : dividir(c.custoCentavos, c.contratosPagos) !== null
          ? formatarMoeda(dividir(c.custoCentavos, c.contratosPagos)!)
          : "não se aplica",
  };
}

const TONS_ORIGEM: TomMock[] = [
  "dourado2",
  "dourado",
  "sucesso",
  "azul",
  "areia",
  "sensivel",
];

/** As maiores origens e o resto junto, nos tons do mockup. */
function fatiasPorOrigem(
  linhas: RelatorioMarketing["porOrigem"],
  valor: (l: RelatorioMarketing["porOrigem"][number]) => number,
): FatiaMock[] {
  const ordenadas = linhas
    .map((l) => ({ rotulo: ROTULO_ORIGEM[l.origem], v: valor(l) }))
    .filter((l) => l.v > 0)
    .sort((x, y) => y.v - x.v);
  const topo = ordenadas.slice(0, TONS_ORIGEM.length - 1);
  const resto = ordenadas.slice(TONS_ORIGEM.length - 1);
  const fatias = topo.map((l, i) => ({
    rotulo: l.rotulo,
    valor: l.v,
    tom: TONS_ORIGEM[i]!,
  }));
  if (resto.length > 0) {
    fatias.push({
      rotulo: "Outras origens",
      valor: resto.reduce((a, l) => a + l.v, 0),
      tom: TONS_ORIGEM[TONS_ORIGEM.length - 1]!,
    });
  }
  return fatias;
}

/** Texto do argumento do módulo, com os percentuais do próprio período. */
function argumentoDoModulo(r: RelatorioMarketing): string | null {
  if (!r.veValores) return null;
  const totalLeads = r.porOrigem.reduce((a, l) => a + l.leads, 0);
  const totalReceita = r.porOrigem.reduce(
    (a, l) => a + (l.receitaCentavos ?? 0),
    0,
  );
  if (totalLeads === 0 || totalReceita === 0) return null;
  const pct = (n: number, t: number) => Math.round((n / t) * 100);
  const maisLeads = [...r.porOrigem].sort((x, y) => y.leads - x.leads)[0]!;
  const maisReceita = [...r.porOrigem].sort(
    (x, y) => (y.receitaCentavos ?? 0) - (x.receitaCentavos ?? 0),
  )[0]!;
  const frase = (l: typeof maisLeads) =>
    `${ROTULO_ORIGEM[l.origem]} traz ${pct(l.leads, totalLeads)}% dos leads e ${pct(l.receitaCentavos ?? 0, totalReceita)}% da receita.`;
  return maisLeads.origem === maisReceita.origem
    ? frase(maisLeads)
    : `${frase(maisLeads)} ${frase(maisReceita)}`;
}

/** Aba "Visão geral": período, origem dos leads e da receita, desempenho por origem e custos. */
export function RelatorioMarketingTela({
  relatorio,
  anterior = null,
  limiarAmostra = null,
}: {
  relatorio: RelatorioMarketing;
  /** Mesmo relatório no período anterior, para a variação dos números. */
  anterior?: RelatorioMarketing | null;
  /** `parametro.metricas_amostra_minima`; nulo desliga a nota de amostra pequena. */
  limiarAmostra?: number | null;
}) {
  if (relatorio.total.leads === 0 && !relatorio.total.receitaCentavos)
    return <VazioPeriodo />;
  const t = relatorio.total;
  const leadsPorOrigem = fatiasPorOrigem(relatorio.porOrigem, (l) => l.leads);
  const receitaPorOrigem = fatiasPorOrigem(
    relatorio.porOrigem,
    (l) => l.receitaCentavos ?? 0,
  );
  const argumento = argumentoDoModulo(relatorio);
  const cplPorCanal = relatorio.porCanal
    .map((c) => ({ nome: c.nome, cpl: dividir(c.custoCentavos, c.leads) }))
    .filter((c) => c.cpl !== null);
  return (
    <div className="flex flex-col gap-3.5">
      <Indicadores
        relatorio={relatorio}
        anterior={anterior}
        limiarAmostra={limiarAmostra}
      />

      <p
        className="text-tinta-70 max-w-[64ch] text-[13px] leading-[1.6]"
        data-teste="frase-relatorio"
      >
        {fraseRelatorio(relatorio)}
      </p>

      {relatorio.soElegiveis ? (
        <p className="text-tinta-50 max-w-[64ch] text-[11.5px] leading-[1.6]">
          Este relatório conta só famílias que podem receber contato de
          marketing. A receita e o custo aparecem para a diretoria e o
          financeiro.
        </p>
      ) : null}

      <Grade colunas={2} data-tour="/marketing:origens">
        <CartaoGrafico titulo="Leads por origem" nota="no período">
          {leadsPorOrigem.length === 0 ? (
            <SemDado>
              Nenhum lead neste período. Quando uma família escrever, a origem
              aparece aqui.
            </SemDado>
          ) : (
            <RoscaMock
              rotulo="Leads por origem"
              centro={String(t.leads)}
              sub="leads"
              fatias={leadsPorOrigem}
            />
          )}
        </CartaoGrafico>
        <CartaoGrafico
          titulo="Receita por origem"
          nota="a mesma base, outra ordem"
        >
          {!relatorio.veValores ? (
            <SemDado>
              A receita aparece para a diretoria e o financeiro.
            </SemDado>
          ) : receitaPorOrigem.length === 0 ? (
            <SemDado>
              Nenhum pagamento confirmado neste período. Quando um contrato for
              pago, a origem dele aparece aqui.
            </SemDado>
          ) : (
            <RoscaMock
              rotulo="Receita por origem"
              formato="moeda"
              centro={formatarMoedaCurta(t.receitaCentavos ?? 0).replace(
                "R$ ",
                "R$",
              )}
              sub="receita"
              fatias={receitaPorOrigem}
            />
          )}
        </CartaoGrafico>
      </Grade>

      {argumento ? (
        <Nota>
          <b>Compare os dois gráficos acima.</b> {argumento} Quem olha só os
          leads não vê essa diferença; é a receita que mostra para qual canal
          vale mandar a verba.
        </Nota>
      ) : null}

      <BlocoTabela
        titulo="Desempenho por origem"
        idTour="/marketing:tabela"
        direita="Da entrada do lead até o contrato"
      >
        {relatorio.porOrigem.length === 0 ? (
          <CardBody>
            <SemDado>
              Nenhuma origem neste período. Quando entrar um lead, ele aparece
              aqui na origem que o canal ou a indicação gravou.
            </SemDado>
          </CardBody>
        ) : (
          <TabelaOrigens relatorio={relatorio} />
        )}
      </BlocoTabela>

      <Grade colunas={3}>
        <CartaoGrafico titulo="Custo por lead por canal" nota="no período">
          {!relatorio.veValores ? (
            <SemDado>O custo aparece para a diretoria e o financeiro.</SemDado>
          ) : cplPorCanal.length === 0 ? (
            <SemDado>
              Sem custo lançado e lead no mesmo canal para dividir. O custo se
              lança na aba Canais e custos.
            </SemDado>
          ) : (
            <BarrasMock
              altura={160}
              larguraInicial={340}
              formato="moeda"
              rotulo="Custo por lead de cada canal, em reais"
              rotulos={cplPorCanal.map((c) => c.nome)}
              series={[
                {
                  nome: "Custo por lead",
                  tom: "aviso",
                  valores: cplPorCanal.map((c) => c.cpl ?? 0),
                },
              ]}
            />
          )}
        </CartaoGrafico>
        <CartaoGrafico titulo="Investimento × receita" nota="no período">
          {!relatorio.veValores ? (
            <SemDado>
              O investimento e a receita aparecem para a diretoria e o
              financeiro.
            </SemDado>
          ) : (
            <BarrasMock
              altura={160}
              larguraInicial={340}
              formato="moeda"
              rotulo="Investimento e receita do período, em reais"
              rotulos={["Período"]}
              series={[
                {
                  nome: "Investido",
                  tom: "alerta",
                  valores: [t.custoCentavos ?? 0],
                },
                {
                  nome: "Receita",
                  tom: "sucesso",
                  valores: [t.receitaCentavos ?? 0],
                },
              ]}
            />
          )}
        </CartaoGrafico>
        <CartaoGrafico titulo="Tempo até o contrato" nota="dias, por origem">
          <SemDado>
            O sistema ainda não mede os dias entre o lead e o contrato por
            origem. Quando medir, as barras aparecem aqui.
          </SemDado>
        </CartaoGrafico>
      </Grade>
    </div>
  );
}

/** Tabela "Desempenho por origem" do mockup, com os números do período. */
function TabelaOrigens({ relatorio }: { relatorio: RelatorioMarketing }) {
  const valores = relatorio.veValores;
  return (
    <TabelaLista
      className={CLASSE_TABELA}
      rotulo="Leads e receita por origem"
      colunas={[
        { chave: "nome", rotulo: "Origem", principal: true },
        { chave: "leads", rotulo: "Leads", numerica: true },
        { chave: "qualificados", rotulo: "Qualificados", numerica: true },
        { chave: "ganhos", rotulo: "Contratos", numerica: true },
        { chave: "conversao", rotulo: "Conversão", numerica: true },
        ...(valores
          ? [
              { chave: "custo", rotulo: "Investimento", numerica: true },
              { chave: "cac", rotulo: "Custo por cliente", numerica: true },
              { chave: "receita", rotulo: "Receita", numerica: true },
            ]
          : []),
      ]}
      linhas={relatorio.porOrigem.map((o) => {
        const cac = dividir(o.custoCentavos, o.contratosPagos);
        return {
          id: o.origem,
          valores: {
            nome: (
              <span className="font-semibold">{ROTULO_ORIGEM[o.origem]}</span>
            ),
            leads: String(o.leads),
            qualificados: String(o.qualificados),
            ganhos: String(o.ganhos),
            conversao:
              o.leads > 0
                ? formatarPct((o.ganhos / o.leads) * 100)
                : "sem número",
            custo: dinheiro(o.custoCentavos),
            cac: cac === null ? "sem número" : formatarMoeda(cac),
            receita:
              o.receitaCentavos === null || o.receitaCentavos === 0
                ? "sem número"
                : formatarMoeda(o.receitaCentavos),
          },
        };
      })}
    />
  );
}

/** Aba "Canais e custos": as tabelas por origem e por canal. */
export function TabelasCanaisMarketing({
  relatorio,
}: {
  relatorio: RelatorioMarketing;
}) {
  const colunasBase = [
    { chave: "nome", rotulo: "", principal: true },
    { chave: "leads", rotulo: "Leads", numerica: true },
    { chave: "qualificados", rotulo: "Qualificados", numerica: true },
    { chave: "ganhos", rotulo: "Com contrato", numerica: true },
  ];
  const colunasValores = relatorio.veValores
    ? [
        { chave: "receita", rotulo: "Receita", numerica: true },
        { chave: "custo", rotulo: "Custo", numerica: true },
        { chave: "custoLead", rotulo: "Custo por lead", numerica: true },
        {
          chave: "custoContrato",
          rotulo: "Custo por contrato",
          numerica: true,
        },
      ]
    : [];
  return (
    <div className="flex flex-col gap-3.5">
      <BlocoTabela
        titulo="Por canal"
        direita="Leads, receita e custo de cada canal de captação"
      >
        {relatorio.porCanal.length === 0 ? (
          <CardBody>
            <SemDado>
              Nenhum canal ainda. Crie um canal abaixo, em Links por canal, para
              começar a medir de onde as famílias chegam.
            </SemDado>
          </CardBody>
        ) : (
          <TabelaLista
            className={CLASSE_TABELA}
            rotulo="Leads e receita por canal"
            colunas={[
              ...colunasBase.map((c) =>
                c.chave === "nome" ? { ...c, rotulo: "Canal" } : c,
              ),
              ...colunasValores,
            ]}
            linhas={relatorio.porCanal.map((c) => ({
              id: c.canalId,
              valores: {
                nome: `${c.nome} (${c.codigo})`,
                ...celulasValores(c),
              },
            }))}
          />
        )}
      </BlocoTabela>
    </div>
  );
}
