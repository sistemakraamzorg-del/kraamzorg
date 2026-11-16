"use client";

import { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";

/**
 * [v4.8, ação 52] Ponto que pulsa dentro de um `<Link>` enquanto a tela de
 * destino carrega (`useLinkStatus`). Dá o retorno imediato do toque em toda
 * rota, inclusive nas que não podem ter `loading.tsx` (ver `carregando-tela`).
 * Precisa ser filho de um `<Link>` do Next.
 */
export function IndicadorDoLink({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      role="status"
      aria-label="Abrindo a tela"
      className={cn(
        "bg-dourado-2 size-1.5 shrink-0 rounded-full motion-safe:animate-pulse",
        className,
      )}
    />
  );
}
