"use client";

import * as React from "react";
import Link from "next/link";
import { FolhaLupa } from "@/components/ilustracoes";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { Papel } from "@/lib/auth/papeis";
import type { NumeroPipeline } from "@/lib/dados/tipos";
import { acaoTransicionar } from "../acoes";
import { estadoInicialPipeline } from "../estado-acoes";
import { ORDEM_P1, ORDEM_P2, rotuloEstagio } from "../estagios";
import { ROTULO_COLUNA_SESSAO_NAO_REALIZADA } from "../sessao-nao-realizada";
import type { CartaoPipelineTela } from "../tipos";
import { CartaoOportunidadePipeline } from "./cartao-oportunidade";
import { DetalheOportunidade } from "./detalhe-oportunidade";
import { FolhaPerda } from "./folha-perda";
import { FolhaSaidaIntercorrencia } from "./folha-saida-intercorrencia";
import { decidirSoltar } from "./soltar";
import { CLASSE_COLUNA, CLASSE_QUADRO, CabecalhoColuna } from "./visual-quadro";

type Estagio = (typeof ORDEM_P1)[number] | (typeof ORDEM_P2)[number];

/** Chave da coluna de sessões que não viraram reunião (P1, depois de
 * "sessao_venda_agendada"). Não é um estágio do banco. */
const CHAVE_SESSAO_NAO_REALIZADA = "sessao_nao_realizada";

interface GrupoQuadro {
  /** Estágio do banco, ou a chave da coluna de sessão não realizada. */
  estagio: Estagio | typeof CHAVE_SESSAO_NAO_REALIZADA;
  rotulo: string;
  cartoes: CartaoPipelineTela[];
}

/**
 * Quadro kanban do pipeline: colunas por estágio, cartões arrastáveis
 * (API nativa de arrastar e soltar) e o menu "Mover para" como alternativa
 * para toque e teclado. Soltar usa a mesma ação do menu (`acaoTransicionar`,
 * que passa por `privado.transicionar`), com atualização otimista que volta
 * atrás se o banco recusar. "Perdido" e sair de intercorrência abrem as
 * mesmas folhas do menu.
 */
export function QuadroPipeline({
  pipeline,
  cartoes,
  papeis,
}: {
  pipeline: NumeroPipeline;
  cartoes: CartaoPipelineTela[];
  papeis: readonly Papel[];
}) {
  const ordem = pipeline === 1 ? ORDEM_P1 : ORDEM_P2;
  const campo = pipeline === 1 ? "estagioP1" : "estagioP2";
  // Estágio mostrado enquanto a ação ainda não voltou (otimista).
  const [otimista, definirOtimista] = React.useState<Record<string, Estagio>>(
    {},
  );
  const [arrastando, definirArrastando] = React.useState<{
    id: string;
    origem: Estagio;
  } | null>(null);
  const [alvo, definirAlvo] = React.useState<GrupoQuadro["estagio"] | null>(
    null,
  );
  const [detalheId, definirDetalheId] = React.useState<string | null>(null);
  const [aviso, definirAviso] = React.useState<string | null>(null);
  const [perda, definirPerda] = React.useState<CartaoPipelineTela | null>(null);
  const [saida, definirSaida] = React.useState<{
    cartao: CartaoPipelineTela;
    para: Estagio;
  } | null>(null);
  // K-01: última coluna do P2 acumula famílias que já seguem no Atendimento.
  const [liberadosAbertos, definirLiberadosAbertos] = React.useState(false);
  const [, iniciarTransicao] = React.useTransition();

  // Chegou dado novo do servidor: o otimista cumpriu o papel.
  const [vistos, definirVistos] = React.useState(cartoes);
  if (vistos !== cartoes) {
    definirVistos(cartoes);
    definirOtimista({});
  }

  const efetivos = cartoes.map((c) =>
    otimista[c.oportunidadeId]
      ? // Movido agora: sai da coluna de sessão não realizada na hora.
        { ...c, [campo]: otimista[c.oportunidadeId], situacaoSessao: null }
      : c,
  ) as CartaoPipelineTela[];

  const detalhe = efetivos.find((c) => c.oportunidadeId === detalheId) ?? null;
  const total = efetivos.length;

  // Revisão 1 (15/10): a coluna de sessão não realizada leva quem tem
  // situação (regra em sessao-nao-realizada.ts), logo depois de "Sessão
  // agendada". Não é estágio do banco: não recebe cartão arrastado.
  const grupos: GrupoQuadro[] = [];
  for (const estagio of ordem) {
    grupos.push({
      estagio,
      rotulo: rotuloEstagio(pipeline, estagio),
      cartoes: efetivos.filter(
        (c) =>
          c.situacaoSessao === null &&
          c[campo] === estagio &&
          // K-08: perda gestacional não é perda comercial; fica na ficha, sem cartão em Perdido.
          !(estagio === "perdido" && c.motivoPerda === "perda_gestacional"),
      ),
    });
    if (pipeline === 1 && estagio === "sessao_venda_agendada") {
      grupos.push({
        estagio: CHAVE_SESSAO_NAO_REALIZADA,
        rotulo: ROTULO_COLUNA_SESSAO_NAO_REALIZADA,
        cartoes: efetivos.filter((c) => c.situacaoSessao !== null),
      });
    }
  }

  function aoSoltar(destino: Estagio) {
    const em = arrastando;
    definirArrastando(null);
    definirAlvo(null);
    if (!em) return;
    const cartao = efetivos.find((c) => c.oportunidadeId === em.id);
    if (!cartao) return;
    const decisao = decidirSoltar(pipeline, em.origem, destino);
    if (decisao.tipo === "nada") return;
    if (decisao.tipo === "recusado") {
      definirAviso(
        "Esse passo não existe a partir desse estágio. A família ficou onde estava.",
      );
      return;
    }
    definirAviso(null);
    if (decisao.tipo === "perda") return definirPerda(cartao);
    if (decisao.tipo === "saida_intercorrencia")
      return definirSaida({ cartao, para: decisao.para });

    definirOtimista((o) => ({ ...o, [em.id]: decisao.para }));
    const formulario = new FormData();
    formulario.set("oportunidadeId", em.id);
    formulario.set("pipeline", String(pipeline));
    formulario.set("para", decisao.para);
    iniciarTransicao(async () => {
      try {
        const resultado = await acaoTransicionar(
          estadoInicialPipeline,
          formulario,
        );
        if (resultado.erro) throw new Error(resultado.erro);
      } catch (erro) {
        definirOtimista((o) => {
          const { [em.id]: _, ...resto } = o;
          return resto;
        });
        definirAviso(
          erro instanceof Error && erro.message
            ? erro.message
            : "Não foi possível mover a família agora. Ela voltou para onde estava.",
        );
      }
    });
  }

  if (cartoes.length === 0) {
    return (
      <EstadoVazio
        nivelTitulo="h2"
        ilustracao={<FolhaLupa tamanho={112} />}
        titulo="Nenhuma família com esses filtros"
        texto="Troque os filtros ou a busca. Se a lista inteira está vazia, ainda não há nenhuma família nesta etapa."
      />
    );
  }

  return (
    <>
      {aviso ? (
        <div className="pt-2">
          <FaixaAlerta variante="erro" titulo={aviso} />
        </div>
      ) : null}
      <div
        className={CLASSE_QUADRO}
        role="region"
        aria-label={`Etapas ${pipeline === 1 ? "de entrada" : "da venda"}. Arraste um cartão para outra coluna ou use o botão Mover para.`}
        tabIndex={0}
      >
        {grupos.map((grupo) => {
          const virtual = grupo.estagio === CHAVE_SESSAO_NAO_REALIZADA;
          const permitido =
            !virtual &&
            arrastando !== null &&
            decidirSoltar(pipeline, arrastando.origem, grupo.estagio as Estagio)
              .tipo !== "recusado" &&
            arrastando.origem !== grupo.estagio;
          const n = grupo.cartoes.length;
          const recolhida =
            pipeline === 2 &&
            grupo.estagio === "atendimento_liberado" &&
            !liberadosAbertos;
          const por = (k: string) =>
            grupo.cartoes.filter((c) => c.classificacao === k).length;
          const dica =
            `${n === 1 ? "1 família" : `${n} famílias`}, ${total ? Math.round((n / total) * 100) : 0}% do funil.` +
            (n
              ? ` ${por("quente")} ${por("quente") === 1 ? "quente" : "quentes"}, ${por("morno")} ${por("morno") === 1 ? "morna" : "mornas"}, ${por("frio")} ${por("frio") === 1 ? "fria" : "frias"}.`
              : "");
          const destacado = alvo === grupo.estagio && permitido;
          return (
            <section
              key={grupo.estagio}
              aria-labelledby={`titulo-${grupo.estagio}`}
              onDragOver={(e) => {
                if (!arrastando) return;
                if (permitido) e.preventDefault();
                if (alvo !== grupo.estagio) definirAlvo(grupo.estagio);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  definirAlvo((a) => (a === grupo.estagio ? null : a));
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!virtual) aoSoltar(grupo.estagio as Estagio);
                else if (arrastando) {
                  definirArrastando(null);
                  definirAlvo(null);
                  definirAviso(
                    "Sessão não realizada é só uma visão. Mova a família para um estágio.",
                  );
                }
              }}
              className={`${CLASSE_COLUNA} motion-safe:transition-[box-shadow,opacity] motion-safe:duration-140 ${
                destacado ? "border-dourado bg-dourado-claro" : ""
              } ${arrastando && !permitido && arrastando.origem !== grupo.estagio ? "opacity-60" : ""}`}
            >
              <CabecalhoColuna
                id={`titulo-${grupo.estagio}`}
                estagio={grupo.estagio}
                rotulo={grupo.rotulo}
                contagem={n}
                dica={dica}
              />
              {recolhida && n > 0 ? (
                <div className="flex flex-col gap-1.5 px-1 pb-2 text-[11.5px]">
                  <p className="text-tinta-50">
                    {n === 1
                      ? "1 família já segue no Atendimento."
                      : `${n} famílias já seguem no Atendimento.`}
                  </p>
                  <Link
                    href="/familias?fase=atendimento"
                    className="min-h-toque lg:min-h-6 font-semibold underline underline-offset-4"
                  >
                    Ver no Atendimento
                  </Link>
                  <button
                    type="button"
                    onClick={() => definirLiberadosAbertos(true)}
                    className="min-h-toque lg:min-h-6 text-left underline underline-offset-4"
                  >
                    Mostrar os cartões aqui
                  </button>
                </div>
              ) : null}
              {grupo.cartoes.length === 0 ? (
                <p className="text-tinta-50 px-1 pb-2 text-[11.5px]">
                  {destacado
                    ? "Solte aqui para mover."
                    : "Nenhuma família neste estágio agora."}
                </p>
              ) : null}
              <div className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain lg:max-h-[calc(100dvh-22rem)]">
                {(recolhida ? [] : grupo.cartoes).map((cartao) => (
                  <div
                    key={cartao.oportunidadeId}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData(
                        "text/plain",
                        cartao.oportunidadeId,
                      );
                      definirAviso(null);
                      definirArrastando({
                        id: cartao.oportunidadeId,
                        origem: cartao[campo] as Estagio,
                      });
                    }}
                    onDragEnd={() => {
                      definirArrastando(null);
                      definirAlvo(null);
                    }}
                    className={`cursor-grab active:cursor-grabbing ${
                      arrastando?.id === cartao.oportunidadeId
                        ? "shadow-2 opacity-50 motion-safe:scale-[1.02]"
                        : ""
                    } motion-safe:transition-transform`}
                  >
                    <CartaoOportunidadePipeline
                      cartao={cartao}
                      pipeline={pipeline}
                      papeis={papeis}
                      aoAbrir={() => definirDetalheId(cartao.oportunidadeId)}
                    />
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <DetalheOportunidade
        cartao={detalhe}
        pipeline={pipeline}
        papeis={papeis}
        aoFechar={() => definirDetalheId(null)}
      />
      {perda ? (
        <FolhaPerda
          aberta
          aoFechar={() => definirPerda(null)}
          oportunidadeId={perda.oportunidadeId}
          pipeline={pipeline}
          nomeFamilia={perda.nomeFamilia}
        />
      ) : null}
      {saida ? (
        <FolhaSaidaIntercorrencia
          aberta
          aoFechar={() => definirSaida(null)}
          oportunidadeId={saida.cartao.oportunidadeId}
          pipeline={pipeline}
          destinoEstagio={saida.para}
          destinoRotulo={rotuloEstagio(pipeline, saida.para as never)}
          nomeFamilia={saida.cartao.nomeFamilia}
        />
      ) : null}
    </>
  );
}
