"use client";

import * as React from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ArrowRight, ChevronDown, MoreVertical } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { cn } from "@/lib/utils";
import type { Papel } from "@/lib/auth/papeis";
import type { NumeroPipeline } from "@/lib/dados/tipos";
import {
  destinosPermitidos,
  papelProvavelmenteConfirma,
  rotuloEstagio,
} from "../estagios";
import { acaoTransicionar } from "../acoes";
import { estadoInicialPipeline } from "../estado-acoes";
import type { CartaoPipelineTela } from "../tipos";
import { FolhaPerda } from "./folha-perda";
import { FolhaSaidaIntercorrencia } from "./folha-saida-intercorrencia";
import { ehVoltaDaIntercorrencia } from "./soltar";

/**
 * "Mover para" (P15 item 2, protótipo `comercial-pipeline.html`). Só lista
 * os destinos de `destinosPermitidos`; "Perdido" abre a folha de motivo em
 * vez de mudar na hora. Quem barra de verdade é `privado.transicionar`.
 */
export function MenuMover({
  cartao,
  pipeline,
  papeis,
  compacto = false,
}: {
  cartao: CartaoPipelineTela;
  pipeline: NumeroPipeline;
  /** Papéis da sessão logada, só para atenuar (não esconder) uma opção que o
   * papel provavelmente não confirma (cosmético; quem barra é o banco). */
  papeis: readonly Papel[];
  /** Só o ícone de três pontos (cartão compacto do quadro). */
  compacto?: boolean;
}) {
  const [aberto, definirAberto] = React.useState(false);
  const [perdaAberta, definirPerdaAberta] = React.useState(false);
  const [saidaIntercorrencia, definirSaidaIntercorrencia] = React.useState<
    string | null
  >(null);
  const [pendente, iniciarTransicao] = React.useTransition();
  const [erro, definirErro] = React.useState<string | null>(null);

  const estagioAtual = pipeline === 1 ? cartao.estagioP1 : cartao.estagioP2;
  // Saindo de intercorrência o banco só aceita a volta ao estágio anterior
  // (0006): quando a linha do tempo conta qual é, as outras voltas saem do menu.
  const anterior =
    estagioAtual === "intercorrencia" ? (cartao.estagioAnterior ?? null) : null;
  const destinos = destinosPermitidos(pipeline, estagioAtual).filter(
    (d) =>
      !anterior ||
      d.estagio === anterior ||
      !ehVoltaDaIntercorrencia(pipeline, d.estagio),
  );

  if (destinos.length === 0) return null;

  function mover(para: string) {
    if (para === "perdido") {
      definirAberto(false);
      definirPerdaAberta(true);
      return;
    }
    // Sair de intercorrência exige motivo (PRD 7.2, 0006_maquinas_estado.sql):
    // sem ele o banco recusa a transição em vez de aplicá-la.
    if (estagioAtual === "intercorrencia") {
      definirAberto(false);
      definirSaidaIntercorrencia(para);
      return;
    }
    definirErro(null);
    const formulario = new FormData();
    formulario.set("oportunidadeId", cartao.oportunidadeId);
    formulario.set("pipeline", String(pipeline));
    formulario.set("para", para);
    iniciarTransicao(async () => {
      const resultado = await acaoTransicionar(
        estadoInicialPipeline,
        formulario,
      );
      if (resultado.erro) definirErro(resultado.erro);
      definirAberto(false);
    });
  }

  return (
    <>
      <DropdownMenu.Root open={aberto} onOpenChange={definirAberto}>
        <DropdownMenu.Trigger asChild>
          {compacto ? (
            <button
              type="button"
              disabled={pendente}
              aria-label={`Mover ${cartao.nomeFamilia} para outro estágio`}
              title="Mover para"
              className="rounded-pilula text-texto-2 hover:bg-marinho-08 hover:text-texto size-toque inline-flex flex-none items-center justify-center disabled:opacity-50 lg:size-6"
            >
              <MoreVertical aria-hidden="true" className="size-4" />
            </button>
          ) : (
            <Botao
              variante="fantasma"
              tamanho="compacto"
              disabled={pendente}
              iconeDireita={
                <ChevronDown aria-hidden="true" className="size-4" />
              }
            >
              Mover para
            </Botao>
          )}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            onClick={(e) => e.stopPropagation()}
            className="rounded-2 border-linha bg-superficie shadow-2 z-50 flex min-w-56 flex-col gap-1 border p-2"
          >
            <DropdownMenu.Label className="text-mini text-texto-2 px-2 pt-1 pb-1">
              A partir de {rotuloEstagio(pipeline, estagioAtual as never)}
            </DropdownMenu.Label>
            {destinos.map((destino) => {
              const provavel = papelProvavelmenteConfirma(
                papeis,
                destino.papelMinimo,
                estagioAtual,
              );
              return (
                <DropdownMenu.Item
                  key={destino.estagio}
                  onSelect={(evento) => {
                    evento.preventDefault();
                    mover(destino.estagio);
                  }}
                  className={cn(
                    "rounded-pilula text-apoio text-texto min-h-toque flex cursor-pointer items-center gap-2 px-3 font-medium outline-none select-none",
                    "hover:bg-marinho-08 data-[highlighted]:bg-marinho-08",
                    !provavel && "text-texto-2",
                  )}
                >
                  <ArrowRight aria-hidden="true" className="size-4" />
                  {destino.rotulo}
                  {destino.estagio === "perdido" ? ", com motivo" : ""}
                </DropdownMenu.Item>
              );
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {erro ? (
        <p
          role="alert"
          className={
            compacto
              ? "text-apoio text-alerta bg-superficie border-linha rounded-2 shadow-2 absolute top-full right-0 z-20 w-48 border p-2"
              : "text-apoio text-alerta mt-1"
          }
        >
          {erro}
        </p>
      ) : null}
      {/* Os diálogos moram no portal, mas os cliques sobem pela árvore do
          React até o cartão e abririam o painel de detalhes por cima. */}
      <div onClick={(e) => e.stopPropagation()}>
        <FolhaPerda
          aberta={perdaAberta}
          aoFechar={() => definirPerdaAberta(false)}
          oportunidadeId={cartao.oportunidadeId}
          pipeline={pipeline}
          nomeFamilia={cartao.nomeFamilia}
          estagioAtual={estagioAtual}
        />
        {saidaIntercorrencia ? (
          <FolhaSaidaIntercorrencia
            aberta
            aoFechar={() => definirSaidaIntercorrencia(null)}
            oportunidadeId={cartao.oportunidadeId}
            pipeline={pipeline}
            destinoEstagio={saidaIntercorrencia}
            destinoRotulo={rotuloEstagio(
              pipeline,
              saidaIntercorrencia as never,
            )}
            nomeFamilia={cartao.nomeFamilia}
          />
        ) : null}
      </div>
    </>
  );
}
