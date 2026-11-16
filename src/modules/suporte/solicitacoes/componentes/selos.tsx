import { Selo } from "@/components/ui/selo";
import { TEXTOS_SOLICITACOES } from "../textos";
import type { EstadoSolicitacao, PrioridadeSolicitacao } from "../tipos";

const VARIANTE_ESTADO = {
  aberta: "aviso",
  aguardando: "neutro",
  resolvida: "sucesso",
} as const satisfies Record<EstadoSolicitacao, string>;

/** Estado da solicitação, sempre com texto (nunca só cor). */
export function SeloEstado({ estado }: { estado: EstadoSolicitacao }) {
  return (
    <Selo variante={VARIANTE_ESTADO[estado]}>
      {TEXTOS_SOLICITACOES.estados[estado]}
    </Selo>
  );
}

/** Só a prioridade que foge do normal ganha selo, para a lista não ficar cheia. */
export function SeloPrioridade({
  prioridade,
}: {
  prioridade: PrioridadeSolicitacao;
}) {
  if (prioridade === "normal") return null;
  return (
    <Selo variante={prioridade === "alta" ? "alerta" : "contorno"}>
      {`Prioridade ${TEXTOS_SOLICITACOES.prioridades[prioridade].toLowerCase()}`}
    </Selo>
  );
}
