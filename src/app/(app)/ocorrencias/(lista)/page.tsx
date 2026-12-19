import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { BarraPeriodo } from "@/components/blocos/barra-periodo";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { buscaDoPeriodo, resolverPeriodo } from "@/lib/periodo";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { ListaOcorrenciasTela } from "@/modules/operacao/ocorrencias/componentes/lista-ocorrencias";
import {
  obterTelaListaOcorrencias,
  situacaoDaBusca,
  type TelaListaOcorrencias,
} from "@/modules/operacao/ocorrencias/dados";

export const metadata: Metadata = { title: "Ocorrências · Kraamzorg OS" };

/**
 * Ocorrências (P42, PRD 6.6): o que a equipe abriu ou a pesquisa gerou, com
 * responsável, prazo de resposta e histórico. As privadas só aparecem para a
 * coordenação e a diretoria. O período recorta pela data em que a ocorrência
 * foi aberta; a variação é sempre neutra (contexto sensível, ficha de 19/12).
 */
export default async function PaginaOcorrencias({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const busca = await searchParams;
  const situacao = situacaoDaBusca(
    typeof busca.situacao === "string" ? busca.situacao : undefined,
  );
  const periodo = resolverPeriodo(busca, "30d");
  await exigirSessao("/ocorrencias");

  let tela: TelaListaOcorrencias | null = null;
  try {
    tela = await obterTelaListaOcorrencias(situacao, undefined, periodo);
  } catch {
    tela = null;
  }

  return (
    <>
      <CabecalhoTela
        titulo="Ocorrências"
        lateral={
          <div className="flex w-full min-w-0 flex-col gap-3 lg:w-auto lg:items-end">
            <Botao
              asChild
              tamanho="compacto"
              className="max-w-full self-start text-balance whitespace-normal lg:self-end"
              iconeEsquerda={<Plus className="size-4" aria-hidden="true" />}
            >
              <Link href="/ocorrencias/nova">Abrir uma ocorrência</Link>
            </Botao>
            <BarraPeriodo
              caminho="/ocorrencias"
              periodo={periodo}
              busca={busca}
              hoje={hojeBrasilia()}
            />
          </div>
        }
      />
      <div className="flex flex-col gap-6 pt-4">
        {!tela ? (
          <FaixaAlerta
            variante="erro"
            titulo="As ocorrências não abriram agora"
          >
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : tela.situacao === "sem_permissao" ? (
          <FaixaAlerta
            variante="info"
            titulo="As ocorrências não fazem parte da sua função"
          >
            As ocorrências são da coordenação e da diretoria.
          </FaixaAlerta>
        ) : (
          <ListaOcorrenciasTela
            lista={tela.lista}
            situacao={situacao}
            periodo={tela.periodo}
            buscaPeriodo={buscaDoPeriodo(periodo)}
          />
        )}
      </div>
    </>
  );
}
