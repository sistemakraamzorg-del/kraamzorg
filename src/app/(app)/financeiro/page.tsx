import type { Metadata } from "next";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { AvisoAcesso } from "@/components/shell/aviso-acesso";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { BarraPeriodo } from "@/components/blocos/barra-periodo";
import { resolverPeriodo, type BuscaPeriodo } from "@/lib/periodo";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { obterTelaVisaoFinanceira } from "@/modules/financeiro/gestao/dados";
import { buscaComMesAntigo } from "@/modules/financeiro/gestao/periodo";
import { NavegacaoFinanceiro } from "@/modules/financeiro/gestao/componentes/navegacao-financeiro";
import {
  VisaoFinanceiraTela,
  fraseDoMes,
} from "@/modules/financeiro/gestao/componentes/visao-financeira";

export const metadata: Metadata = { title: "Financeiro · Kraamzorg OS" };

/**
 * Financeiro (P46): DRE gerencial do período (padrão "Este mês", porque o
 * fechamento é mensal), inadimplência e previsão de recebimentos. Financeiro
 * e diretoria, em AAL2 (PRD 13).
 */
export default async function PaginaFinanceiro({
  searchParams,
}: {
  searchParams: Promise<BuscaPeriodo & { mes?: string }>;
}) {
  const hoje = hojeBrasilia();
  const busca = buscaComMesAntigo(await searchParams, hoje);
  const usuario = await exigirSessao("/financeiro");
  const periodo = resolverPeriodo(busca, "mes", hoje);

  let tela: Awaited<ReturnType<typeof obterTelaVisaoFinanceira>> | null = null;
  try {
    tela = await obterTelaVisaoFinanceira(usuario, periodo);
  } catch (erro) {
    console.error(
      "[tela-erro] /financeiro",
      erro instanceof Error ? erro.message : erro,
    );
    tela = null;
  }

  return (
    <>
      <CabecalhoTela
        sobretitulo="Visão do período"
        titulo="Financeiro"
        subtitulo={
          tela?.situacao === "ok"
            ? fraseDoMes(tela.dados)
            : "O que entrou, o que saiu e o que ainda vai entrar."
        }
        lateral={
          <BarraPeriodo
            caminho="/financeiro"
            periodo={periodo}
            busca={busca}
            hoje={hoje}
          />
        }
      />
      <div className="flex flex-col gap-3.5 pt-6">
        <div
          data-tour="/financeiro:abas"
          className="flex flex-wrap items-center gap-3"
        >
          {/* As abas mensais (despesas, equipe) abrem no mês do fim do período. */}
          <NavegacaoFinanceiro
            atual="/financeiro"
            mes={`${periodo.ate.slice(0, 7)}-01`}
          />
        </div>
        {!tela ? (
          <FaixaAlerta variante="erro" titulo="O financeiro não abriu agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : tela.situacao === "ok" ? (
          <VisaoFinanceiraTela v={tela.dados} />
        ) : (
          <AvisoAcesso
            situacao={tela.situacao}
            caminho="/financeiro"
            aalPossivel={usuario.aalPossivel}
            motivoMfa="O financeiro mostra valores e pagamentos, por isso pede o código do aplicativo de verificação antes de abrir."
            motivoPapel="O financeiro é da equipe financeira e da diretoria. O comercial vê a situação de cada cobrança no contrato da família."
            tituloPapel="O financeiro não faz parte da sua função"
          />
        )}
      </div>
    </>
  );
}
