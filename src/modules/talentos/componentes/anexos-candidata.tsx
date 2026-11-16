"use client";

import { Paperclip } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { CampoArquivo } from "@/components/ui/campo-arquivo";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { AnexosCandidata } from "@/lib/dados/tipos-relacao";
import { formatarData } from "@/lib/formatacao";
import { estadoInicialRelacao } from "@/modules/relacao/frases";
import { useFormularioSemReset } from "@/modules/relacao/usar-formulario";
import { acaoAnexarCandidata } from "../acoes";

const ROTULO_TIPO = {
  curriculo: "Currículo",
  diploma: "Diploma",
  outro: "Outro arquivo",
} as const;

function tamanho(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Currículo e diplomas da candidata: lista, abrir (URL assinada curta) e anexar (0063). */
export function AnexosCandidataBloco({
  candidataId,
  anexos,
}: {
  candidataId: string;
  anexos: AnexosCandidata;
}) {
  const [estado, acao, enviando] = useFormularioSemReset(
    acaoAnexarCandidata,
    estadoInicialRelacao,
  );
  const cheio =
    anexos.maxArquivos !== null && anexos.itens.length >= anexos.maxArquivos;
  return (
    <div className="flex flex-col gap-4">
      {anexos.itens.length === 0 ? (
        <p className="text-corpo text-texto-2">
          Nenhum arquivo anexado ainda. Anexe o currículo e os diplomas.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {anexos.itens.map((a) => (
            <li
              key={a.id}
              className="rounded-2 bg-areia-clara flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <span className="flex flex-col">
                <span className="text-corpo text-texto font-medium">
                  {ROTULO_TIPO[a.tipo]}
                </span>
                <span className="text-apoio text-texto-2 font-mono">
                  {tamanho(a.tamanhoBytes)}, {formatarData(a.criadoEm)},{" "}
                  {a.origem === "pagina_publica"
                    ? "enviado pela candidata"
                    : "anexado pela equipe"}
                </span>
              </span>
              <a
                href={`/api/talentos-anexos/${a.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-apoio text-texto min-h-toque inline-flex items-center gap-1.5 font-semibold underline underline-offset-4"
              >
                <Paperclip className="size-4" aria-hidden="true" />
                Abrir o arquivo
              </a>
            </li>
          ))}
        </ul>
      )}
      {cheio ? (
        <p className="text-apoio text-texto-2">
          A ficha chegou ao máximo de arquivos.
        </p>
      ) : (
        <form onSubmit={acao} className="flex flex-col gap-3">
          <input type="hidden" name="candidataId" value={candidataId} />
          <label className="flex flex-col gap-1">
            <span className="text-corpo text-texto font-medium">Tipo</span>
            <select
              name="tipo"
              defaultValue="curriculo"
              className="rounded-2 border-borda-campo bg-superficie text-corpo text-texto min-h-toque w-fit border-[1.5px] px-3"
            >
              <option value="curriculo">Currículo</option>
              <option value="diploma">Diploma</option>
              <option value="outro">Outro arquivo</option>
            </select>
          </label>
          <CampoArquivo
            rotulo="Arquivo"
            name="arquivo"
            maxBytes={anexos.maxBytes}
          />
          {estado.erro ? (
            <FaixaAlerta variante="erro" titulo={estado.erro} />
          ) : null}
          {estado.sucesso ? (
            <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />
          ) : null}
          <Botao
            type="submit"
            variante="secundario"
            tamanho="compacto"
            carregando={enviando}
            rotuloCarregando="Enviando"
            className="self-start"
          >
            Anexar
          </Botao>
        </form>
      )}
    </div>
  );
}
