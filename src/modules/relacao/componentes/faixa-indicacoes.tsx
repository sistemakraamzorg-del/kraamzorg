import { Card, CardBody, Kpi, Nota } from "@/components/mockup";
import { BarrasHorizontais } from "@/components/graficos";
import { VazioPeriodo } from "@/components/blocos/vazio-periodo";
import { calcularVariacao } from "@/lib/periodo/variacao";
import type {
  ListaParceiros,
  RelatorioIndicacoes,
} from "@/lib/dados/tipos-relacao";
import { CabecalhoGrafico } from "./faixa-resumo";

/**
 * Topo de Indicações no desenho do mockup (v-indicacoes): aviso da vedação
 * ética, quatro indicadores e os dois gráficos. Só o que o banco tem: não há
 * série mensal nem receita indicada, e os dois blocos dizem isso. Indicações e
 * contratos seguem o período da tela (com a variação contra o anterior);
 * parceiros ativos é o estado de hoje, sem data para filtrar.
 */
export function FaixaIndicacoes({
  lista,
  relatorio,
  anterior = null,
  limiarAmostra = null,
}: {
  lista: ListaParceiros;
  relatorio: RelatorioIndicacoes | null;
  anterior?: RelatorioIndicacoes | null;
  limiarAmostra?: number | null;
}) {
  const medicos = relatorio?.porMedico ?? [];
  const familias = relatorio?.porPromotora ?? [];
  const soma = (xs: { indicacoes: number }[]) =>
    xs.reduce((t, x) => t + x.indicacoes, 0);
  const contratos = (xs: { contratos: number }[]) =>
    xs.reduce((t, x) => t + x.contratos, 0);
  const porMedica = soma(medicos);
  const porFamilia = soma(familias);
  const total = relatorio?.total ?? porMedica + porFamilia;
  const viraram = contratos(medicos) + contratos(familias);
  const totalAntes = anterior ? anterior.total : null;
  const viraramAntes = anterior
    ? contratos(anterior.porMedico) + contratos(anterior.porPromotora)
    : null;
  const opcoes = { sentido: "maior-melhor" as const, limiarAmostra };
  const conversao =
    total > 0
      ? `${((100 * viraram) / total).toFixed(1).replace(".", ",")}%`
      : null;
  const ativos = lista.parceiros.filter((p) => p.estado === "ativo");
  const obstetras = ativos.filter((p) => p.especialidade === "obstetra").length;
  const pediatras = ativos.filter((p) => p.especialidade === "pediatra").length;
  const qualificadas = medicos.reduce((t, m) => t + m.qualificadas, 0);
  const etapas = [
    { rotulo: "Indicações", valor: porMedica, cor: "bg-dourado-vivo" },
    { rotulo: "Qualificadas", valor: qualificadas, cor: "bg-azul-vivo" },
    {
      rotulo: "Contratos",
      valor: contratos(medicos),
      cor: "bg-sucesso-vivo",
    },
  ];
  const maior = Math.max(...etapas.map((e) => e.valor), 1);

  return (
    <>
      <Nota tom="alerta">
        <b>Parceria não tem contrapartida financeira</b>
        {lista.aviso ? ` ${lista.aviso}` : null}
      </Nota>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        <Kpi
          rotulo="Indicações recebidas"
          valor={total}
          variacao={calcularVariacao(total, totalAntes, opcoes)}
          delta="no período"
        />
        <Kpi
          rotulo="Viraram contrato"
          valor={viraram}
          variacao={calcularVariacao(viraram, viraramAntes, opcoes)}
          delta={
            conversao ? `${conversao} de conversão` : "sem indicação ainda"
          }
          tomDelta={conversao ? "ok" : "neutro"}
        />
        <Kpi
          rotulo="Parceiros médicos ativos"
          valor={ativos.length}
          delta={`hoje: ${obstetras} ${obstetras === 1 ? "obstetra" : "obstetras"} · ${pediatras} ${pediatras === 1 ? "pediatra" : "pediatras"}`}
        />
        <Kpi
          rotulo="Receita indicada"
          valor="sem dado"
          delta="o valor por origem ainda não é calculado aqui"
        />
      </div>
      {relatorio && total === 0 ? (
        <VazioPeriodo />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          <Card>
            <CardBody>
              <CabecalhoGrafico
                titulo="Funil da indicação médica"
                nota="no período"
              />
              {porMedica === 0 ? (
                <p className="rounded-2 bg-areia-clara text-corpo text-texto-2 px-4 py-6">
                  Quando você registrar uma indicação de um médico, o funil
                  aparece aqui.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {etapas.map((e) => (
                    <li
                      key={e.rotulo}
                      className="grid grid-cols-[110px_1fr_auto] items-center gap-2.5 text-[12.5px]"
                    >
                      <span>{e.rotulo}</span>
                      <span
                        aria-hidden="true"
                        className="bg-areia-clara h-[18px] overflow-hidden rounded-[4px]"
                      >
                        <i
                          className={`${e.cor} block h-full`}
                          style={{ width: `${(100 * e.valor) / maior}%` }}
                        />
                      </span>
                      <b className="font-mono">{e.valor}</b>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <CabecalhoGrafico
                titulo="Indicação de cliente × médica"
                nota="no período"
              />
              {porMedica + porFamilia === 0 ? (
                <p className="rounded-2 bg-areia-clara text-corpo text-texto-2 px-4 py-6">
                  Quando as indicações chegarem, o volume por origem aparece
                  aqui. A série mês a mês entra quando houver mais de um mês de
                  histórico.
                </p>
              ) : (
                <BarrasHorizontais
                  rotulo="Indicações por origem"
                  larguraRotulo="7rem"
                  itens={[
                    { rotulo: "Médica", valor: porMedica, tom: "dourado" },
                    { rotulo: "Cliente", valor: porFamilia, tom: "sucesso" },
                  ]}
                />
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
