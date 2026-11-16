import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { Card, CardBody, CardHead } from "@/components/mockup";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { ROTAS } from "@/lib/navegacao";
import { formatarDataHora } from "@/lib/formatacao";
import {
  FormularioComentario,
  FormularioEstado,
  FormularioReabrir,
} from "@/modules/suporte/solicitacoes/componentes/formularios";
import {
  SeloEstado,
  SeloPrioridade,
} from "@/modules/suporte/solicitacoes/componentes/selos";
import { obterSolicitacao } from "@/modules/suporte/solicitacoes/repositorio";
import { TEXTOS_SOLICITACOES as T } from "@/modules/suporte/solicitacoes/textos";
import type { DetalheSolicitacao } from "@/modules/suporte/solicitacoes/tipos";

// Título sem o texto da solicitação (pode trazer nome por engano).
export const metadata: Metadata = { title: "Solicitação · Kraamzorg OS" };

const CAMINHO = "/mais/solicitacoes";

/** Uma solicitação: descrição, histórico de comentários e mudanças de estado. */
export default async function PaginaSolicitacao({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await exigirSessao(CAMINHO);

  let detalhe: DetalheSolicitacao | null = null;
  let falhou = false;
  try {
    detalhe = await obterSolicitacao(id);
  } catch {
    falhou = true;
  }
  if (!falhou && !detalhe) notFound();

  const voltar = (
    <Link
      href={CAMINHO}
      className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
      {T.voltar}
    </Link>
  );

  if (!detalhe) {
    return (
      <>
        {voltar}
        <div className="pt-4">
          <FaixaAlerta variante="erro" titulo="A solicitação não abriu agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        </div>
      </>
    );
  }

  const { solicitacao: s } = detalhe;
  // Nome da tela de origem, se for uma das telas do sistema; senão, o caminho.
  const tela = s.telaOrigem
    ? (Object.values(ROTAS).find((r) => r.caminho === s.telaOrigem)?.rotulo ??
      s.telaOrigem)
    : null;

  return (
    <>
      {voltar}
      <CabecalhoTela titulo={T.detalhe.tituloTela} />
      <div className="flex max-w-[760px] flex-col gap-4 pt-4">
        <h2 className="font-titulo text-2 text-texto font-medium wrap-anywhere">
          {s.titulo}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <SeloEstado estado={s.estado} />
          <SeloPrioridade prioridade={s.prioridade} />
        </div>
        <p className="text-apoio text-texto-2">
          {T.lista.abertaPor} {s.abertaPorNome} em{" "}
          {formatarDataHora(s.criadoEm)}
          {s.respondidaPorNome
            ? `. ${T.lista.respondidaPor} ${s.respondidaPorNome}`
            : ""}
          .
        </p>

        <Card>
          <CardHead titulo={T.detalhe.descricao} />
          <CardBody className="flex flex-col gap-3">
            <p className="text-corpo text-texto wrap-anywhere whitespace-pre-line">
              {s.descricao}
            </p>
            {tela ? (
              <p className="text-apoio text-texto-2">
                {T.detalhe.tela}: {tela}
              </p>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHead titulo={T.detalhe.historico} />
          <CardBody>
            {detalhe.comentarios.length === 0 ? (
              <p className="text-apoio text-texto-2">
                {T.detalhe.semHistorico}
              </p>
            ) : (
              <ol className="flex flex-col">
                {detalhe.comentarios.map((c) => (
                  <li
                    key={c.id}
                    className="border-linha flex flex-col gap-1 border-b py-3 first:pt-0 last:border-b-0 last:pb-0"
                  >
                    <p className="text-apoio text-texto-2">
                      <span className="text-texto font-semibold">
                        {c.meu ? T.detalhe.voce : c.autorNome}
                      </span>{" "}
                      · {formatarDataHora(c.criadoEm)}
                      {c.estadoPara
                        ? ` · ${T.detalhe.mudouPara(T.estados[c.estadoPara].toLowerCase())}`
                        : ""}
                    </p>
                    {c.texto ? (
                      <p className="text-corpo text-texto wrap-anywhere whitespace-pre-line">
                        {c.texto}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>

        {detalhe.podeComentar ? (
          <Card>
            <CardHead titulo={T.detalhe.comentar} />
            <CardBody>
              <FormularioComentario
                id={s.id}
                limite={detalhe.limites.comentarioMax}
              />
            </CardBody>
          </Card>
        ) : (
          <p className="text-apoio text-texto-2">
            {detalhe.podeMudarEstado
              ? T.detalhe.resolvidaDiretoria
              : detalhe.podeReabrir
                ? T.detalhe.resolvidaAviso
                : T.detalhe.resolvidaSoReabre}
          </p>
        )}

        {detalhe.podeMudarEstado ? (
          <Card>
            <CardHead titulo={T.detalhe.estado} />
            <CardBody>
              <FormularioEstado
                id={s.id}
                atual={s.estado}
                limite={detalhe.limites.comentarioMax}
              />
            </CardBody>
          </Card>
        ) : detalhe.podeReabrir ? (
          <Card>
            <CardHead titulo={T.detalhe.reabrir} />
            <CardBody>
              <FormularioReabrir id={s.id} />
            </CardBody>
          </Card>
        ) : null}
      </div>
    </>
  );
}
