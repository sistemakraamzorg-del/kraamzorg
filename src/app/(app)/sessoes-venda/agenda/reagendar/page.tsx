import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import {
  conversaParaReagendar,
  podeReagendar,
} from "@/modules/crm/sessao-venda/agenda-reagendar";
import { obterSessaoTela } from "@/modules/crm/sessao-venda/dados";

// Título sem nome de família (DESIGN.md, microcopy 11).
export const metadata: Metadata = { title: "Reagendar · Kraamzorg OS" };

/**
 * Reagendar (PRD 11.14, D-22): o botão da agenda e do detalhe da reunião cai
 * aqui com o id da reunião, e esta rota abre a conversa da família em
 * Conversas, onde a equipe combina o novo horário. Nada é movido sozinho.
 * Só aparece como tela quando não há conversa para abrir.
 */
export default async function PaginaReagendar({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirSessao("/sessoes-venda");
  const { sessao: pedido } = await searchParams;
  const sessaoId = Array.isArray(pedido) ? pedido[0] : pedido;
  if (!sessaoId || !z.uuid().safeParse(sessaoId).success) notFound();

  const sessao = await obterSessaoTela(sessaoId);
  if (!sessao) notFound();

  const reuniao = `/sessoes-venda/${sessao.id}`;
  if (!podeReagendar(sessao)) redirect(reuniao);

  const { agente } = await obterRepositorios();
  // Falha de leitura não é "família sem conversa": a tela diz qual das duas aconteceu.
  let conversaId: string | null = null;
  let falhou = false;
  try {
    conversaId = await conversaParaReagendar(agente, sessao.familiaId);
  } catch {
    falhou = true;
  }
  if (conversaId) redirect(`/conversas/${conversaId}`);

  return (
    <>
      <Link
        href={reuniao}
        className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
        Voltar à reunião
      </Link>
      <CabecalhoTela titulo="Reagendar" />
      <div className="flex max-w-[680px] flex-col gap-4 pt-4">
        {falhou ? (
          <FaixaAlerta
            variante="erro"
            titulo="Não deu para abrir a conversa agora"
            acoes={
              <Botao asChild variante="secundario" tamanho="compacto">
                <Link
                  href={`/sessoes-venda/agenda/reagendar?sessao=${sessao.id}`}
                >
                  Tentar de novo
                </Link>
              </Botao>
            }
          >
            A reunião continua marcada como está. Tente de novo em instantes.
          </FaixaAlerta>
        ) : (
          <FaixaAlerta
            variante="info"
            titulo="Esta família ainda não tem conversa no WhatsApp do sistema"
            acoes={
              <Botao asChild variante="secundario" tamanho="compacto">
                <Link href={`/familias/${sessao.familiaId}`}>
                  Abrir a ficha
                </Link>
              </Botao>
            }
          >
            Combine o novo horário pelo contato que está na ficha. A reunião
            continua marcada como está até alguém mudar.
          </FaixaAlerta>
        )}
      </div>
    </>
  );
}
