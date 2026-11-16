"use client";

import * as React from "react";
import { useActionState } from "react";
import { FileText } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { TranscricaoPrenatal } from "@/lib/dados/tipos-transcricao";
import { formatarDataHora } from "@/lib/formatacao";
import { acaoGuardarTranscricaoPrenatal } from "@/modules/crm/sessao-venda/acoes-extracao";
import { estadoInicialSessao } from "@/modules/crm/sessao-venda/estado-acoes";
import { textoDaTranscricao } from "@/modules/crm/sessao-venda/resumo";

/**
 * Transcrição da consulta pré-natal (R6, ação 15; PRD 6.5, D-30). O texto
 * vem da transcrição da reunião na conta Google da Kraamzorg, colado ou em
 * arquivo de texto (.txt ou .vtt), lido aqui no navegador: nada sobe antes
 * de "Guardar". Não há áudio. É dado de saúde: só coordenação e diretoria
 * abrem, com o código de verificação, e cada leitura fica registrada.
 */
export function PainelTranscricaoPrenatal({
  consultaId,
  familiaId,
  transcricao,
}: {
  consultaId: string;
  familiaId: string;
  transcricao: TranscricaoPrenatal | null;
}) {
  const [estado, acao, enviando] = useActionState(
    acaoGuardarTranscricaoPrenatal,
    estadoInicialSessao,
  );
  const [texto, definirTexto] = React.useState(transcricao?.transcricao ?? "");
  const [origem, definirOrigem] = React.useState<"colada" | "arquivo">(
    transcricao?.origem ?? "colada",
  );
  const [avisoArquivo, definirAvisoArquivo] = React.useState<string | null>(
    null,
  );
  const idArquivo = React.useId();

  async function lerArquivo(arquivo: File | undefined) {
    definirAvisoArquivo(null);
    if (!arquivo) return;
    if (!/\.(txt|vtt)$/i.test(arquivo.name)) {
      definirAvisoArquivo(
        "Esse arquivo não é de texto. Use o .txt ou o .vtt da transcrição, ou cole o texto no campo.",
      );
      return;
    }
    try {
      definirTexto(textoDaTranscricao(await arquivo.text()));
      definirOrigem("arquivo");
    } catch {
      definirAvisoArquivo(
        "Não deu para ler esse arquivo. Abra no computador e cole o texto no campo.",
      );
    }
  }

  const guardada = Boolean(transcricao?.transcricao);

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="consultaId" value={consultaId} />
      <input type="hidden" name="familiaId" value={familiaId} />
      <input type="hidden" name="origem" value={origem} />
      <CampoTexto
        rotulo="Transcrição da consulta"
        name="transcricao"
        multilinha
        linhas={10}
        value={texto}
        onChange={(evento) => {
          definirTexto(evento.target.value);
          definirOrigem("colada");
        }}
        opcional
        descricao={
          guardada && transcricao?.atualizadoEm
            ? `Guardada em ${formatarDataHora(transcricao.atualizadoEm) ?? ""}. Para apagar, esvazie o campo e guarde.`
            : "Cole o texto que a reunião gerou ou escolha o arquivo de texto. Não precisa de áudio."
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={idArquivo}
          className="rounded-pilula border-borda-campo bg-superficie text-apoio text-texto hover:bg-marinho-08 min-h-toque has-[:focus-visible]:outline-foco inline-flex cursor-pointer items-center gap-2 border-[1.5px] px-4 font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
        >
          <FileText className="size-4" aria-hidden="true" strokeWidth={1.75} />
          Escolher arquivo de texto
          <input
            id={idArquivo}
            type="file"
            accept=".txt,.vtt,text/plain,text/vtt"
            className="sr-only"
            onChange={(evento) => void lerArquivo(evento.target.files?.[0])}
          />
        </label>
        {avisoArquivo ? (
          <p role="alert" className="text-apoio text-alerta font-medium">
            {avisoArquivo}
          </p>
        ) : null}
      </div>

      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo={estado.erro} />
      ) : null}
      {estado.sucesso ? (
        <FaixaAlerta variante="sucesso" titulo={estado.sucesso} anunciar />
      ) : null}

      <Botao
        type="submit"
        variante="secundario"
        tamanho="compacto"
        carregando={enviando}
        rotuloCarregando="Guardando"
        disabled={!guardada && !texto.trim()}
        className="self-start"
      >
        Guardar transcrição
      </Botao>
    </form>
  );
}
