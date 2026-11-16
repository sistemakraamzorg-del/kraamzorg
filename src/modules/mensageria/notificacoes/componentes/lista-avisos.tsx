"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Botao } from "@/components/ui/botao";
import { formatarDataHora } from "@/lib/formatacao";
import { cn } from "@/lib/utils";
import { marcarNotificacoesLidasAction } from "../acoes";
import type { AvisoCentral } from "../tipos";

/**
 * Título que ainda é código interno (`visita_reagendada`): várias origens de
 * aviso (migrations 0012 a 0060) gravam o código no lugar do texto. Até
 * ganharem texto próprio, aparecem com este rótulo neutro.
 */
const TITULO_NEUTRO = "Aviso do sistema";
const ehCodigoInterno = (titulo: string) => /^[a-z0-9_]+$/.test(titulo);

/** O link só vale se for uma rota do próprio app. */
const linkInterno = (link: string | null) =>
  link?.startsWith("/") && !link.startsWith("//") ? link : null;

export const tituloDoAviso = (aviso: Pick<AvisoCentral, "titulo">) =>
  ehCodigoInterno(aviso.titulo) ? TITULO_NEUTRO : aviso.titulo;

/**
 * Lista de avisos da central (sino e tela Notificações). Tocar num aviso o
 * marca como lido, só para quem está logado, e abre a tela dele. O corpo do
 * aviso não aparece: pode trazer detalhe de saúde, e o nome de família nunca
 * entra em aviso (CLAUDE.md, Segurança e LGPD).
 */
export function ListaAvisos({
  avisos,
  aoAbrir,
}: {
  avisos: AvisoCentral[];
  /** O sino fecha o painel quando a pessoa abre um aviso. */
  aoAbrir?: () => void;
}) {
  const roteador = useRouter();
  const [, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function abrir(aviso: AvisoCentral, destino: string | null) {
    setErro(null);
    iniciar(async () => {
      if (!aviso.lida) {
        const resposta = await marcarNotificacoesLidasAction([aviso.id]);
        if (resposta.erro) setErro(resposta.erro);
      }
      aoAbrir?.();
      if (destino) roteador.push(destino);
    });
  }

  return (
    <>
      <ul className="flex flex-col">
        {avisos.map((aviso) => {
          const destino = linkInterno(aviso.link);
          const conteudo = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "mt-2 size-2 shrink-0 rounded-full",
                  aviso.lida ? "bg-transparent" : "bg-dourado",
                )}
              />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "text-corpo text-texto block wrap-anywhere",
                    !aviso.lida && "font-semibold",
                  )}
                >
                  {tituloDoAviso(aviso)}
                </span>
                <span className="text-apoio text-texto-2 block">
                  {aviso.lida ? "" : "Novo, "}
                  {formatarDataHora(aviso.criadaEm)}
                </span>
              </span>
              {destino ? (
                <span className="text-apoio text-marinho shrink-0 self-center font-medium underline">
                  Abrir
                </span>
              ) : null}
            </>
          );
          const classes =
            "border-linha min-h-toque-campo hover:bg-marinho-08 flex w-full items-start gap-3 border-b px-1 py-3 text-left no-underline last:border-b-0";
          return (
            <li key={aviso.id}>
              {destino ? (
                <Link
                  href={destino}
                  className={classes}
                  onClick={(evento) => {
                    // Clique com tecla (nova aba) segue o link do navegador.
                    if (
                      evento.metaKey ||
                      evento.ctrlKey ||
                      evento.shiftKey ||
                      evento.button !== 0
                    )
                      return;
                    evento.preventDefault();
                    abrir(aviso, destino);
                  }}
                >
                  {conteudo}
                </Link>
              ) : (
                <button
                  type="button"
                  className={classes}
                  disabled={aviso.lida}
                  onClick={() => abrir(aviso, null)}
                >
                  {conteudo}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {erro ? (
        <p role="alert" className="text-apoio text-alerta mt-2">
          {erro}
        </p>
      ) : null}
    </>
  );
}

/** "Marcar todas como lidas": só aparece com avisos por ler. */
export function BotaoMarcarTodas({ naoLidas }: { naoLidas: number }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  if (naoLidas === 0) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <Botao
        variante="secundario"
        tamanho="compacto"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const resposta = await marcarNotificacoesLidasAction();
            setErro(resposta.erro ?? null);
          })
        }
      >
        Marcar todas como lidas
      </Botao>
      {erro ? (
        <p role="alert" className="text-apoio text-alerta">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
