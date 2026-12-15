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
import { etapaDentroDaColuna, rotuloColuna } from "../colunas";
import type { ColunaConfig } from "../colunas";
import { ORDEM_P1, ORDEM_P2, rotuloEstagio } from "../estagios";
import { ROTULO_COLUNA_SESSAO_NAO_REALIZADA } from "../sessao-nao-realizada";
import type { CartaoPipelineTela } from "../tipos";
import { CartaoOportunidadePipeline } from "./cartao-oportunidade";
import { DetalheOportunidade } from "./detalhe-oportunidade";
import { FolhaPerda } from "./folha-perda";
import { FolhaSaidaIntercorrencia } from "./folha-saida-intercorrencia";
import { decidirSoltarNaColuna } from "./soltar";
import { CLASSE_COLUNA, CLASSE_QUADRO, CabecalhoColuna } from "./visual-quadro";

type Estagio = (typeof ORDEM_P1)[number] | (typeof ORDEM_P2)[number];

/** Chave da coluna de sessões que não viraram reunião (P1, depois de
 * "sessao_venda_agendada"). Não é um estágio do banco. */
const CHAVE_SESSAO_NAO_REALIZADA = "sessao_nao_realizada";

interface GrupoQuadro {
  /** Primeiro estágio da coluna, ou a chave da coluna de sessão não realizada. */
  estagio: Estagio | typeof CHAVE_SESSAO_NAO_REALIZADA;
  /** Estágios do banco que a coluna agrupa (vazio na coluna de sessão). */
  estagios: readonly Estagio[];
  rotulo: string;
  cartoes: CartaoPipelineTela[];
}

/**
 * Quadro kanban do pipeline: colunas por estágio (no pipeline 2, colunas de
 * exibição que podem agrupar estágios, PRD 7.2 [v4.8]), cartões arrastáveis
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
  colunas,
  colunaDepoisDaPrimeira,
}: {
  pipeline: NumeroPipeline;
  cartoes: CartaoPipelineTela[];
  papeis: readonly Papel[];
  /** Colunas de exibição do quadro (`parametro.pipeline_colunas` e `pipeline_colunas_p1`), já consertadas. */
  colunas?: readonly ColunaConfig[];
  /** Coluna que não é estágio, logo depois da primeira ("Equipe e parceiros", D-40). */
  colunaDepoisDaPrimeira?: React.ReactNode;
}) {
  const campo = pipeline === 1 ? "estagioP1" : "estagioP2";
  // Estágio mostrado enquanto a ação ainda não voltou (otimista).
  const [otimista, definirOtimista] = React.useState<Record<string, Estagio>>(
    {},
  );
  const [arrastando, definirArrastando] = React.useState<{
    id: string;
    origem: Estagio;
    /** Estágio antes da intercorrência, quando a linha do tempo conta. */
    anterior: Estagio | null;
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
  // As colunas vêm do parâmetro e podem juntar estágios (PRD 7.2, R6c).
  const definicoes: {
    estagios: readonly Estagio[];
    rotulo: string;
    visivel: boolean;
  }[] = colunas
    ? colunas.map((c) => ({
        estagios: c.estagios,
        rotulo: rotuloColuna(c),
        visivel: c.visivel,
      }))
    : (pipeline === 1 ? ORDEM_P1 : ORDEM_P2).map((estagio) => ({
        estagios: [estagio],
        rotulo: rotuloEstagio(pipeline, estagio),
        visivel: true,
      }));
  const grupos: GrupoQuadro[] = [];
  for (const definicao of definicoes) {
    const doGrupo = efetivos.filter(
      (c) =>
        c.situacaoSessao === null &&
        definicao.estagios.includes(c[campo] as Estagio) &&
        // K-08: perda gestacional não é perda comercial; fica na ficha, sem cartão em Perdido.
        !(c[campo] === "perdido" && c.motivoPerda === "perda_gestacional"),
    );
    // Coluna escondida só some enquanto estiver vazia: nenhuma família
    // desaparece do quadro por causa da configuração.
    if (definicao.visivel || doGrupo.length > 0) {
      grupos.push({
        estagio: definicao.estagios[0]!,
        estagios: definicao.estagios,
        rotulo: definicao.rotulo,
        cartoes: doGrupo,
      });
    }
    if (
      pipeline === 1 &&
      definicao.estagios.includes("sessao_venda_agendada" as Estagio)
    ) {
      grupos.push({
        estagio: CHAVE_SESSAO_NAO_REALIZADA,
        estagios: [],
        rotulo: ROTULO_COLUNA_SESSAO_NAO_REALIZADA,
        cartoes: efetivos.filter((c) => c.situacaoSessao !== null),
      });
    }
  }

  function aoSoltar(destino: readonly Estagio[]) {
    const em = arrastando;
    definirArrastando(null);
    definirAlvo(null);
    if (!em) return;
    const cartao = efetivos.find((c) => c.oportunidadeId === em.id);
    if (!cartao) return;
    const decisao = decidirSoltarNaColuna(
      pipeline,
      em.origem,
      destino,
      em.anterior,
    );
    if (decisao.tipo === "nada") return;
    if (decisao.tipo === "recusado") {
      definirAviso(
        decisao.motivo === "volta_intercorrencia"
          ? em.anterior
            ? `A família só volta da intercorrência para a etapa em que estava antes: ${rotuloEstagio(pipeline, em.anterior as never)}. Ela ficou onde estava.`
            : "A família só volta da intercorrência para a etapa em que estava antes. Abra o menu Mover para no cartão e escolha essa etapa. Ela ficou onde estava."
          : "Esse passo não existe a partir desse estágio. A família ficou onde estava.",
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

  if (cartoes.length === 0 && !colunaDepoisDaPrimeira) {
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
        {grupos.map((grupo, indice) => {
          const virtual = grupo.estagio === CHAVE_SESSAO_NAO_REALIZADA;
          const daPropriaColuna =
            arrastando !== null && grupo.estagios.includes(arrastando.origem);
          const permitido =
            !virtual &&
            arrastando !== null &&
            !daPropriaColuna &&
            decidirSoltarNaColuna(
              pipeline,
              arrastando.origem,
              grupo.estagios,
              arrastando.anterior,
            ).tipo !== "recusado";
          const n = grupo.cartoes.length;
          // Só a coluna que é o Atendimento liberado e nada mais recolhe: se a
          // diretoria juntar outra etapa a ela, os cartões da outra aparecem.
          const recolhida =
            pipeline === 2 &&
            grupo.estagios.length === 1 &&
            grupo.estagios[0] === "atendimento_liberado" &&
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
            <React.Fragment key={grupo.estagio}>
              <section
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
                  if (!virtual) aoSoltar(grupo.estagios);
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
                } ${arrastando && !permitido && !daPropriaColuna ? "opacity-60" : ""}`}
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
                      className="min-h-toque font-semibold underline underline-offset-4 lg:min-h-6"
                    >
                      Ver no Atendimento
                    </Link>
                    <button
                      type="button"
                      onClick={() => definirLiberadosAbertos(true)}
                      className="min-h-toque text-left underline underline-offset-4 lg:min-h-6"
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
                          anterior: cartao.estagioAnterior ?? null,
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
                        etapaNaColuna={etapaDentroDaColuna(
                          cartao[campo] as Estagio | null,
                          grupo.estagios,
                          grupo.rotulo,
                        )}
                        aoAbrir={() => definirDetalheId(cartao.oportunidadeId)}
                      />
                    </div>
                  ))}
                </div>
              </section>
              {indice === 0 ? colunaDepoisDaPrimeira : null}
            </React.Fragment>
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
          estagioAtual={perda.estagioP1}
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
