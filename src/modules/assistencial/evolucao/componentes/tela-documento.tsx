import {restrito} from "../modo130";
import {Conferencia as Autorizacoes} from "./autorizacoes";
import { Conferencia } from "./conferencia";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { formatarData } from "@/lib/formatacao";
import type { TelaDocumento } from "../dados";
import { slugDoDocumento } from "../documento";
import { montarRotina, separarCampos } from "../rotina";
import { AudiosDoAtendimento } from "./audios-do-atendimento";
import { DiaADia } from "./dia-a-dia";
import { painelDoPeriodo, textoLivreDe } from "../final";
import { EvolucaoFinal } from "./evolucao-final";

type TelaOk = Extract<TelaDocumento, { situacao: "ok" }>;

/**
 * Um documento da evolução final, para a coordenação (`/evolucoes/...`) e
 * para a enfermeira (`/minhas-evolucoes/...`): o texto livre, o painel do
 * período para consulta e, depois da aprovação, o Compartilhar relatório
 * (reunião de 15/10) e o PDF, e os áudios gravados nas visitas (0074). O nome da família aparece só aqui, dentro da página.
 */
export function TelaDocumentoEvolucao({
  tela,
  base,
  ehCoordenacao,
}: {
  tela: TelaOk;
  base: "/evolucoes" | "/minhas-evolucoes";
  ehCoordenacao: boolean;
}) {
  const { detalhe, documento } = tela;
  const slug = slugDoDocumento({
    tipo: documento.tipo,
    bebeOrdem: documento.bebeOrdem,
  });
  const acompanhamentoId = tela.base.acompanhamento.id;
  const periodo = tela.base.acompanhamento;
  // Nenhum campo do checklist registrado em dia nenhum: a evolução nasce vazia.
  const semChecklist =
    separarCampos(montarRotina(tela.base).grupos).totalComRegistro === 0;

  const voltar = (
    <Link
      href={base}
      className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
      Evoluções
    </Link>
  );

  return (
    <>
      {voltar}
      <div className="flex flex-col gap-6 pt-2">
        <header className="rounded-3 border-linha bg-superficie shadow-1 flex items-start gap-4 border p-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="font-titulo text-texto text-[19px] font-light">
              {documento.rotulo}
            </h1>
            <p className="text-corpo text-texto-2">
              {tela.base.familiaNome}
              {periodo.inicio && periodo.fim ? (
                <>
                  , de{" "}
                  <span className="font-mono">
                    {formatarData(periodo.inicio)}
                  </span>{" "}
                  a{" "}
                  <span className="font-mono">{formatarData(periodo.fim)}</span>
                </>
              ) : null}
              .
            </p>
          </div>
        </header>

        {semChecklist ? (
          <FaixaAlerta
            variante="info"
            titulo="Os checklists dessa família ainda não foram registrados"
          >
            O painel de consulta ao lado da evolução vem do checklist de cada
            visita. Sem ele, o painel fica vazio; o texto continua livre.{" "}
            <a
              href="#checklist-dias-titulo"
              className="text-texto font-semibold underline decoration-1 underline-offset-4"
            >
              Ver quais dias faltam e onde a enfermeira preenche
            </a>
            .
          </FaixaAlerta>
        ) : null}

        <EvolucaoFinal restrito={restrito()}
          acompanhamentoId={acompanhamentoId}
          documento={slug}
          rotulo={documento.rotulo}
          detalhe={detalhe}
          texto={textoLivreDe(detalhe?.conteudo)}
          painel={painelDoPeriodo(tela.base, documento.tipo, documento.bebeId)}
          ehCoordenacao={ehCoordenacao}
          caminhoPdf={`${base}/${acompanhamentoId}/${slug}/pdf`}
        />

        {ehCoordenacao && detalhe && (restrito()?<Autorizacoes id={detalhe.id} versao={detalhe.versao} aprovado={detalhe.status==="aprovado"}/>:<Conferencia key={detalhe.id} id={detalhe.id} />)}
        <DiaADia base={tela.base} />
        {tela.audios ? (
          <AudiosDoAtendimento
            dados={tela.audios}
            podeTranscrever={ehCoordenacao && tela.audios.transcricaoAtiva}
          />
        ) : null}
      </div>
    </>
  );
}
