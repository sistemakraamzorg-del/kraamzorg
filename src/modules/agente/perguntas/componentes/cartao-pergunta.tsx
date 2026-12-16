"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { Cartao } from "@/components/ui/cartao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import { estadoInicialAgente } from "../../estado-acoes";
import { quandoRecebida } from "../../formatacao";
import { acaoResponderPergunta } from "../acoes";
import type { PerguntaTela, TipoPergunta } from "../dados";

const ROTULO_TIPO: Record<TipoPergunta, string> = {
  area: "Região de atendimento",
  duvida: "Dúvida",
  horario_edilaine: "Horário da reunião",
  mesmo_dia: "Reunião no mesmo dia",
};

/**
 * Uma consulta aberta da Isadora, com o campo da resposta. O banco decide
 * o que vale (tamanho, resposta vazia só na consulta de horário); aqui o
 * campo só deixa de ser obrigatório nesse caso.
 */
export function CartaoPergunta({ pergunta }: { pergunta: PerguntaTela }) {
  const [estado, acao, enviando] = useActionState(
    acaoResponderPergunta,
    estadoInicialAgente,
  );
  const deHorario = pergunta.tipo === "horario_edilaine";
  const quando = quandoRecebida(pergunta.criadoEm);

  return (
    <Cartao
      className="flex flex-col gap-3"
      aria-labelledby={`pergunta-${pergunta.id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Selo>{ROTULO_TIPO[pergunta.tipo]}</Selo>
        {quando ? (
          <span className="text-apoio text-texto-2">recebida {quando}</span>
        ) : null}
      </div>
      <h3 id={`pergunta-${pergunta.id}`} className="text-3 font-semibold">
        {pergunta.familiaNome ?? "Contato sem família"}
      </h3>
      <p className="text-texto whitespace-pre-wrap">{pergunta.pergunta}</p>

      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo="A resposta não foi enviada">
          {estado.erro}
        </FaixaAlerta>
      ) : null}

      <form action={acao} className="flex flex-col gap-3">
        <input type="hidden" name="consultaId" value={pergunta.id} />
        <CampoTexto
          id={`resposta-${pergunta.id}`}
          name="resposta"
          rotulo="Sua resposta para a Isadora"
          descricao={
            deHorario
              ? "Se você já abriu um horário na agenda, pode responder sem escrever nada."
              : "A Isadora leva a resposta à família com as palavras dela."
          }
          multilinha
          linhas={3}
          required={!deHorario}
          opcional={deHorario}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Botao
            type="submit"
            tamanho="compacto"
            carregando={enviando}
            rotuloCarregando="Enviando"
          >
            Responder à Isadora
          </Botao>
          <Botao asChild variante="fantasma" tamanho="compacto">
            <Link href={`/conversas/${pergunta.conversaId}`}>Ver conversa</Link>
          </Botao>
        </div>
      </form>
    </Cartao>
  );
}
