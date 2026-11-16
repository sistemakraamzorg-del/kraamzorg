"use client";

import * as React from "react";
import { Botao } from "@/components/ui/botao";
import { acaoMarcarNaoRealizada } from "../acoes";

/**
 * O-07: a consulta agendada passou e não aconteceu. Dois toques (abre a
 * confirmação, depois confirma), porque a consulta sai da lista e volta como
 * "a marcar".
 */
export function MarcarNaoRealizada({
  consultaId,
  familiaId,
}: {
  consultaId: string;
  familiaId: string;
}) {
  const [confirmando, definirConfirmando] = React.useState(false);
  const [aviso, definirAviso] = React.useState<{
    erro?: string;
    sucesso?: string;
  }>({});
  const [ocupado, iniciar] = React.useTransition();

  if (aviso.sucesso) {
    return (
      <p role="status" className="text-apoio text-sucesso">
        {aviso.sucesso}
      </p>
    );
  }
  if (!confirmando) {
    return (
      <Botao
        type="button"
        variante="secundario"
        tamanho="compacto"
        className="self-start"
        onClick={() => definirConfirmando(true)}
      >
        A consulta não aconteceu
      </Botao>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-apoio text-texto-2">
        A consulta fica como não realizada e a família volta para a lista de
        consultas a marcar, com o que já foi respondido.
      </p>
      <div className="flex flex-wrap gap-2">
        <Botao
          type="button"
          tamanho="compacto"
          carregando={ocupado}
          rotuloCarregando="Marcando"
          onClick={() =>
            iniciar(async () =>
              definirAviso(await acaoMarcarNaoRealizada(consultaId, familiaId)),
            )
          }
        >
          Confirmar: não aconteceu
        </Botao>
        <Botao
          type="button"
          variante="fantasma"
          tamanho="compacto"
          onClick={() => definirConfirmando(false)}
        >
          Voltar
        </Botao>
      </div>
      <span role="status" className="text-apoio text-alerta">
        {aviso.erro ?? ""}
      </span>
    </div>
  );
}
