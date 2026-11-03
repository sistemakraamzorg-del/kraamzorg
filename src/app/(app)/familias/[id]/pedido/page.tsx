import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { z } from "zod";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import { exigirSessao } from "@/lib/auth/sessao";
import { rotuloEstagio } from "@/modules/crm/pipeline/estagios";
import { PainelPedido } from "@/modules/crm/pedido/componentes/painel-pedido";
import { obterTelaPedido, type TelaPedido } from "@/modules/crm/pedido/dados";

// Título sem nome de família (DESIGN.md, microcopy 11).
export const metadata: Metadata = { title: "Pedido de venda · Kraamzorg OS" };

/**
 * Pedido de venda (ficha, 0051): o comercial gera o link da ficha, a
 * família escolhe pacote e forma de pagamento no formulário seguro, o
 * comercial revisa e aprova, e o contrato e o link de pagamento saem
 * juntos. A venda se realiza com o contrato assinado e o pagamento
 * confirmado.
 */
export default async function PaginaPedido({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const usuario = await exigirSessao("/familias");

  let tela: TelaPedido | null = null;
  try {
    tela = await obterTelaPedido(id, usuario);
  } catch {
    tela = null;
  }

  const voltar = (
    <Link
      href={`/familias/${id}`}
      className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
      Família
    </Link>
  );

  if (!tela || tela.situacao !== "ok") {
    return (
      <>
        {voltar}
        <div className="flex flex-col gap-4 pt-2">
          <h1 className="font-titulo text-display lg:text-display-lg text-texto font-normal">
            Pedido de venda
          </h1>
          {!tela ? (
            <FaixaAlerta variante="erro" titulo="O pedido não abriu agora">
              Confira a conexão e recarregue a página. Nada foi alterado.
            </FaixaAlerta>
          ) : tela.situacao === "mfa" ? (
            <div className="rounded-3 bg-superficie shadow-1 flex max-w-[560px] flex-col gap-3 p-5">
              <p className="text-corpo text-texto flex items-start gap-3">
                <LockKeyhole
                  className="text-texto-2 mt-1 size-4 shrink-0"
                  aria-hidden="true"
                  strokeWidth={1.75}
                />
                O pedido mostra valores e dados do contrato, por isso pede o
                código do aplicativo de verificação antes de abrir.
              </p>
              <Botao
                asChild
                variante="secundario"
                tamanho="compacto"
                className="self-start"
              >
                <Link
                  href={`${usuario.aalPossivel === "aal2" ? "/mfa/desafio" : "/mfa/cadastro"}?proximo=${encodeURIComponent(`/familias/${id}/pedido`)}`}
                >
                  Confirmar com o código
                </Link>
              </Botao>
            </div>
          ) : (
            <FaixaAlerta
              variante="info"
              titulo="O pedido de venda não faz parte da sua função"
            >
              O pedido é do comercial e da diretoria.
            </FaixaAlerta>
          )}
        </div>
      </>
    );
  }

  const { pedido } = tela;
  const estagio = pedido.oportunidade?.estagioP2
    ? rotuloEstagio(2, pedido.oportunidade.estagioP2)
    : null;

  return (
    <>
      {voltar}
      <div className="flex flex-col gap-6 pt-2">
        <header className="rounded-3 bg-superficie-2 flex flex-col gap-3 p-5 lg:px-8 lg:py-6">
          <h1 className="font-titulo text-1 text-texto font-normal">
            Pedido de venda da {pedido.familia.nome}
          </h1>
          {estagio && !pedido.sensivel ? (
            <div className="text-apoio text-texto-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              <Selo variante="marinho">{estagio}</Selo>
            </div>
          ) : null}
        </header>
        <PainelPedido pedido={pedido} clausulas={tela.clausulas} />
      </div>
    </>
  );
}
