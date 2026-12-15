"use client";

import * as React from "react";
import Link from "next/link";
import { Botao } from "@/components/ui/botao";
import { EscolhaUnica } from "@/components/ui/escolha-unica";
import { acaoMarcarEquipe, acaoVoltarParaLeads } from "../acoes";
import { estadoInicialPipeline } from "../estado-acoes";
import {
  CATEGORIAS_EQUIPE,
  ROTULO_CATEGORIA_EQUIPE,
  ROTULO_COLUNA_EQUIPE,
} from "../equipe";
import type { CartaoEquipe } from "../equipe";
import { haQuantoTempo } from "../idade-gestacional";
import {
  CLASSE_CARTAO,
  CLASSE_COLUNA,
  CLASSE_RODAPE,
  CabecalhoColuna,
} from "./visual-quadro";

/**
 * Coluna "Equipe e parceiros" do quadro 1 (PRD D-40): enfermeiras, prestadores,
 * fornecedores e parceiros, fora das colunas de lead. Não é estágio: não
 * recebe cartão arrastado; o contato entra por "É da equipe ou parceiro" e sai
 * por "Voltar para leads".
 */
export function ColunaEquipe({ cartoes }: { cartoes: CartaoEquipe[] }) {
  const n = cartoes.length;
  return (
    <section aria-labelledby="titulo-equipe" className={CLASSE_COLUNA}>
      <CabecalhoColuna
        id="titulo-equipe"
        estagio="equipe"
        rotulo={ROTULO_COLUNA_EQUIPE}
        contagem={n}
        dica={`${n === 1 ? "1 contato" : `${n} contatos`} da equipe e de parceiros. Não contam como lead.`}
      />
      {n === 0 ? (
        <p className="text-tinta-50 px-1 pb-2 text-[11.5px]">
          Ninguém aqui agora. Enfermeiras, prestadores e fornecedores aparecem
          nesta coluna.
        </p>
      ) : null}
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain lg:max-h-[calc(100dvh-22rem)]">
        {cartoes.map((c) => (
          <article key={c.conversaId} className={CLASSE_CARTAO}>
            <h3 className="truncate font-sans text-[13px] font-semibold">
              {c.nome ?? "Contato sem nome"}
            </h3>
            <p className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="bg-argila-clara text-marinho rounded-[4px] px-[5px] py-px text-[10.5px] font-semibold">
                {ROTULO_CATEGORIA_EQUIPE[c.categoria] ?? "Equipe"}
              </span>
              <span className="text-tinta-50 text-[11px]">
                {haQuantoTempo(c.ultimaAtividadeEm)}
              </span>
            </p>
            <div className={CLASSE_RODAPE}>
              <Link
                href={`/conversas/${c.conversaId}`}
                className="min-h-toque inline-flex items-center text-[12px] font-semibold underline underline-offset-4 lg:min-h-6"
              >
                Abrir conversa
              </Link>
              {c.automatico ? (
                <span className="text-tinta-50 text-[11px]">
                  Reconhecida pelo telefone do cadastro.
                </span>
              ) : (
                <VoltarParaLeads conversaId={c.conversaId} />
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** "Voltar para leads": desfaz a marcação da conversa. */
export function VoltarParaLeads({ conversaId }: { conversaId: string }) {
  const [estado, acao, enviando] = React.useActionState(
    acaoVoltarParaLeads,
    estadoInicialPipeline,
  );
  return (
    <form action={acao} className="flex flex-col gap-1">
      <input type="hidden" name="conversaId" value={conversaId} />
      <Botao
        type="submit"
        variante="fantasma"
        tamanho="compacto"
        carregando={enviando}
        rotuloCarregando="Devolvendo"
      >
        Voltar para leads
      </Botao>
      {estado.erro ? (
        <p role="alert" className="text-alerta-texto text-[11.5px]">
          {estado.erro}
        </p>
      ) : null}
    </form>
  );
}

/**
 * "É da equipe ou parceiro": no cartão do quadro (pela família) ou na conversa.
 * Marcar não envia mensagem e não muda a etapa; a Isadora para de responder a
 * esse contato como se fosse lead.
 */
export function MarcarEquipe({
  conversaId,
  familiaId,
  inicioAberto = false,
}: {
  conversaId?: string;
  familiaId?: string;
  /** Na conversa, quem abre é o item do menu. */
  inicioAberto?: boolean;
}) {
  const [aberto, definirAberto] = React.useState(inicioAberto);
  const [estado, acao, enviando] = React.useActionState(
    acaoMarcarEquipe,
    estadoInicialPipeline,
  );
  if (estado.sucesso)
    return (
      <p role="status" className="text-apoio text-texto-2 mt-3">
        {estado.sucesso}
      </p>
    );
  if (!aberto)
    return (
      <Botao
        type="button"
        variante="fantasma"
        className="mt-3 w-full"
        onClick={() => definirAberto(true)}
      >
        É da equipe ou parceiro
      </Botao>
    );
  return (
    <form
      action={acao}
      className="border-linha mt-3 flex flex-col gap-3 border-t pt-3"
    >
      {conversaId ? (
        <input type="hidden" name="conversaId" value={conversaId} />
      ) : (
        <input type="hidden" name="familiaId" value={familiaId} />
      )}
      <EscolhaUnica
        rotulo="Quem é este contato"
        name="categoria"
        opcoes={CATEGORIAS_EQUIPE.map((valor) => ({
          valor,
          rotulo: ROTULO_CATEGORIA_EQUIPE[valor] ?? valor,
        }))}
      />
      <p className="text-apoio text-texto-2">
        O contato sai das colunas de lead e vai para Equipe e parceiros. A
        Isadora deixa de responder a ele como se fosse uma família. Nenhuma
        mensagem é enviada.
      </p>
      {estado.erro ? (
        <p role="alert" className="text-alerta-texto text-apoio">
          {estado.erro}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Botao
          type="submit"
          tamanho="compacto"
          carregando={enviando}
          rotuloCarregando="Salvando"
        >
          Mover para Equipe e parceiros
        </Botao>
        <Botao
          type="button"
          variante="fantasma"
          tamanho="compacto"
          onClick={() => definirAberto(false)}
        >
          Cancelar
        </Botao>
      </div>
    </form>
  );
}
