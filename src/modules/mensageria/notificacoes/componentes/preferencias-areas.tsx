"use client";

import { useActionState } from "react";
import { Selo } from "@/components/ui/selo";
import { cn } from "@/lib/utils";
import {
  alternarAreaNotificacaoAction,
  type EstadoAreaNotificacao,
} from "../acoes";
import type { AreaNotificacao } from "../tipos";

const inicial: EstadoAreaNotificacao = {};

function LinhaArea({ area }: { area: AreaNotificacao }) {
  const [estado, acao, enviando] = useActionState(
    alternarAreaNotificacaoAction,
    inicial,
  );
  return (
    <li className="border-linha flex flex-col gap-1 border-b py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <span className="text-corpo text-texto font-medium">{area.rotulo}</span>
        {area.clinica ? (
          <Selo variante="neutro">Sempre ligada</Selo>
        ) : (
          <form action={acao}>
            <input type="hidden" name="area" value={area.chave} />
            <input
              type="hidden"
              name="ativa"
              value={(!area.ativa).toString()}
            />
            <button
              type="submit"
              role="switch"
              aria-checked={area.ativa}
              aria-label={`Avisos de ${area.rotulo}`}
              disabled={enviando}
              className="min-h-toque -my-2 inline-flex items-center gap-2 disabled:opacity-60"
            >
              <span className="text-apoio text-texto-2">
                {area.ativa ? "Ligada" : "Desligada"}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "rounded-pilula relative inline-block h-6 w-11 shrink-0 motion-safe:transition-colors",
                  area.ativa ? "bg-sucesso" : "bg-marinho-50",
                )}
              >
                <span
                  className={cn(
                    "bg-superficie absolute top-0.5 left-0.5 size-5 rounded-full motion-safe:transition-transform",
                    area.ativa && "translate-x-5",
                  )}
                />
              </span>
            </button>
          </form>
        )}
      </div>
      {area.clinica ? (
        <p className="text-apoio text-texto-2">
          Alerta clínico, de saúde e de freio chega sempre, para toda a equipe
          que cuida da família.
        </p>
      ) : null}
      {estado.erro ? (
        <p role="alert" className="text-apoio text-alerta">
          {estado.erro}
        </p>
      ) : null}
    </li>
  );
}

/**
 * [v4.8] Cada pessoa liga e desliga as áreas de notificação que acompanha
 * (PRD 6.7). Desligar não muda permissão nem esconde tela: só deixa de avisar.
 */
export function PreferenciasAreas({ areas }: { areas: AreaNotificacao[] }) {
  return (
    <ul className="flex flex-col">
      {areas.map((area) => (
        <LinhaArea key={area.chave} area={area} />
      ))}
    </ul>
  );
}
