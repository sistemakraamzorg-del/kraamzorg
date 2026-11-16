import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { gruposDe } from "@/lib/navegacao";
import { FormularioNovaSolicitacao } from "@/modules/suporte/solicitacoes/componentes/formularios";
import { listarSolicitacoes } from "@/modules/suporte/solicitacoes/repositorio";
import { TEXTOS_SOLICITACOES as T } from "@/modules/suporte/solicitacoes/textos";
import type { LimitesSolicitacao } from "@/modules/suporte/solicitacoes/tipos";

export const metadata: Metadata = { title: "Nova solicitação · Kraamzorg OS" };

/** Abrir uma solicitação (PRD 12). Os limites de tamanho vêm do parâmetro, pela lista. */
export default async function PaginaNovaSolicitacao() {
  const sessao = await exigirSessao("/mais/solicitacoes");
  let limites: LimitesSolicitacao | null = null;
  try {
    limites = (await listarSolicitacoes()).limites;
  } catch {
    limites = null;
  }
  // As telas que a própria pessoa abre, do registro de navegação.
  const telas = gruposDe(sessao.papeis).flatMap((grupo) =>
    grupo.itens.map((item) => ({ valor: item.caminho, rotulo: item.rotulo })),
  );

  return (
    <>
      <Link
        href="/mais/solicitacoes"
        className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
        {T.voltar}
      </Link>
      <CabecalhoTela titulo={T.nova} />
      <div className="pt-4">
        {limites ? (
          <FormularioNovaSolicitacao telas={telas} limites={limites} />
        ) : (
          <FaixaAlerta variante="erro" titulo="A solicitação não abriu agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        )}
      </div>
    </>
  );
}
