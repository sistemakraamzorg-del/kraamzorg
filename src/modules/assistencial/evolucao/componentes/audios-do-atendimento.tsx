"use client";

import * as React from "react";
import { Mic } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { TileIcone } from "@/components/ui/tile-icone";
import { formatarData } from "@/lib/formatacao";
import type {
  AudioDoAtendimento,
  AudiosDoAtendimento as Dados,
} from "@/lib/dados/tipos-evolucao";
import { textos } from "../../checklist/textos";
import type { EstadoAcaoEvolucao } from "../estado-acoes";
import { acaoTranscreverAudio } from "../final-acoes";

/**
 * Áudios do atendimento, na tela da evolução (PRD 6.5 e 9.5, reunião de
 * 10/11): a enfermeira grava dentro do sistema, na ficha da visita, e o
 * áudio fica no prontuário. Aqui a coordenação e a diretoria ouvem, dia a
 * dia, por URL assinada de poucos segundos (`/api/visitas/.../audio/...`,
 * que grava a leitura). A transcrição só aparece com
 * `parametro.transcricao_audio_ativa` ligado (L-04).
 */
const SITUACAO_TRANSCRICAO: Record<AudioDoAtendimento["status"], string> = {
  pendente: "Ainda sem transcrição.",
  transcrevendo: "Transcrição em andamento. Se demorar, peça de novo.",
  transcrito: "Transcrição vazia.",
  erro: "A transcrição não saiu. Você pode tentar de novo.",
};

export function AudiosDoAtendimento({
  dados,
  podeTranscrever,
  embutido = false,
}: {
  dados: Dados;
  /** Coordenação, e só com a transcrição ligada no parâmetro. */
  podeTranscrever: boolean;
  /**
   * Dentro de um cartão que já tem título (a aba da ficha do cliente, 0080):
   * sem moldura nem título próprios, e com a data de cada áudio em destaque.
   */
  embutido?: boolean;
}) {
  const [ouvindo, definirOuvindo] = React.useState<{
    id: string;
    url: string;
  } | null>(null);
  const [aviso, definirAviso] = React.useState<EstadoAcaoEvolucao>({});
  const [transcrevendo, iniciar] = React.useTransition();

  async function ouvir(audio: AudioDoAtendimento) {
    definirAviso({});
    try {
      const resposta = await fetch(
        `/api/visitas/${audio.visitaId}/audio/${audio.id}`,
        { cache: "no-store" },
      );
      if (!resposta.ok) throw new Error(String(resposta.status));
      const corpo = (await resposta.json()) as { url: string };
      definirOuvindo({ id: audio.id, url: corpo.url });
    } catch {
      definirAviso({
        erro: "Não foi possível abrir o áudio agora. Tente de novo em instantes.",
      });
    }
  }

  return (
    <section
      aria-labelledby={embutido ? undefined : "audios-atendimento-titulo"}
      aria-label={embutido ? "Áudios do atendimento" : undefined}
      className={
        embutido
          ? "flex min-w-0 flex-col gap-4"
          : "rounded-3 bg-superficie shadow-1 flex min-w-0 flex-col gap-4 p-5 lg:p-6"
      }
    >
      <div className="flex items-start gap-3">
        {embutido ? null : (
          <TileIcone tom="argila" forma="quadrado">
            <Mic />
          </TileIcone>
        )}
        <div className="flex min-w-0 flex-col gap-1 pt-1">
          {embutido ? null : (
            <h2
              id="audios-atendimento-titulo"
              className="font-titulo text-2 text-texto font-medium"
            >
              Áudios do atendimento
            </h2>
          )}
          <p className="text-apoio text-texto-2 max-w-[64ch]">
            A enfermeira grava o resumo do dia dentro do sistema, na ficha da
            visita. O áudio fica guardado no prontuário e só quem tem acesso à
            família ouve.
          </p>
        </div>
      </div>

      {aviso.erro ? (
        <p role="alert" className="text-apoio text-alerta font-medium">
          {aviso.erro}
        </p>
      ) : null}
      {aviso.sucesso ? (
        <p role="status" className="text-apoio text-texto-2">
          {aviso.sucesso}
        </p>
      ) : null}

      {dados.audios.length === 0 ? (
        <p className="text-corpo text-texto-2">
          {embutido
            ? "Nenhum áudio foi gravado nos atendimentos desta família."
            : "Nenhum áudio foi gravado neste atendimento."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {dados.audios.map((audio) => (
            <li
              key={audio.id}
              className="rounded-2 border-linha flex flex-col gap-2 border p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-corpo text-texto">
                  Dia {audio.diaNumero}
                  <span className="text-texto-2 font-mono">
                    {" · "}
                    {formatarData(audio.data)}
                    {audio.duracaoSeg
                      ? ` · ${textos.audio.duracao(audio.duracaoSeg)}`
                      : ""}
                  </span>
                  {audio.emCurso ? (
                    <span className="text-apoio text-texto-2">
                      {" · "}atendimento em curso
                    </span>
                  ) : null}
                </span>
                <Botao
                  variante="secundario"
                  tamanho="compacto"
                  onClick={() => void ouvir(audio)}
                >
                  {textos.audio.ouvir}
                </Botao>
              </div>
              {ouvindo?.id === audio.id ? (
                <>
                  <audio controls src={ouvindo.url} className="w-full" />
                  <p className="text-apoio text-texto-2">
                    {textos.audio.urlExpira(dados.urlAssinadaSegundos)}
                  </p>
                </>
              ) : null}
              {dados.transcricaoAtiva ? (
                audio.transcricao ? (
                  <div className="flex flex-col gap-1">
                    <p className="text-apoio text-texto font-semibold">
                      Transcrição
                    </p>
                    <p className="text-corpo text-texto whitespace-pre-line">
                      {audio.transcricao}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-apoio text-texto-2">
                      {SITUACAO_TRANSCRICAO[audio.status]}
                    </p>
                    {podeTranscrever ? (
                      <Botao
                        variante="secundario"
                        tamanho="compacto"
                        disabled={transcrevendo}
                        onClick={() =>
                          iniciar(async () =>
                            definirAviso(await acaoTranscreverAudio(audio.id)),
                          )
                        }
                      >
                        Transcrever
                      </Botao>
                    ) : null}
                  </div>
                )
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {!dados.transcricaoAtiva ? (
        <p className="text-apoio text-texto-2 max-w-[64ch]">
          A transcrição em texto está desligada por enquanto. Ela depende de
          enviar o áudio a um serviço externo, e isso só é ligado depois da
          aprovação formal da Kraamzorg.
        </p>
      ) : null}
    </section>
  );
}
