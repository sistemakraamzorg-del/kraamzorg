import type { Metadata } from "next";
import { z } from "zod";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { ChaveDeCasa } from "@/components/ilustracoes";
import {
  Card,
  CardBody,
  CardHead,
  Kpi,
  Nota,
  classesChip,
} from "@/components/mockup";
import { BarrasHorizontais } from "@/components/graficos/barras-horizontais";
import { cn } from "@/lib/utils";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { BarraPeriodo } from "@/components/blocos/barra-periodo";
import { buscaDoPeriodo, resolverPeriodo } from "@/lib/periodo";
import { calcularVariacao, lerLimiarAmostra } from "@/lib/periodo/variacao";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import {
  eDataValida,
  hojeEmBrasilia,
  inicioDaSemana,
  somarDias,
} from "@/lib/agenda/datas";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { OcupacaoSemana } from "@/lib/dados/tipos-operacao";
import {
  GradeEscala,
  LegendaGrade,
  MapaOcupacao,
} from "@/modules/operacao/equipe/componentes/grade-escala";
import { rotuloSemana } from "@/modules/operacao/equipe/componentes/semana-equipe";
import {
  carregarEscala,
  carregarVisitasDoPeriodo,
  type EscalaTela,
} from "@/modules/operacao/equipe/dados";

export const metadata: Metadata = { title: "Escala da semana · Kraamzorg OS" };

type Pesquisa = Record<string, string | string[] | undefined>;
const um = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? null;

/**
 * Escala semanal (P37 item 5): sete dias por dois turnos para cada
 * enfermeira, com visita, folga e reservada, e o conflito ou a sobrecarga
 * marcados. [v4.8] Sem o indicador de dias de profissional na semana (as
 * profissionais não têm vínculo de jornada, PRD 3.4) e sem backup (D-25). Calculada das visitas, das designações e dos
 * bloqueios; nada é digitado.
 *
 * Métricas de 19/12: a grade, as ausências e os conflitos continuam na semana
 * das setas (`?semana=`); o período da barra vale só para as visitas por
 * profissional (indicador com variação e gráfico de carga).
 */
export default async function PaginaEscala({
  searchParams,
}: {
  searchParams: Promise<Pesquisa>;
}) {
  await exigirSessao("/equipe");
  const pesquisa = await searchParams;
  const hoje = hojeEmBrasilia();
  const pedida = um(pesquisa.semana);
  const semana = inicioDaSemana(pedida && eDataValida(pedida) ? pedida : hoje);
  const pracaPedida = um(pesquisa.praca);
  const regiaoId =
    pracaPedida && z.uuid().safeParse(pracaPedida).success ? pracaPedida : null;

  const periodo = resolverPeriodo(pesquisa, "30d");
  const comPeriodo = `&${buscaDoPeriodo(periodo)}`;

  const [visitas, limiarAmostra] = await Promise.all([
    carregarVisitasDoPeriodo(periodo).catch((erro) => {
      console.error(
        "[tela-erro] /equipe/escala visitas do período",
        erro instanceof Error ? erro.message : erro,
      );
      return null;
    }),
    obterRepositorios()
      .then((r) => lerLimiarAmostra(r.configuracoes))
      .catch(() => null),
  ]);

  let tela: EscalaTela | null = null;
  try {
    tela = await carregarEscala({ semana, regiaoId });
  } catch (erro) {
    console.error(
      "[tela-erro] /equipe/escala",
      erro instanceof Error ? erro.message : erro,
    );
    tela = null;
  }

  let ocupacao: OcupacaoSemana[] = [];
  try {
    const { operacao } = await obterRepositorios();
    ocupacao = (await operacao.radar(null)).ocupacao;
  } catch (erro) {
    console.error(
      "[tela-erro] /equipe/escala ocupação",
      erro instanceof Error ? erro.message : erro,
    );
  }

  const anterior = somarDias(semana, -7);
  const proxima = somarDias(semana, 7);
  const fim = somarDias(semana, 6);
  const sufixo =
    (regiaoId ? `&praca=${encodeURIComponent(regiaoId)}` : "") + comPeriodo;

  const linhas = tela?.escala.profissionais ?? [];
  const todosOsDias = linhas.flatMap((l) => l.dias);
  const folgas = todosOsDias.filter((d) => d.folga).length;
  const comFolga = linhas.filter((l) => l.dias.some((d) => d.folga)).length;
  const conflitos = todosOsDias.filter(
    (d) => d.manha.conflito || d.tarde.conflito,
  ).length;
  const sobrecargas = todosOsDias.filter((d) => d.sobrecarga).length;
  // Visitas do período das profissionais da grade (respeita a praça).
  const somar = (mapa: Map<string, number>) =>
    linhas.reduce((t, l) => t + (mapa.get(l.profissionalId) ?? 0), 0);
  // ponytail: em ordem de nome, não de quantidade (escala é sensível, ninguém vira ranking).
  const carga = visitas
    ? linhas
        .map((l) => {
          const n = visitas.atual.get(l.profissionalId) ?? 0;
          return {
            id: l.profissionalId,
            rotulo: l.nome,
            valor: n,
            valorTexto: n === 1 ? "1 visita" : `${n} visitas`,
          };
        })
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"))
    : [];

  const chip = cn(
    classesChip(),
    "min-h-toque justify-center no-underline lg:min-h-8",
  );

  return (
    <>
      <CabecalhoTela
        titulo="Escala da semana"
        subtitulo={`De ${rotuloSemana(semana, fim)}. Calculada das visitas, das ofertas aceitas e das folgas; nada é digitado.`}
        lateral={
          <BarraPeriodo
            caminho="/equipe/escala"
            periodo={periodo}
            busca={pesquisa}
            hoje={hojeBrasilia()}
          />
        }
      />
      <div className="flex flex-col gap-3.5 pt-4">
        <div className="flex flex-wrap items-center gap-[9px]">
          <Link
            href={`/equipe?${buscaDoPeriodo(periodo)}`}
            className="text-tinta-70 hover:text-texto min-h-toque mr-auto -ml-1 inline-flex items-center gap-1.5 text-[12.5px] font-medium no-underline"
          >
            <ArrowLeft
              aria-hidden="true"
              className="size-4"
              strokeWidth={1.75}
            />
            Voltar para a equipe
          </Link>
          <Link
            href={`/equipe/escala?semana=${anterior}${sufixo}`}
            aria-label="Semana anterior"
            className={chip}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Link>
          <span className={chip}>{rotuloSemana(semana, fim)}</span>
          <Link
            href={`/equipe/escala?semana=${proxima}${sufixo}`}
            aria-label="Próxima semana"
            className={chip}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
          {semana !== inicioDaSemana(hoje) ? (
            <Link
              href={`/equipe/escala?${buscaDoPeriodo(periodo)}${regiaoId ? `&praca=${encodeURIComponent(regiaoId)}` : ""}`}
              className={chip}
            >
              Esta semana
            </Link>
          ) : null}
        </div>

        {!tela ? (
          <FaixaAlerta variante="erro" titulo="A escala não abriu agora">
            Nada foi alterado. Recarregue a página; se continuar, avise a equipe
            técnica.
          </FaixaAlerta>
        ) : (
          <>
            <Nota>
              <b>Como a enfermeira entra na escala?</b> A coordenação combina
              com ela e registra a designação depois do nascimento, no radar. As
              visitas aparecem aqui quando a alta é registrada. Nenhum dia é
              marcado à mão nesta tela.
            </Nota>

            <p className="text-tinta-50 text-[11.5px]">
              A grade, as ausências e os conflitos são da semana escolhida nas
              setas. As visitas por profissional seguem o período do alto da
              tela.
            </p>

            <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-3">
              <Kpi
                rotulo="Ausências previstas"
                valor={folgas}
                delta={
                  comFolga === 1
                    ? "de 1 profissional"
                    : `de ${comFolga} profissionais`
                }
              />
              <Kpi
                rotulo="Conflitos abertos"
                valor={conflitos}
                tomDelta={conflitos + sobrecargas > 0 ? "alerta" : "neutro"}
                delta={
                  sobrecargas === 0
                    ? "nenhum dia acima do limite"
                    : sobrecargas === 1
                      ? "1 dia acima do limite de visitas"
                      : `${sobrecargas} dias acima do limite de visitas`
                }
              />
              <Kpi
                rotulo="Visitas no período"
                valor={
                  visitas ? (
                    somar(visitas.atual)
                  ) : (
                    <span className="text-[18px]">Sem dado</span>
                  )
                }
                variacao={
                  visitas
                    ? calcularVariacao(
                        somar(visitas.atual),
                        somar(visitas.anterior),
                        { sensivel: true, limiarAmostra },
                      )
                    : undefined
                }
                delta={
                  visitas
                    ? "das profissionais desta escala"
                    : "as visitas do período não abriram agora"
                }
              />
            </div>

            <Card>
              <CardHead
                titulo="Escala da semana"
                direita={rotuloSemana(semana, fim)}
              />
              <CardBody>
                {linhas.length === 0 ? (
                  <EstadoVazio
                    nivelTitulo="h2"
                    ilustracao={<ChaveDeCasa tamanho={112} />}
                    titulo="Nenhuma enfermeira na escala"
                    texto="Quando houver enfermeiras ativas, cada uma aparece aqui com a semana dela."
                  />
                ) : (
                  <>
                    <GradeEscala linhas={linhas} hoje={hoje} />
                    <LegendaGrade />
                    {sobrecargas > 0 ? (
                      <Nota tom="alerta" className="mt-3.5 text-[11.5px]">
                        {`Há ${sobrecargas === 1 ? "1 dia" : `${sobrecargas} dias`} com mais de ${tela.escala.limiteVisitasDia} visitas para a mesma enfermeira. Abra a agenda para reagendar.`}
                      </Nota>
                    ) : null}
                  </>
                )}
              </CardBody>
            </Card>

            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
              <Card>
                <CardBody>
                  <div className="mb-3 flex items-baseline gap-[9px]">
                    <b className="text-[13px] font-semibold">
                      Carga por profissional
                    </b>
                    <span className="text-tinta-50 text-[11px]">
                      visitas no período
                    </span>
                  </div>
                  {!visitas ? (
                    <p className="text-tinta-50 text-[12.5px]">
                      As visitas do período não abriram agora. Recarregue a
                      página.
                    </p>
                  ) : carga.every((c) => c.valor === 0) ? (
                    <p className="text-tinta-50 text-[12.5px]">
                      Nenhuma visita neste período.
                    </p>
                  ) : (
                    <BarrasHorizontais
                      descricao="Visitas de cada enfermeira no período"
                      dados={carga}
                    />
                  )}
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <div className="mb-3 flex items-baseline gap-[9px]">
                    <b className="text-[13px] font-semibold">
                      Ocupação por praça e semana
                    </b>
                    <span className="text-tinta-50 text-[11px]">
                      projeção das próximas semanas
                    </span>
                  </div>
                  <MapaOcupacao ocupacao={ocupacao} />
                  <p className="text-tinta-50 mt-2.5 text-[11.5px]">
                    Âmbar acima do limite de alerta da praça, vermelho em 100%
                    ou mais.
                  </p>
                </CardBody>
              </Card>
            </div>
          </>
        )}
      </div>
    </>
  );
}
