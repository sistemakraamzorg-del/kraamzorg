import type { Metadata } from "next";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { AvisoAcesso } from "@/components/shell/aviso-acesso";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { BarraPeriodo } from "@/components/blocos/barra-periodo";
import { Nota } from "@/components/mockup";
import { dataBr, resolverPeriodo, type BuscaPeriodo } from "@/lib/periodo";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { buscaComMesAntigo } from "@/modules/financeiro/gestao/periodo";
import { PainelTela } from "@/modules/painel/componentes/painel-tela";
import { obterTelaPainel } from "@/modules/painel/dados";
import { fraseDoPainel, rotuloDoRecorte } from "@/modules/painel/textos";

export const metadata: Metadata = { title: "Resultados · Kraamzorg OS" };

/**
 * Painel da diretoria (P52, PRD 16.2): as cinco perguntas executivas
 * (comercial, marketing, operação, experiência e financeiro) com as metas da
 * Kraamzorg. Só a diretoria, em AAL2. Nenhum dado assistencial nem de família.
 */
export default async function PaginaPainel({
  searchParams,
}: {
  searchParams: Promise<BuscaPeriodo & { mes?: string }>;
}) {
  const hoje = hojeBrasilia();
  const busca = buscaComMesAntigo(await searchParams, hoje);
  const usuario = await exigirSessao("/painel");
  const periodo = resolverPeriodo(busca, "mes", hoje);

  let tela: Awaited<ReturnType<typeof obterTelaPainel>> | null = null;
  try {
    tela = await obterTelaPainel(usuario, periodo);
  } catch (erro) {
    console.error(
      "[tela-erro] /painel",
      erro instanceof Error ? erro.message : erro,
    );
    tela = null;
  }

  return (
    <>
      <CabecalhoTela
        titulo="Resultados"
        subtitulo={
          tela?.situacao === "ok"
            ? fraseDoPainel(
                tela.dados.atual,
                rotuloDoRecorte(tela.dados.recorte.atual),
                tela.dados.recorte.metaProporcional,
              )
            : "Vendas, marketing, operação, experiência e financeiro do período, com as metas da Kraamzorg."
        }
        lateral={
          <div data-tour="/painel:mes" className="w-full min-w-0 lg:w-auto">
            <BarraPeriodo
              caminho="/painel"
              periodo={periodo}
              busca={busca}
              hoje={hoje}
            />
          </div>
        }
      />
      <div className="flex flex-col gap-3.5 pt-6">
        {tela?.situacao === "ok" &&
        (tela.dados.recorte.atual.desde !== periodo.desde ||
          tela.dados.recorte.atual.ate !== periodo.ate ||
          tela.dados.recorte.anterior.desde !== periodo.anterior.desde ||
          tela.dados.recorte.anterior.ate !== periodo.anterior.ate) ? (
          <Nota>
            O painel fecha por mês: os números vão de{" "}
            {dataBr(tela.dados.recorte.atual.desde)} a{" "}
            {dataBr(tela.dados.recorte.atual.ate)}, comparados a{" "}
            {dataBr(tela.dados.recorte.anterior.desde)} a{" "}
            {dataBr(tela.dados.recorte.anterior.ate)}.
          </Nota>
        ) : null}
        {!tela ? (
          <FaixaAlerta variante="erro" titulo="O painel não abriu agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : tela.situacao === "ok" ? (
          <PainelTela dados={tela.dados} />
        ) : (
          <AvisoAcesso
            situacao={tela.situacao}
            caminho="/painel"
            aalPossivel={usuario.aalPossivel}
            motivoMfa="O painel reúne números de vendas e de dinheiro, por isso pede o código do aplicativo de verificação antes de abrir."
            motivoPapel="O painel executivo é da diretoria."
            tituloPapel="O painel não faz parte da sua função"
          />
        )}
      </div>
    </>
  );
}
