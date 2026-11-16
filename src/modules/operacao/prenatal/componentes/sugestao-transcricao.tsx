"use client";

import * as React from "react";
import { Botao } from "@/components/ui/botao";
import type { DecisaoSugestao } from "@/lib/dados/tipos-transcricao";
import { formatarData } from "@/lib/formatacao";
import {
  acaoAtualizarDppDaFamilia,
  acaoDecidirSugestao,
  acaoMarcarSugestoesAplicadas,
} from "@/modules/crm/sessao-venda/acoes-extracao";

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
 *
 * R6c: quando a sugestão é a data provável do parto (campo com destino na
 * família) e ela difere da DPP da família, depois de confirmar a coordenação
 * vê a DPP atual e a nova e escolhe também atualizar a DPP da família. Sem a
 * escolha, a DPP da família não muda: a confirmação vale só para o DOC 1.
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
  /** Destino do campo na família (parametro); "familia_dpp" oferece atualizar a DPP. */
  destino?: string | null;
}

export function SugestaoTranscricao({
  sugestao,
  familiaId,
  dppAtual = null,
  aoConfirmar,
  aoSair,
  decidir = acaoDecidirSugestao,
  atualizarDpp = acaoAtualizarDppDaFamilia,
  marcarAplicada = acaoMarcarSugestoesAplicadas,
}: {
  sugestao: SugestaoDoCampo;
  familiaId: string;
  /** A DPP que a família tem hoje, "AAAA-MM-DD". */
  dppAtual?: string | null;
  /** Preenche o campo com o valor sugerido. */
  aoConfirmar: () => void;
  /** Tira a sugestão da tela depois de decidida. */
  aoSair: () => void;
  decidir?: typeof acaoDecidirSugestao;
  atualizarDpp?: typeof acaoAtualizarDppDaFamilia;
  marcarAplicada?: typeof acaoMarcarSugestoesAplicadas;
}) {
  const [enviando, definirEnviando] = React.useState<DecisaoSugestao | null>(
    null,
  );
  const [erro, definirErro] = React.useState<string | null>(null);
  // depois de confirmar a DPP, a pergunta sobre a DPP da família
  const [perguntaDpp, definirPerguntaDpp] = React.useState(false);
  const [atualizando, definirAtualizando] = React.useState(false);
  const podeAtualizarDpp =
    sugestao.destino === "familia_dpp" && dppAtual !== sugestao.valor;

  // A pergunta só vale enquanto está na tela: se a pessoa muda de etapa antes
  // de responder, vale "Manter a DPP atual" (a sugestão já está confirmada e o
  // campo preenchido; sem isto o cartão voltaria pedindo uma decisão já tomada).
  const aguardandoRef = React.useRef(false);
  const saidaRef = React.useRef<() => void>(() => {});
  React.useEffect(() => {
    saidaRef.current = () => {
      void avisarAplicada();
      aoSair();
    };
  });
  React.useEffect(
    () => () => {
      if (!aguardandoRef.current) return;
      aguardandoRef.current = false;
      saidaRef.current();
    },
    [],
  );

  /** O campo já foi preenchido: avisa o banco, sem travar a tela se falhar. */
  async function avisarAplicada() {
    try {
      await marcarAplicada({ familiaId, sugestaoIds: [sugestao.id] });
    } catch {
      // volta na próxima abertura da entrevista e é marcada de novo
    }
  }

  async function escolherDpp(atualizar: boolean) {
    if (atualizando) return;
    if (!atualizar) {
      aguardandoRef.current = false;
      await avisarAplicada();
      aoSair();
      return;
    }
    definirAtualizando(true);
    definirErro(null);
    try {
      const resultado = await atualizarDpp({
        sugestaoId: sugestao.id,
        familiaId,
      });
      if (!resultado.ok) {
        definirErro(resultado.erro);
        return;
      }
      aguardandoRef.current = false;
      aoSair();
    } catch {
      definirErro(
        "Sem sinal agora. A DPP da família continua como estava; tente de novo quando a conexão voltar.",
      );
    } finally {
      definirAtualizando(false);
    }
  }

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
      if (decisao === "confirmada") {
        aoConfirmar();
        if (podeAtualizarDpp) {
          aguardandoRef.current = true;
          definirPerguntaDpp(true);
          return;
        }
        await avisarAplicada();
      }
      aoSair();
    } catch {
      definirErro(
        "Sem sinal agora. A sugestão continua aqui; tente de novo quando a conexão voltar ou preencha o campo à mão.",
      );
    } finally {
      definirEnviando(null);
    }
  }

  if (perguntaDpp) {
    return (
      <div
        data-sugestao-transcricao={sugestao.campo}
        data-pergunta-dpp
        className="rounded-2 bg-dourado-claro my-1 flex flex-col gap-2 px-3 py-2"
      >
        <p className="text-apoio text-texto font-semibold">
          Atualizar também a DPP da família?
        </p>
        <p className="text-apoio text-texto break-words">
          {dppAtual
            ? `A DPP da família hoje é ${formatarData(dppAtual) ?? dppAtual}.`
            : "A família ainda não tem DPP no cadastro."}{" "}
          A que você acabou de confirmar é {sugestao.exibicao}.
        </p>
        <p className="text-apoio text-texto-2 break-words">
          Atualizar muda a idade gestacional, o alerta das 34 semanas e o radar
          de nascimentos desta família. Se você manter a atual, a data
          confirmada vale só para esta entrevista.
        </p>
        <div className="flex flex-wrap gap-2">
          <Botao
            type="button"
            variante="secundario"
            tamanho="compacto"
            largaTotal
            carregando={atualizando}
            rotuloCarregando="Atualizando"
            onClick={() => void escolherDpp(true)}
          >
            Atualizar a DPP da família
          </Botao>
          <Botao
            type="button"
            variante="fantasma"
            tamanho="compacto"
            disabled={atualizando}
            onClick={() => void escolherDpp(false)}
          >
            Manter a DPP atual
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
