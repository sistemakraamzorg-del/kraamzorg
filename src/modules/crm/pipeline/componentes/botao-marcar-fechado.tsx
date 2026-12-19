"use client";

import * as React from "react";
import Link from "next/link";
import { CircleCheck, MessageCircle } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import {
  Dialogo,
  DialogoConteudo,
  DialogoFechar,
  DialogoGatilho,
  DialogoRodape,
} from "@/components/ui/dialogo";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { Papel } from "@/lib/auth/papeis";
import type { NumeroPipeline } from "@/lib/dados/tipos";
import { acaoMarcarFechado } from "@/modules/crm/proposta/acoes";
import type { ResultadoLinkFormulario } from "@/modules/crm/proposta/estado-acoes";

/** P1 e P2 de onde a família pode ser marcada como fechada (até Ganho). */
const ESTAGIOS_P1 = ["qualificado", "nutricao", "sessao_venda_realizada"];
const ESTAGIOS_P2 = ["proposta_enviada", "em_negociacao"];

export function podeMarcarFechado(
  pipeline: NumeroPipeline,
  estagio: string | null,
  papeis: readonly Papel[],
): boolean {
  if (!papeis.includes("comercial") && !papeis.includes("diretoria"))
    return false;
  if (!estagio) return false;
  return pipeline === 1
    ? ESTAGIOS_P1.includes(estagio)
    : pipeline === 2 && ESTAGIOS_P2.includes(estagio);
}

/**
 * "Marcar como fechado" (respostas Camila 18/12, item 2): leva a família a
 * Ganho pelo caminho do formulário do contrato, com confirmação antes. Não
 * pula etapa no banco: quem anda é api.gerar_link_formulario_contrato.
 */
export function BotaoMarcarFechado({
  oportunidadeId,
  familiaId,
  nomeFamilia,
}: {
  oportunidadeId: string;
  familiaId: string;
  nomeFamilia: string;
}) {
  const [aberto, definirAberto] = React.useState(false);
  const [pendente, iniciar] = React.useTransition();
  const [resultado, definirResultado] =
    React.useState<ResultadoLinkFormulario | null>(null);

  function confirmar() {
    definirResultado(null);
    iniciar(async () => {
      definirResultado(await acaoMarcarFechado(oportunidadeId, familiaId));
    });
  }

  const feito = resultado?.ok ? resultado : null;

  return (
    <Dialogo
      open={aberto}
      onOpenChange={(valor) => {
        definirAberto(valor);
        if (!valor) definirResultado(null);
      }}
    >
      <DialogoGatilho asChild>
        <Botao
          variante="secundario"
          className="mt-3 w-full"
          iconeEsquerda={<CircleCheck aria-hidden="true" className="size-4" />}
        >
          Marcar como fechado
        </Botao>
      </DialogoGatilho>
      <DialogoConteudo
        titulo={feito ? "Família em Ganho" : "Marcar como fechado?"}
        descricao={
          feito
            ? "Envie o texto abaixo para a família preencher os dados do contrato."
            : `${nomeFamilia} vai para Ganho, com a proposta salva, e o link do formulário do contrato é gerado para você enviar. O contrato e a cobrança seguem pela tela do contrato.`
        }
        rotuloFechar="Fechar"
      >
        {feito ? (
          <div className="flex flex-col gap-3">
            <p className="rounded-2 bg-areia-clara text-apoio text-texto p-3 whitespace-pre-wrap">
              {feito.texto}
            </p>
            {feito.whatsapp ? (
              <Botao
                asChild
                iconeEsquerda={
                  <MessageCircle aria-hidden="true" className="size-4" />
                }
              >
                <a href={feito.whatsapp} target="_blank" rel="noreferrer">
                  Abrir no WhatsApp
                </a>
              </Botao>
            ) : feito.motivoSemWhatsapp ? (
              <FaixaAlerta variante="info" titulo={feito.motivoSemWhatsapp} />
            ) : null}
            <Botao asChild variante="fantasma">
              <Link href={`/familias/${familiaId}/proposta`}>
                Registrar o envio na proposta
              </Link>
            </Botao>
          </div>
        ) : (
          <>
            {resultado && !resultado.ok ? (
              <FaixaAlerta variante="erro" titulo={resultado.erro} />
            ) : null}
            <DialogoRodape>
              <DialogoFechar asChild>
                <Botao variante="secundario">Cancelar</Botao>
              </DialogoFechar>
              <Botao
                onClick={confirmar}
                carregando={pendente}
                rotuloCarregando="Fechando"
              >
                Sim, fechar
              </Botao>
            </DialogoRodape>
          </>
        )}
      </DialogoConteudo>
    </Dialogo>
  );
}
