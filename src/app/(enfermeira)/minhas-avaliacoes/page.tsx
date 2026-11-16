import type { Metadata } from "next";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import {
  obterTelaAvaliacoes,
  type TelaAvaliacoes,
} from "@/modules/operacao/avaliacoes/dados";
import { BlocoAvaliacoesDe } from "@/modules/operacao/avaliacoes/componentes/avaliacoes-enfermeira";

export const metadata: Metadata = { title: "Minhas avaliações · Kraamzorg OS" };

/**
 * O que as famílias disseram na pesquisa sobre a enfermeira que logou (0067):
 * a média e os comentários, só com o mês, nunca o nome da família.
 */
export default async function PaginaMinhasAvaliacoes() {
  await exigirSessao("/minhas-avaliacoes");
  let tela: TelaAvaliacoes | null = null;
  try {
    tela = await obterTelaAvaliacoes();
  } catch {
    tela = null;
  }
  return (
    <>
      <CabecalhoTela
        titulo="Minhas avaliações"
        subtitulo="O que as famílias contaram na pesquisa sobre o seu cuidado."
      />
      <div className="pt-6">
        {!tela ? (
          <FaixaAlerta variante="erro" titulo="As avaliações não abriram agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : tela.situacao === "sem_permissao" ? (
          <FaixaAlerta
            variante="info"
            titulo="Não achamos o seu cadastro de enfermeira"
          >
            Fale com a coordenação para ligar o seu login ao cadastro da equipe.
          </FaixaAlerta>
        ) : (
          <BlocoAvaliacoesDe
            resumo={tela.avaliacoes.resumo[0]}
            itens={tela.avaliacoes.itens}
          />
        )}
      </div>
    </>
  );
}
