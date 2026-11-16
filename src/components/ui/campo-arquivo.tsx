"use client";

import { useEffect, useRef, useState } from "react";
import { Paperclip } from "lucide-react";

/**
 * Escolha de um arquivo PDF, PNG ou JPG (0063). A conferência de verdade
 * (tamanho e tipo pelo conteúdo) é do servidor; aqui só o nome escolhido e a
 * dica do tamanho máximo.
 */
export function CampoArquivo({
  rotulo,
  name,
  maxBytes,
  erro,
  opcional = false,
  formatos = "PDF, PNG ou JPG",
  accept = "application/pdf,image/png,image/jpeg",
}: {
  rotulo: string;
  name: string;
  maxBytes?: number | null;
  erro?: string;
  opcional?: boolean;
  /** Formatos aceitos, para a dica (a foto da equipe aceita só JPG ou PNG). */
  formatos?: string;
  accept?: string;
}) {
  const [nome, definirNome] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const formulario = entrada.current?.form;
    const limpar = () => definirNome(null);
    formulario?.addEventListener("reset", limpar);
    return () => formulario?.removeEventListener("reset", limpar);
  }, []);
  const dica = maxBytes
    ? `${formatos}, até ${(maxBytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB.`
    : `${formatos}.`;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-corpo text-texto font-medium">
        {rotulo}
        {opcional ? (
          <span className="text-texto-2 font-normal"> (opcional)</span>
        ) : null}
      </span>
      <label className="rounded-pilula border-borda-campo bg-superficie text-texto hover:bg-marinho-08 min-h-toque text-apoio inline-flex w-fit cursor-pointer items-center gap-2 border-[1.5px] px-4 font-semibold focus-within:outline-2">
        <Paperclip className="size-4" aria-hidden="true" />
        {nome ?? "Escolher o arquivo"}
        <input
          ref={entrada}
          type="file"
          name={name}
          accept={accept}
          className="sr-only"
          onChange={(e) => definirNome(e.target.files?.[0]?.name ?? null)}
        />
      </label>
      <p className="text-apoio text-texto-2">{dica}</p>
      {erro ? (
        <p role="alert" className="text-apoio text-alerta font-medium">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
