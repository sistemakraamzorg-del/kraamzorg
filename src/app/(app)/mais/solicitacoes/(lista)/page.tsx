import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Card, CardBody, Nota } from "@/components/mockup";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { FiltrosLista } from "@/components/ui/filtros-lista";
import { exigirSessao } from "@/lib/auth/sessao";
import { formatarDataHora } from "@/lib/formatacao";
import {
  SeloEstado,
  SeloPrioridade,
} from "@/modules/suporte/solicitacoes/componentes/selos";
import { listarSolicitacoes } from "@/modules/suporte/solicitacoes/repositorio";
import { TEXTOS_SOLICITACOES as T } from "@/modules/suporte/solicitacoes/textos";
import {
  ESTADOS_SOLICITACAO,
  type EstadoSolicitacao,
  type ListaSolicitacoes,
} from "@/modules/suporte/solicitacoes/tipos";

export const metadata: Metadata = { title: "Solicitações · Kraamzorg OS" };

const CAMINHO = "/mais/solicitacoes";

/**
 * Caixa de solicitações do suporte (PRD 12, T-21): cada pedido ao suporte é
 * uma solicitação com estado (aberta, aguardando ou resolvida) e histórico. Diretoria e coordenação veem todas; os demais, só
 * as que abriram.
 */
export default async function PaginaSolicitacoes({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const { estado: busca } = await searchParams;
  const filtro = ESTADOS_SOLICITACAO.find((e) => e === busca) ?? null;
  await exigirSessao(CAMINHO);

  let lista: ListaSolicitacoes | null = null;
  try {
    lista = await listarSolicitacoes(filtro);
  } catch {
    lista = null;
  }

  return (
    <>
      <CabecalhoTela
        titulo={T.titulo}
        subtitulo={T.subtitulo}
        lateral={
          <Botao
            asChild
            tamanho="compacto"
            iconeEsquerda={<Plus className="size-4" aria-hidden="true" />}
          >
            <Link href={`${CAMINHO}/nova`}>{T.nova}</Link>
          </Botao>
        }
      />
      <div className="flex flex-col gap-4 pt-4">
        {!lista ? (
          <FaixaAlerta
            variante="erro"
            titulo="As solicitações não abriram agora"
          >
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : (
          <>
            <Nota>{lista.veTodas ? T.lista.todas : T.lista.suas}</Nota>
            <FiltrosLista
              rotulo={T.filtroRotulo}
              itens={[
                {
                  rotulo: T.filtroTodas,
                  href: CAMINHO,
                  ativo: filtro === null,
                },
                ...ESTADOS_SOLICITACAO.map((e) => ({
                  rotulo: `${T.estados[e]} (${lista.contagem[e]})`,
                  href: `${CAMINHO}?estado=${e}`,
                  ativo: filtro === e,
                })),
              ]}
            />
            {lista.truncada ? <Nota>{T.lista.truncada}</Nota> : null}
            {lista.itens.length === 0 ? (
              <EstadoVazio
                titulo={T.vazio.titulo}
                texto={filtro ? T.vazio.comFiltro : T.vazio.texto}
              />
            ) : (
              <ul className="flex max-w-[760px] flex-col gap-3">
                {lista.itens.map((item) => (
                  <li key={item.id}>
                    <Card>
                      <CardBody className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <SeloEstado
                            estado={item.estado as EstadoSolicitacao}
                          />
                          <SeloPrioridade prioridade={item.prioridade} />
                        </div>
                        <Link
                          href={`${CAMINHO}/${item.id}`}
                          className="text-corpo text-texto min-h-toque font-semibold wrap-anywhere underline-offset-4 hover:underline"
                        >
                          {item.titulo}
                        </Link>
                        <p className="text-apoio text-texto-2">
                          {T.lista.abertaPor} {item.abertaPorNome}
                          {item.respondidaPorNome
                            ? `, ${T.lista.respondidaPor.toLowerCase()} ${item.respondidaPorNome}`
                            : ""}
                          . {T.lista.comentarios(item.comentarios)}.{" "}
                          {T.lista.atualizada}{" "}
                          {formatarDataHora(item.atualizadoEm)}.
                        </p>
                      </CardBody>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </>
  );
}
