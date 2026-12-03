"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  INTERVALO_ATUALIZACAO_MS,
  podeAtualizarAgora,
} from "../atualizacao-regras";

/**
 * Mantém a lista e a conversa aberta em dia sem a pessoa agir (revisão 2,
 * item 12): a Isadora pode pausar, transferir ou mudar o estado a qualquer
 * momento, e a tela só mostrava isso ao recarregar. Sem realtime: pede de
 * novo o que o servidor já sabe, a cada intervalo e ao voltar o foco.
 */
export function AtualizacaoAutomatica() {
  const router = useRouter();

  useEffect(() => {
    const atualizar = () => {
      const ativo = document.activeElement;
      if (
        !podeAtualizarAgora(
          document.visibilityState,
          ativo instanceof HTMLElement
            ? { tagName: ativo.tagName, isContentEditable: ativo.isContentEditable }
            : null,
        )
      ) {
        return;
      }
      router.refresh();
    };

    const intervalo = window.setInterval(atualizar, INTERVALO_ATUALIZACAO_MS);
    document.addEventListener("visibilitychange", atualizar);
    window.addEventListener("focus", atualizar);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", atualizar);
      window.removeEventListener("focus", atualizar);
    };
  }, [router]);

  return null;
}
