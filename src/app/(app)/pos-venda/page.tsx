import type { Metadata } from "next";
import Link from "next/link";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import {
  obterTelaAvaliacoes,
  type TelaAvaliacoes,
} from "@/modules/operacao/avaliacoes/dados";
import {
  BlocoAvaliacoesDe,
  ListaAvaliacoesEquipe,
} from "@/modules/operacao/avaliacoes/componentes/avaliacoes-enfermeira";
import { ListaPosVendaTela } from "@/modules/operacao/ocorrencias/componentes/lista-pos-venda";
import {
  obterTelaPosVenda,
  situacaoPosVenda,
  type TelaPosVenda,
} from "@/modules/operacao/ocorrencias/dados-pos-venda";

export const metadata: Metadata = { title: "Pós-venda · Kraamzorg OS" };

/**
 * Pós-venda, pipeline 4 (P42): a pesquisa de cada família que terminou o
 * acompanhamento, a nota e a ação que vem depois. Coordenação e diretoria.
 */
export default async function PaginaPosVenda({
  searchParams,
}: {
  searchParams: Promise<{ situacao?: string; enfermeira?: string }>;
}) {
  const { situacao: busca, enfermeira } = await searchParams;
  const alvo = /^[0-9a-f-]{36}$/.test(enfermeira ?? "") ? enfermeira! : null;
  const situacao = situacaoPosVenda(busca);
  await exigirSessao("/pos-venda");

  let tela: TelaPosVenda | null = null;
  try {
    tela = await obterTelaPosVenda(situacao);
  } catch {
    tela = null;
  }

  // Avaliações por enfermeira (0067): resumo de todas; com ?enfermeira=, os comentários dela.
  let avaliacoes: TelaAvaliacoes | null = null;
  if (tela && tela.situacao === "ok") {
    try {
      avaliacoes = await obterTelaAvaliacoes(alvo);
    } catch {
      avaliacoes = null;
    }
  }
  const resumoAlvo =
    avaliacoes?.situacao === "ok" && alvo
      ? avaliacoes.avaliacoes.resumo.find((r) => r.profissionalId === alvo)
      : undefined;

  return (
    <>
      <CabecalhoTela
        sobretitulo="Operação"
        titulo="Pós-venda"
        subtitulo="A pesquisa de cada família que terminou o acompanhamento, a nota e o que vem depois."
      />
      <div className="flex flex-col gap-6 pt-6">
        {!tela ? (
          <FaixaAlerta variante="erro" titulo="O pós-venda não abriu agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : tela.situacao === "sem_permissao" ? (
          <FaixaAlerta
            variante="info"
            titulo="O pós-venda não faz parte da sua função"
          >
            O pós-venda é da coordenação e da diretoria.
          </FaixaAlerta>
        ) : (
          <ListaPosVendaTela
            lista={tela.lista}
            situacao={situacao}
            npsMensal={tela.npsMensal}
          />
        )}
        {avaliacoes?.situacao === "ok" ? (
          <section aria-labelledby="avaliacoes" className="flex flex-col gap-3">
            <h2
              id="avaliacoes"
              className="font-titulo text-1 text-texto font-normal"
            >
              {resumoAlvo
                ? `Avaliações de ${resumoAlvo.nome}`
                : "Avaliações por enfermeira"}
            </h2>
            {resumoAlvo ? (
              <>
                <Link
                  href="/pos-venda"
                  className="text-apoio text-texto-2 underline"
                >
                  Voltar para todas as enfermeiras
                </Link>
                <BlocoAvaliacoesDe
                  resumo={resumoAlvo}
                  itens={avaliacoes.avaliacoes.itens}
                />
              </>
            ) : (
              <ListaAvaliacoesEquipe
                resumo={avaliacoes.avaliacoes.resumo}
                base="/pos-venda"
              />
            )}
          </section>
        ) : null}
      </div>
    </>
  );
}
