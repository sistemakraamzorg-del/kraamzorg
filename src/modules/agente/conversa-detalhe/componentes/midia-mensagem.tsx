"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const ROTULO_ABRIR: Record<string, string> = {
  imagem: "Ver foto",
  audio: "Ouvir áudio",
  documento: "Abrir documento",
  video: "Ver vídeo",
  figurinha: "Ver figurinha",
};

type Estado =
  | { fase: "fechada" | "abrindo" }
  | { fase: "aberta"; url: string; tipo: string }
  | { fase: "erro"; texto: string; ativarMfa?: boolean };

/**
 * [R11, D-41] Mídia de uma mensagem, aberta por toque. Nunca há prévia
 * automática (pode ser informação de saúde). O arquivo vem de
 * `/api/conversas/mensagens/[id]/midia`, que baixa da UAZAPI na hora e não
 * guarda nada; aqui ele vive só na memória da aba, até fechar ou sair.
 */
export function MidiaMensagem({
  mensagemId,
  tipo,
  sobreMarinho = false,
}: {
  mensagemId: string;
  tipo: string;
  /** Bolha da equipe (fundo marinho): o texto do botão fica claro. */
  sobreMarinho?: boolean;
}) {
  const [estado, definirEstado] = React.useState<Estado>({ fase: "fechada" });
  const url = estado.fase === "aberta" ? estado.url : null;
  React.useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  async function abrir() {
    definirEstado({ fase: "abrindo" });
    try {
      const resposta = await fetch(
        `/api/conversas/mensagens/${mensagemId}/midia`,
        { cache: "no-store" },
      );
      if (!resposta.ok) {
        const corpo = (await resposta.json().catch(() => ({}))) as {
          erro?: string;
          mfa?: string;
        };
        definirEstado({
          fase: "erro",
          texto:
            corpo.erro ?? "Não deu para abrir o arquivo agora. Tente de novo.",
          // [R13] O link é fixo daqui; o que a resposta traz só liga ou desliga.
          ativarMfa: corpo.mfa === "/mfa/cadastro",
        });
        return;
      }
      const arquivo = await resposta.blob();
      definirEstado({
        fase: "aberta",
        url: URL.createObjectURL(arquivo),
        tipo: arquivo.type,
      });
    } catch {
      definirEstado({
        fase: "erro",
        texto:
          "Sem sinal agora. Tente abrir o arquivo de novo quando a conexão voltar.",
      });
    }
  }

  const classeBotao = cn(
    "min-h-toque text-apoio self-start font-semibold underline underline-offset-4",
    sobreMarinho ? "text-texto-inverso" : "text-texto",
  );

  if (estado.fase === "aberta") {
    return (
      <span className="flex flex-col gap-1">
        {estado.tipo.startsWith("image/") ? (
          // Blob da memória da aba: não passa pelo otimizador de imagem.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={estado.url}
            alt="Foto da mensagem"
            className="rounded-2 max-h-80 max-w-full object-contain"
          />
        ) : estado.tipo.startsWith("audio/") ? (
          <audio
            controls
            src={estado.url}
            aria-label="Áudio da mensagem"
            className="w-full max-w-72"
          />
        ) : estado.tipo.startsWith("video/") ? (
          <video
            controls
            src={estado.url}
            aria-label="Vídeo da mensagem"
            className="rounded-2 max-h-80 max-w-full"
          />
        ) : (
          <a
            href={estado.url}
            download={
              estado.tipo === "application/pdf"
                ? "kraamzorg-arquivo.pdf"
                : "kraamzorg-arquivo"
            }
            className={cn(classeBotao, "inline-flex items-center")}
          >
            Salvar o documento neste aparelho
          </a>
        )}
        <button
          type="button"
          onClick={() => definirEstado({ fase: "fechada" })}
          className={classeBotao}
        >
          Fechar
        </button>
      </span>
    );
  }

  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        onClick={abrir}
        disabled={estado.fase === "abrindo"}
        aria-busy={estado.fase === "abrindo"}
        className={classeBotao}
      >
        {estado.fase === "abrindo"
          ? "Abrindo"
          : (ROTULO_ABRIR[tipo] ?? "Abrir arquivo")}
      </button>
      {estado.fase === "erro" ? (
        <span role="alert" className="text-apoio">
          {estado.texto}
        </span>
      ) : null}
      {estado.fase === "erro" && estado.ativarMfa ? (
        <a
          href={`/mfa/cadastro?proximo=${encodeURIComponent(window.location.pathname)}`}
          // Em outra aba: o rascunho do compositor vive só nesta e não se perde.
          target="_blank"
          rel="noopener"
          className={cn(classeBotao, "inline-flex items-center")}
        >
          Ativar a verificação em duas etapas (abre em outra aba)
        </a>
      ) : null}
    </span>
  );
}
