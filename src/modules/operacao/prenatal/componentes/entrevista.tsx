"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  FormularioInstrumento,
  type SugestaoCampo,
} from "@/components/instrumentos";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { ProgressoEntrevista } from "@/lib/dados/tipos-operacao";
import type { SugestaoConfirmada } from "@/lib/dados/tipos-transcricao";
import { formatarData, formatarTelefone } from "@/lib/formatacao";
import type { DefinicaoInstrumento } from "@/lib/instrumentos/schema";
import type { RespostasFormulario } from "@/lib/instrumentos/respostas";
import { bancoOffline } from "@/lib/sync/db";
import { enviarLoteDoApp } from "@/lib/sync/enviar-app";
import { iniciarMotorSincronizacao } from "@/lib/sync/motor";
import {
  aguardarFilaVazia,
  criarPersistenciaPrenatal,
  lerRascunhosPrenatal,
  sobreporRascunhos,
  type PersistenciaPrenatal,
} from "@/lib/sync/persistencia-prenatal";
import { EscolherMedicoDaBase } from "@/modules/medicos/componentes/escolher-medico";
import { acaoMarcarSugestoesAplicadas } from "@/modules/crm/sessao-venda/acoes-extracao";
import { acaoConcluirEntrevista } from "../acoes";
import { camposDeMedico } from "../campos-medico";
import { PLANO_ENTREVISTA_PRENATAL, pontoDeRetomada } from "../plano-etapas";
import { preencherConfirmadas } from "../preencher-confirmadas";
import {
  SugestaoTranscricao,
  type SugestaoDoCampo,
} from "./sugestao-transcricao";

/**
 * Entrevista pré-natal (DOC 1) na tela (P35 itens 2 e 3, fluxo B). Cada
 * resposta grava no aparelho e sobe pelo motor offline (P12); sair no meio e
 * voltar reabre na etapa e no campo onde a pessoa parou, mesmo em outro
 * aparelho (o servidor guarda a marca) e mesmo sem sinal (o aparelho
 * guarda o que ainda não subiu). Toda entrevista começa em branco: não
 * existe duplicar de outra família.
 */
export interface EntrevistaProps {
  usuarioId: string;
  familiaId: string;
  consultaId: string;
  /** Versão de conflito que o servidor devolveu ao abrir. */
  versao: number;
  definicao: DefinicaoInstrumento;
  respostasServidor: RespostasFormulario;
  progresso: ProgressoEntrevista | null;
  /** "bloco.campo" para o valor do cadastro da mesma família. */
  sugestoes: Record<string, string>;
  /**
   * [v4.8] O que a IA achou na transcrição das reuniões, ainda a confirmar
   * (PRD 6.3). Aparece em destaque acima do campo; nada entra sem o toque.
   */
  sugestoesTranscricao?: SugestaoDoCampo[];
  /**
   * [R6c] O que a pessoa já confirmou na conversa de orientação: ao abrir, os
   * campos ainda vazios são preenchidos pelo caminho de quem digita, sem
   * perguntar de novo. Campo que já tem resposta não é sobrescrito.
   */
  sugestoesConfirmadas?: SugestaoConfirmada[];
  /** familia.dpp, "AAAA-MM-DD": o que a família tem hoje (pergunta da R6c). */
  dppDaFamilia?: string | null;
  coletador: string | null;
  /** Idade gestacional calculada da DPP, "34s2d". */
  idadeGestacional: string | null;
  lateral: React.ReactNode;
}

interface Pronto {
  respostas: RespostasFormulario;
  etapaInicial: number;
  campoInicial: { bloco: string; campo: string } | undefined;
  persistencia: PersistenciaPrenatal;
}

function comoSugestao(
  chave: string,
  valor: string,
): SugestaoCampo & { exibicao: string } {
  if (chave.endsWith("data_provavel_do_parto")) {
    return { valor, exibicao: formatarData(valor) ?? valor };
  }
  if (chave.endsWith("telefone_da_gestante")) {
    return { valor, exibicao: formatarTelefone(valor) };
  }
  return { valor, exibicao: valor };
}

export function Entrevista({
  usuarioId,
  familiaId,
  consultaId,
  versao,
  definicao,
  respostasServidor,
  progresso,
  sugestoes,
  sugestoesTranscricao = [],
  sugestoesConfirmadas = [],
  dppDaFamilia = null,
  coletador,
  idadeGestacional,
  lateral,
}: EntrevistaProps) {
  const roteador = useRouter();
  const etapaRef = React.useRef(1);
  const [pronto, definirPronto] = React.useState<Pronto | null>(null);
  const [aviso, definirAviso] = React.useState<string | null>(null);
  const [concluindo, definirConcluindo] = React.useState(false);
  // decididas somem da tela na hora, sem esperar o servidor
  const [decididas, definirDecididas] = React.useState<string[]>([]);
  const daTranscricao = sugestoesTranscricao.filter(
    (s) => !decididas.includes(s.id),
  );

  React.useEffect(() => {
    const db = bancoOffline();
    let cancelado = false;
    const persistencia = criarPersistenciaPrenatal({
      db,
      usuarioId,
      consultaId,
      versaoInicial: versao,
      enviar: enviarLoteDoApp,
      etapaAtual: () => etapaRef.current,
    });

    void (async () => {
      let locais: Awaited<ReturnType<typeof lerRascunhosPrenatal>> | null =
        null;
      try {
        locais = await lerRascunhosPrenatal(db, consultaId);
      } catch {
        locais = null; // sem IndexedDB (navegação privativa): vale o do servidor
      }
      if (cancelado) return;
      // a marca do aparelho, se ainda não subiu, é mais nova que a do servidor
      const marca = locais?.progresso ?? progresso;
      const ponto = pontoDeRetomada(marca);
      etapaRef.current = ponto.etapaInicial + 1;
      let respostas = locais
        ? sobreporRascunhos(respostasServidor, locais.respostas)
        : respostasServidor;
      // R6c: o que foi confirmado na conversa preenche só campo ainda vazio,
      // pela fila do aparelho e sem mexer na marca de onde a pessoa parou.
      // Só o que foi gravado aparece na tela e só isso sai da lista: se o
      // aparelho não conseguiu gravar, a sugestão volta na próxima abertura.
      if (sugestoesConfirmadas.length > 0) {
        const plano = preencherConfirmadas(
          definicao,
          respostas,
          sugestoesConfirmadas,
        );
        const resultados = await Promise.allSettled(
          plano.gravar.map((g) =>
            persistencia.salvarSemMarca(g.endereco, g.valor),
          ),
        );
        if (cancelado) return;
        const falhas = new Set(
          plano.gravar
            .filter((_, i) => resultados[i]?.status === "rejected")
            .map((g) => g.id),
        );
        const gravadas = sugestoesConfirmadas.filter((c) => !falhas.has(c.id));
        respostas = preencherConfirmadas(
          definicao,
          respostas,
          gravadas,
        ).respostas;
        // entrou no campo ou o campo já tinha resposta: não volta a aparecer
        if (gravadas.length > 0) {
          void acaoMarcarSugestoesAplicadas({
            familiaId,
            sugestaoIds: gravadas.map((c) => c.id),
          }).catch(() => undefined);
        }
      }
      definirPronto({
        respostas,
        etapaInicial: ponto.etapaInicial,
        campoInicial: ponto.campoInicial,
        persistencia,
      });
    })();

    const parar = iniciarMotorSincronizacao(db, { enviar: enviarLoteDoApp });
    return () => {
      cancelado = true;
      parar();
    };
    // props de leitura: a entrevista monta uma vez por consulta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultaId, usuarioId]);

  const sugestoesDoFormulario = React.useMemo(() => {
    const mapa: Record<string, SugestaoCampo> = {};
    for (const [chave, valor] of Object.entries(sugestoes)) {
      mapa[chave] = comoSugestao(chave, valor);
    }
    return mapa;
  }, [sugestoes]);

  const medicos = React.useMemo(() => camposDeMedico(definicao), [definicao]);

  const automaticos = React.useMemo(() => {
    const mapa: Record<string, string> = {};
    if (idadeGestacional) mapa["B.idade_gestacional_atual"] = idadeGestacional;
    if (coletador) mapa["B.coletador"] = coletador;
    return mapa;
  }, [idadeGestacional, coletador]);

  async function concluir() {
    if (!pronto || concluindo) return;
    definirConcluindo(true);
    definirAviso(null);
    try {
      // tudo no servidor antes de concluir: depois, resposta nova exige motivo
      const subiu = await aguardarFilaVazia(
        bancoOffline(),
        consultaId,
        enviarLoteDoApp,
      );
      if (!subiu) {
        definirAviso(
          "Sem sinal agora. As respostas estão salvas no aparelho e sobem sozinhas quando a conexão voltar. Conclua a entrevista depois disso.",
        );
        return;
      }
      const resultado = await acaoConcluirEntrevista(consultaId, familiaId);
      if (resultado.erro) {
        definirAviso(resultado.erro);
        return;
      }
      roteador.refresh();
    } finally {
      definirConcluindo(false);
    }
  }

  if (!pronto) {
    return (
      <p className="text-corpo text-texto-2 py-6" role="status">
        Abrindo a entrevista.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {aviso ? <FaixaAlerta variante="erro" titulo={aviso} /> : null}
      <FormularioInstrumento
        definicao={definicao}
        persistencia={pronto.persistencia}
        respostasIniciais={pronto.respostas}
        etapaInicial={pronto.etapaInicial}
        campoInicial={pronto.campoInicial}
        plano={PLANO_ENTREVISTA_PRENATAL}
        sugestoes={sugestoesDoFormulario}
        extraDoCampo={(endereco, preencher) => {
          const chave = `${endereco.bloco}.${endereco.campo}`;
          const medico = medicos[chave];
          const sugestao = endereco.bebe
            ? undefined
            : daTranscricao.find((s) => s.campo === chave);
          if (sugestao) {
            return (
              <SugestaoTranscricao
                sugestao={sugestao}
                familiaId={familiaId}
                dppAtual={dppDaFamilia}
                aoConfirmar={() =>
                  preencher({ [endereco.campo]: sugestao.valor })
                }
                aoSair={() =>
                  definirDecididas((lista) => [...lista, sugestao.id])
                }
              />
            );
          }
          if (!medico) return null;
          return (
            <EscolherMedicoDaBase
              familiaId={familiaId}
              especialidade={medico.especialidade}
              origem="prenatal"
              idCampo={`busca-medico-${endereco.campo}`}
              aoLigar={(m) =>
                // o nome vem da base; o telefone que a família deu fica
                preencher(
                  {
                    [endereco.campo]: m.nome,
                    ...(medico.campoTelefone && m.telefoneE164
                      ? { [medico.campoTelefone]: m.telefoneE164 }
                      : {}),
                  },
                  medico.campoTelefone ? [medico.campoTelefone] : [],
                )
              }
            />
          );
        }}
        valoresAutomaticos={automaticos}
        listaDeEtapas
        lateral={lateral}
        rotuloConcluir={concluindo ? "Concluindo" : "Concluir entrevista"}
        aoMudarEtapa={(indice) => {
          etapaRef.current = indice + 1;
          pronto.persistencia.registrarEtapa(indice + 1);
        }}
        aoConcluir={() => {
          void concluir();
        }}
      />
    </div>
  );
}
