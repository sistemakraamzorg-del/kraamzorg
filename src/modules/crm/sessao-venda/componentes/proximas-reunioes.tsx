import { cn } from "@/lib/utils";
import type { GrupoDia } from "../agenda";
import { BotaoReagendar, podeReagendar } from "../agenda-reagendar";
import { CartaoSessao } from "./cartao-sessao";

/**
 * As reuniões marcadas, por dia, cada uma com o cartão e o Reagendar (PRD
 * 11.14, D-22; Revisão 2, ação 4). Usada em Reuniões e na Agenda da
 * Edilaine, para a regra de quem pode reagendar ficar num lugar só.
 */
export function ProximasReunioes({
  grupos,
  hoje,
}: {
  grupos: GrupoDia[];
  hoje: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      {grupos.map((grupo) => (
        <div key={grupo.dia} className="flex flex-col gap-2">
          {/* O dia de hoje ganha a pílula dourada (o agora); os outros dias
              ficam só no título. */}
          <h3
            className={cn(
              "text-3 text-texto w-fit font-semibold",
              grupo.dia === hoje &&
                "rounded-pilula bg-dourado-claro px-3.5 py-1",
            )}
          >
            {grupo.titulo}
          </h3>
          <ul className="flex flex-col gap-2">
            {grupo.sessoes.map((s) => (
              <li key={s.id} className="flex flex-col">
                <CartaoSessao sessao={s} hoje={hoje} />
                {podeReagendar(s) ? (
                  <BotaoReagendar
                    sessaoId={s.id}
                    variante="fantasma"
                    className="self-end"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
