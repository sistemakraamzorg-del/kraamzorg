import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import type { AgenteRepositorio } from "@/lib/dados/repositorios";
import type { SessaoVenda } from "@/lib/dados/tipos-venda";

/**
 * Reagendar (PRD 11.14, D-22; Revisão 2 de 10/11, ação 4): o botão da agenda
 * e do detalhe da reunião abre a conversa da família, para a equipe combinar
 * o novo horário com ela. Ele não move evento nem muda a reunião sozinho.
 *
 * A URL leva só o id da reunião, nunca o nome da família.
 */

export const ROTA_REAGENDAR = "/sessoes-venda/agenda/reagendar";

export function caminhoReagendar(sessaoId: string): string {
  return `${ROTA_REAGENDAR}?sessao=${sessaoId}`;
}

/** Só reunião ainda marcada, e nunca com o freio acionado. */
export function podeReagendar(
  sessao: Pick<SessaoVenda, "status" | "estadoSensivel">,
): boolean {
  return (
    sessao.status === "agendada" &&
    sessao.estadoSensivel !== "bloqueio_total" &&
    sessao.estadoSensivel !== "encerrado_sensivel"
  );
}

/** A conversa mais recente da família no WhatsApp, ou null se ela não tem. */
export async function conversaParaReagendar(
  agente: Pick<AgenteRepositorio, "listarConversas">,
  familiaId: string,
): Promise<string | null> {
  const [conversa] = await agente.listarConversas({ familiaId, limite: 1 });
  return conversa?.id ?? null;
}

export function BotaoReagendar({
  sessaoId,
  variante = "secundario",
  className,
}: {
  sessaoId: string;
  variante?: "secundario" | "fantasma";
  className?: string;
}) {
  return (
    <Botao asChild variante={variante} tamanho="compacto" className={className}>
      <Link href={caminhoReagendar(sessaoId)}>
        <MessageCircle
          aria-hidden="true"
          className="size-4"
          strokeWidth={1.75}
        />
        Reagendar
      </Link>
    </Botao>
  );
}
