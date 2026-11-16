"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type {
  QuadroExtracao,
  StatusSugestao,
} from "@/lib/dados/tipos-transcricao";
import { formatarData } from "@/lib/formatacao";
import {
  acaoBuscarDadosNaTranscricao,
  acaoConfirmarSugestaoSessao,
  acaoDecidirSugestao,
} from "../acoes-extracao";
import { exibicaoDaSugestao } from "../extracao";

/**
 * Dados que a IA achou na transcrição de uma reunião (R6, ações 16 e 17;
 * PRD 6.3, D-30). Tudo aqui é sugestão: o valor só entra na ficha quando a
 * pessoa confirma. Na consulta pré-natal, a confirmação é na entrevista, ao
 * lado do campo. Na conversa de orientação (R6c), quem conduziu, a coordenação
 * e a diretoria confirmam aqui mesmo: a DPP pode atualizar a DPP da família,
 * com a atual e a nova à vista; o resto fica confirmado e preenche a
 * entrevista quando ela for aberta. Endereço e origem não gravam na família.
 * Com a extração desligada (parametro.transcricao_extracao_ativa) ou sem a
 * chave da IA, o painel diz o que falta e a transcrição segue funcionando.
 */

const ROTULO_STATUS: Record<StatusSugestao, string> = {
  pendente: "A confirmar",
  confirmada: "Confirmada",
  corrigida: "Corrigida",
  descartada: "Descartada",
};
const VARIANTE_STATUS: Record<
  StatusSugestao,
  "destaque" | "sucesso" | "neutro"
> = {
  pendente: "destaque",
  confirmada: "sucesso",
  corrigida: "sucesso",
  descartada: "neutro",
};

export type OrigemPainel =
  { sessaoVendaId: string } | { consultaPrenatalId: string; familiaId: string };

export function PainelSugestoes({
  origem,
  quadro,
  iaConfigurada,
  temTranscricao,
  caminho,
  entrevistaHref,
  podeBuscar = true,
  dppDaFamilia = null,
}: {
  origem: OrigemPainel;
  /** null: o banco ainda não tem a extração; a tela segue sem ela. */
  quadro: QuadroExtracao | null;
  iaConfigurada: boolean;
  temTranscricao: boolean;
  /** Página a atualizar depois de descartar. */
  caminho: string;
  /** Onde a pessoa confirma (a entrevista pré-natal), quando não é esta tela. */
  entrevistaHref?: string;
  /** Falso quando a entrevista já foi concluída: nada novo para preencher. */
  podeBuscar?: boolean;
  /** A DPP que a família tem hoje, "AAAA-MM-DD", para comparar com a sugerida. */
  dppDaFamilia?: string | null;
}) {
  const roteador = useRouter();
  const [buscando, definirBuscando] = React.useState(false);
  const [decidindo, definirDecidindo] = React.useState<string | null>(null);
  const [aviso, definirAviso] = React.useState<{
    tipo: "erro" | "sucesso";
    texto: string;
  } | null>(null);

  if (!quadro) return null;
  // Entrevista concluída e nada sugerido: não há o que mostrar.
  if (quadro.ativa && !podeBuscar && quadro.sugestoes.length === 0) return null;

  if (!quadro.ativa) {
    return (
      <FaixaAlerta
        variante="info"
        titulo="A busca de dados na transcrição está desligada"
      >
        A transcrição fica guardada e você consulta quando precisar. A busca
        manda o texto a um serviço de IA de fora, por isso só liga depois da
        aprovação por escrito da diretoria, em Configurações.
      </FaixaAlerta>
    );
  }

  async function buscar() {
    definirBuscando(true);
    definirAviso(null);
    try {
      const resultado = await acaoBuscarDadosNaTranscricao(origem);
      if (!resultado.ok) {
        definirAviso({ tipo: "erro", texto: resultado.erro });
        return;
      }
      definirAviso({
        tipo: "sucesso",
        texto:
          resultado.quantidade === 0
            ? "A busca não achou nenhum dado dito com clareza. Nada foi alterado."
            : resultado.quantidade === 1
              ? "A busca achou 1 dado. Ele espera a sua confirmação."
              : `A busca achou ${resultado.quantidade} dados. Eles esperam a sua confirmação.`,
      });
      roteador.refresh();
    } finally {
      definirBuscando(false);
    }
  }

  async function confirmar(sugestaoId: string, atualizarDpp: boolean) {
    definirDecidindo(sugestaoId);
    definirAviso(null);
    try {
      const resultado = await acaoConfirmarSugestaoSessao({
        sugestaoId,
        atualizarDpp,
        caminho,
      });
      if (!resultado.ok) {
        definirAviso({ tipo: "erro", texto: resultado.erro });
        return;
      }
      definirAviso({
        tipo: "sucesso",
        texto: atualizarDpp
          ? "Confirmada. A DPP da família foi atualizada."
          : "Confirmada. O dado entra na entrevista pré-natal quando ela for aberta.",
      });
      roteador.refresh();
    } finally {
      definirDecidindo(null);
    }
  }

  async function descartar(sugestaoId: string) {
    definirDecidindo(sugestaoId);
    definirAviso(null);
    try {
      const resultado = await acaoDecidirSugestao({
        sugestaoId,
        decisao: "descartada",
        caminho,
      });
      if (!resultado.ok) definirAviso({ tipo: "erro", texto: resultado.erro });
      else roteador.refresh();
    } finally {
      definirDecidindo(null);
    }
  }

  const pendentes = quadro.sugestoes.filter((s) => s.status === "pendente");
  const daConversa = "sessaoVendaId" in origem;

  return (
    <div className="flex flex-col gap-4" data-painel-sugestoes>
      <p className="text-corpo text-texto-2 max-w-leitura">
        A busca lê a transcrição e separa o que a família disse para a
        entrevista pré-natal. Nada entra na ficha sozinho: cada dado espera a
        sua confirmação.
      </p>

      {!iaConfigurada ? (
        <FaixaAlerta
          variante="prioritario"
          titulo="Falta configurar a IA neste ambiente"
        >
          A busca precisa da chave e do modelo da IA no servidor. Avise a equipe
          técnica. Enquanto isso, a transcrição continua guardada e você
          preenche os campos à mão.
        </FaixaAlerta>
      ) : podeBuscar ? (
        <Botao
          type="button"
          variante="secundario"
          tamanho="compacto"
          className="self-start"
          carregando={buscando}
          rotuloCarregando="Buscando"
          disabled={!temTranscricao}
          onClick={() => void buscar()}
        >
          <Sparkles className="size-4" aria-hidden="true" strokeWidth={1.75} />
          {quadro.sugestoes.length > 0
            ? "Buscar de novo na transcrição"
            : "Buscar dados na transcrição"}
        </Botao>
      ) : null}
      {iaConfigurada && podeBuscar && !temTranscricao ? (
        <p className="text-apoio text-texto-2">
          Guarde a transcrição para liberar a busca.
        </p>
      ) : null}

      {aviso ? (
        <FaixaAlerta
          variante={aviso.tipo}
          titulo={aviso.texto}
          anunciar={aviso.tipo === "sucesso"}
        />
      ) : null}

      {quadro.sugestoes.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {quadro.sugestoes.map((s) => {
            const campo = quadro.campos.find((c) => c.campo === s.campo);
            const pendente = s.status === "pendente";
            return (
              <li
                key={s.id}
                data-sugestao-extracao={s.campo}
                data-status={s.status}
                className={
                  pendente
                    ? "rounded-2 bg-dourado-claro flex flex-col gap-2 px-4 py-3"
                    : "rounded-2 bg-creme-2 flex flex-col gap-2 px-4 py-3"
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-apoio text-texto-2">
                    {campo?.rotulo ?? "Campo da entrevista"}
                  </p>
                  <Selo variante={VARIANTE_STATUS[s.status]}>
                    {ROTULO_STATUS[s.status]}
                  </Selo>
                </div>
                <p className="text-corpo text-texto font-semibold break-words">
                  {exibicaoDaSugestao(s.valor, campo)}
                </p>
                {s.trecho ? (
                  <p className="text-apoio text-texto-2 break-words">
                    Na transcrição: “{s.trecho}”
                  </p>
                ) : null}
                {!pendente && s.status === "confirmada" && daConversa ? (
                  <p className="text-apoio text-texto-2 break-words">
                    {s.familiaAtualizadaEm
                      ? "A DPP da família foi atualizada com esta data."
                      : s.aplicadaEm
                        ? "Já está na entrevista pré-natal."
                        : "Entra na entrevista pré-natal quando ela for aberta."}
                  </p>
                ) : null}
                {pendente && daConversa ? (
                  <ConfirmarNaConversa
                    rotulo={campo?.rotulo ?? "campo"}
                    comDestinoNaFamilia={
                      campo?.destino === "familia_dpp" &&
                      dppDaFamilia !== s.valor
                    }
                    dppAtual={dppDaFamilia}
                    novaDpp={s.valor}
                    ocupado={decidindo === s.id}
                    aoConfirmar={(atualizar) => void confirmar(s.id, atualizar)}
                    aoDescartar={() => void descartar(s.id)}
                  />
                ) : pendente ? (
                  <Botao
                    type="button"
                    variante="secundario"
                    tamanho="compacto"
                    className="self-start"
                    carregando={decidindo === s.id}
                    rotuloCarregando="Descartando"
                    aria-label={`Descartar a sugestão de ${campo?.rotulo ?? "campo"}`}
                    onClick={() => void descartar(s.id)}
                  >
                    Descartar
                  </Botao>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {pendentes.length > 0 && daConversa ? (
        <p className="text-apoio text-texto-2 max-w-leitura">
          Endereço e origem não entram no cadastro da família: confirmados, eles
          só preenchem a entrevista pré-natal. Só a data provável do parto pode
          atualizar a DPP da família, e só se você escolher.
        </p>
      ) : pendentes.length > 0 ? (
        <p className="text-apoio text-texto-2 max-w-leitura">
          {entrevistaHref ? (
            <>
              Para confirmar, abra a{" "}
              <Link
                href={entrevistaHref}
                className="text-texto font-semibold underline underline-offset-4"
              >
                entrevista pré-natal
              </Link>
              : cada sugestão aparece em destaque ao lado do campo.
            </>
          ) : (
            "Você confirma cada sugestão na entrevista pré-natal da família: ela aparece em destaque ao lado do campo."
          )}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Os botões de uma sugestão da conversa de orientação. Para a DPP que difere
 * da DPP da família, a pessoa vê a atual e a nova e escolhe: confirmar e
 * atualizar a família, ou confirmar só para a entrevista.
 */
function ConfirmarNaConversa({
  rotulo,
  comDestinoNaFamilia,
  dppAtual,
  novaDpp,
  ocupado,
  aoConfirmar,
  aoDescartar,
}: {
  rotulo: string;
  comDestinoNaFamilia: boolean;
  dppAtual: string | null;
  novaDpp: string;
  ocupado: boolean;
  aoConfirmar: (atualizarDpp: boolean) => void;
  aoDescartar: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {comDestinoNaFamilia ? (
        <p className="text-apoio text-texto break-words">
          {dppAtual
            ? `A DPP da família hoje é ${formatarData(dppAtual) ?? dppAtual}.`
            : "A família ainda não tem DPP no cadastro."}{" "}
          A sugerida é {formatarData(novaDpp) ?? novaDpp}. Atualizar muda a
          idade gestacional, o alerta das 34 semanas e o radar de nascimentos.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {comDestinoNaFamilia ? (
          <Botao
            type="button"
            variante="secundario"
            tamanho="compacto"
            largaTotal
            disabled={ocupado}
            aria-label={`Confirmar ${rotulo} e atualizar a DPP da família`}
            onClick={() => aoConfirmar(true)}
          >
            Confirmar e atualizar a DPP da família
          </Botao>
        ) : null}
        <Botao
          type="button"
          variante={comDestinoNaFamilia ? "fantasma" : "secundario"}
          tamanho="compacto"
          disabled={ocupado}
          aria-label={`Confirmar ${rotulo} só para a entrevista`}
          onClick={() => aoConfirmar(false)}
        >
          {comDestinoNaFamilia
            ? "Confirmar só para a entrevista"
            : "Confirmar para a entrevista"}
        </Botao>
        <Botao
          type="button"
          variante="fantasma"
          tamanho="compacto"
          disabled={ocupado}
          aria-label={`Descartar a sugestão de ${rotulo}`}
          onClick={aoDescartar}
        >
          Descartar
        </Botao>
      </div>
    </div>
  );
}
