"use client";

import * as React from "react";
import { Botao } from "@/components/ui/botao";
import type { DecisaoSugestao } from "@/lib/dados/tipos-transcricao";
import { acaoDecidirSugestao } from "@/modules/crm/sessao-venda/acoes-extracao";

/**
 * Uma sugestão da transcrição, em destaque logo acima do campo da entrevista
 * (R6, ação 17; PRD 6.3). Um toque decide:
 *
 * - Confirmar: registra a confirmação e só então preenche o campo, pelo
 *   mesmo caminho de quem digita (salvamento por campo, fila do aparelho);
 * - Corrigir: a sugestão sai como corrigida e a pessoa escreve o certo no
 *   campo logo abaixo;
 * - Descartar: a sugestão sai e o campo fica como está.
 *
 * Se o registro da decisão falhar, nada é preenchido.
 */
export interface SugestaoDoCampo {
  id: string;
  /** Endereço "bloco.campo" do DOC 1. */
  campo: string;
  rotulo: string;
  valor: string;
  /** Como aparece na tela (data em dd/mm/aaaa, opção pelo rótulo). */
  exibicao: string;
  /** Nulo quando veio de uma conversa que outra pessoa conduziu. */
  trecho: string | null;
  /** Verdadeiro: veio da conversa de orientação, não da consulta. */
  daConversa?: boolean;
}

export function SugestaoTranscricao({
  sugestao,
  aoConfirmar,
  aoSair,
  decidir = acaoDecidirSugestao,
}: {
  sugestao: SugestaoDoCampo;
  /** Preenche o campo com o valor sugerido. */
  aoConfirmar: () => void;
  /** Tira a sugestão da tela depois de decidida. */
  aoSair: () => void;
  decidir?: typeof acaoDecidirSugestao;
}) {
  const [enviando, definirEnviando] = React.useState<DecisaoSugestao | null>(
    null,
  );
  const [erro, definirErro] = React.useState<string | null>(null);

  async function escolher(decisao: DecisaoSugestao) {
    if (enviando) return;
    definirEnviando(decisao);
    definirErro(null);
    try {
      const resultado = await decidir({ sugestaoId: sugestao.id, decisao });
      if (!resultado.ok) {
        definirErro(resultado.erro);
        return;
      }
      if (decisao === "confirmada") aoConfirmar();
      aoSair();
    } catch {
      definirErro(
        "Sem sinal agora. A sugestão continua aqui; tente de novo quando a conexão voltar ou preencha o campo à mão.",
      );
    } finally {
      definirEnviando(null);
    }
  }

  return (
    <div
      data-sugestao-transcricao={sugestao.campo}
      className="rounded-2 bg-dourado-claro my-1 flex flex-col gap-2 px-3 py-2"
    >
      <p className="text-apoio text-texto break-words">
        <span className="font-semibold">Sugestão da transcrição</span>
        {": "}
        {sugestao.exibicao}
      </p>
      {sugestao.trecho ? (
        <p className="text-apoio text-texto-2 break-words">
          Foi dito: “{sugestao.trecho}”
        </p>
      ) : sugestao.daConversa ? (
        <p className="text-apoio text-texto-2 break-words">
          Veio da conversa de orientação com a família.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Botao
          type="button"
          variante="secundario"
          tamanho="compacto"
          carregando={enviando === "confirmada"}
          rotuloCarregando="Confirmando"
          disabled={enviando !== null && enviando !== "confirmada"}
          aria-label={`Confirmar ${sugestao.rotulo} com a sugestão da transcrição`}
          onClick={() => void escolher("confirmada")}
        >
          Confirmar
        </Botao>
        <Botao
          type="button"
          variante="fantasma"
          tamanho="compacto"
          disabled={enviando !== null}
          aria-label={`Corrigir ${sugestao.rotulo}: escrever outro valor no campo`}
          onClick={() => void escolher("corrigida")}
        >
          Corrigir
        </Botao>
        <Botao
          type="button"
          variante="fantasma"
          tamanho="compacto"
          disabled={enviando !== null}
          aria-label={`Descartar a sugestão de ${sugestao.rotulo}`}
          onClick={() => void escolher("descartada")}
        >
          Descartar
        </Botao>
      </div>
      {erro ? (
        <p role="alert" className="text-apoio text-alerta font-medium">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
