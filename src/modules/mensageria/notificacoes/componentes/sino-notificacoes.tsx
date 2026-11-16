"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { SinoCalmo } from "@/components/ilustracoes";
import {
  PainelLateral,
  PainelLateralConteudo,
  PainelLateralGatilho,
} from "@/components/ui/painel-lateral";
import { cn } from "@/lib/utils";
import type { AvisoCentral } from "../tipos";
import { BotaoMarcarTodas, ListaAvisos } from "./lista-avisos";

/**
 * Sino do cabeçalho das cascas da equipe e da enfermeira (R6b, ação 36).
 * Mostra quantos avisos a pessoa ainda não leu e abre a lista dos recentes,
 * onde ela marca como lido e abre a tela de cada um. O contador é neutro
 * (areia com texto marinho): vermelho é só de alerta clínico e de
 * transferência vencendo (DESIGN.md, 2.9), e um aviso de rotina não é isso.
 *
 * Fica escondido dentro do checklist da visita (`/visita/...`), onde a
 * navegação também se esconde e a tela fica só com o registro.
 */
const LIMITE_VISIVEL = 99;

export function SinoNotificacoes({
  naoLidas,
  avisos,
  hrefTela,
}: {
  naoLidas: number;
  avisos: AvisoCentral[];
  /** Tela de Notificações da casca (as áreas de aviso e a lista inteira). */
  hrefTela: string;
}) {
  const caminho = usePathname();
  const [aberto, setAberto] = useState(false);
  if (caminho?.startsWith("/visita/")) return null;

  const contador =
    naoLidas > LIMITE_VISIVEL ? `${LIMITE_VISIVEL}+` : String(naoLidas);
  const rotulo =
    naoLidas === 0
      ? "Notificações, nenhum aviso novo"
      : `Notificações, ${naoLidas} ${naoLidas === 1 ? "aviso novo" : "avisos novos"}`;

  return (
    <PainelLateral open={aberto} onOpenChange={setAberto}>
      <PainelLateralGatilho
        aria-label={rotulo}
        data-tour="sino"
        className={cn(
          "rounded-pilula border-fio-2 bg-superficie text-marinho hover:bg-creme-2 shadow-1 relative inline-flex size-10 items-center justify-center border",
          "focus-visible:outline-marinho focus-visible:outline-2 focus-visible:outline-offset-2",
        )}
      >
        <Bell aria-hidden="true" className="size-[19px]" strokeWidth={1.75} />
        {naoLidas > 0 ? (
          <span
            aria-hidden="true"
            className="rounded-pilula text-mini bg-areia text-marinho ring-superficie absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center px-1.5 font-mono leading-5 ring-2"
          >
            {contador}
          </span>
        ) : null}
      </PainelLateralGatilho>
      <PainelLateralConteudo
        titulo="Notificações"
        rotuloFechar="Fechar as notificações"
        descricao={
          naoLidas === 0
            ? "Você leu todos os avisos."
            : `${naoLidas} ${naoLidas === 1 ? "aviso novo" : "avisos novos"} para você.`
        }
      >
        <div className="flex flex-col gap-4">
          <BotaoMarcarTodas naoLidas={naoLidas} />
          {avisos.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <SinoCalmo tamanho={96} />
              <p className="text-corpo text-texto-2 max-w-[32ch]">
                Nenhum aviso por aqui. Quando houver, ele aparece nesta lista.
              </p>
            </div>
          ) : (
            <ListaAvisos avisos={avisos} aoAbrir={() => setAberto(false)} />
          )}
          <Link
            href={hrefTela}
            onClick={() => setAberto(false)}
            className="text-apoio text-marinho min-h-toque inline-flex items-center font-medium underline"
          >
            Escolher de quais áreas receber aviso
          </Link>
        </div>
      </PainelLateralConteudo>
    </PainelLateral>
  );
}
