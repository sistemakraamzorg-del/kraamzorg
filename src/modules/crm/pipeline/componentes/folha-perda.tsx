"use client";

import * as React from "react";
import { useActionState } from "react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import {
  Dialogo,
  DialogoConteudo,
  DialogoFechar,
  DialogoRodape,
} from "@/components/ui/dialogo";
import { EscolhaUnica } from "@/components/ui/escolha-unica";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { NumeroPipeline } from "@/lib/dados/tipos";
import { rotulo } from "@/lib/rotulos-a-confirmar";
import { acaoMarcarPerdido } from "../acoes";
import { estadoInicialPipeline } from "../estado-acoes";
import { MOTIVOS_PERDA, ROTULO_MOTIVO_PERDA } from "../estagios";

/**
 * Folha "Marcar como perdido" (P15 item 2, protótipo `comercial-pipeline.html`,
 * folha `folha-perda`): motivo obrigatório em pílulas, detalhe opcional.
 * Confirmação por folha porque não há desfazer aqui (a família sai do
 * pipeline e para de receber follow-up).
 */
export function FolhaPerda({
  aberta,
  aoFechar,
  oportunidadeId,
  pipeline,
  nomeFamilia,
  estagioAtual,
}: {
  aberta: boolean;
  aoFechar: () => void;
  oportunidadeId: string;
  pipeline: NumeroPipeline;
  nomeFamilia: string;
  /** Estágio de onde a família sai. Em nutrição (P1), perdido é para quem
   * fechou com outra empresa (PRD 7.1, D-23): o motivo já vem escolhido e a
   * folha explica a diferença. */
  estagioAtual?: string | null;
}) {
  const daNutricao = pipeline === 1 && estagioAtual === "nutricao";
  const [estado, acao, enviando] = useActionState(
    async (_anterior: typeof estadoInicialPipeline, formulario: FormData) => {
      const resultado = await acaoMarcarPerdido(
        estadoInicialPipeline,
        formulario,
      );
      if (resultado.sucesso) aoFechar();
      return resultado;
    },
    estadoInicialPipeline,
  );

  return (
    <Dialogo
      open={aberta}
      onOpenChange={(valor) => {
        if (!valor) aoFechar();
      }}
    >
      <DialogoConteudo
        titulo={rotulo("marcarPerdido")}
        descricao={`A ${nomeFamilia} sai de Vendas e para de receber as mensagens de acompanhamento. Se a família voltar a escrever, ela reabre em Em conversa.${
          daNutricao
            ? " Perdido é para quem contou que fechou com outra empresa ou contratou outra solução. Quem só quer pensar ou achou caro continua em Nutrição."
            : ""
        }`}
        rotuloFechar="Fechar sem marcar como perdido"
      >
        <form action={acao} className="flex flex-col gap-6">
          <input type="hidden" name="oportunidadeId" value={oportunidadeId} />
          <input type="hidden" name="pipeline" value={pipeline} />
          <EscolhaUnica
            rotulo={rotulo("motivoPerda")}
            name="motivo"
            valorPadrao={daNutricao ? "optou_outro_servico" : undefined}
            opcoes={MOTIVOS_PERDA.map((motivo) => ({
              valor: motivo,
              rotulo: ROTULO_MOTIVO_PERDA[motivo],
            }))}
          />
          <CampoTexto
            rotulo="Detalhe"
            name="detalhe"
            opcional
            multilinha
            linhas={3}
            descricao="Ajuda quem lê o relatório a entender o motivo."
          />
          {estado.erro ? (
            <FaixaAlerta variante="erro" titulo={estado.erro} />
          ) : null}
          <DialogoRodape>
            <DialogoFechar asChild>
              <Botao variante="secundario">Voltar</Botao>
            </DialogoFechar>
            <Botao
              type="submit"
              carregando={enviando}
              rotuloCarregando="Marcando"
            >
              {rotulo("marcarPerdido")}
            </Botao>
          </DialogoRodape>
        </form>
      </DialogoConteudo>
    </Dialogo>
  );
}
