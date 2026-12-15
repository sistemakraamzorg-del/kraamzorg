"use client";

import * as React from "react";

/**
 * [R11, D-41] Nota de voz do chat da equipe: tocar para começar, tocar para
 * parar, com tempo e cancelar. O Chrome grava `audio/webm` (Opus) e o Safari
 * do iPhone `audio/mp4`; a UAZAPI converte os dois para nota de voz. Para
 * sozinho antes de passar do limite de tamanho. O áudio fica só na memória da
 * aba até ser enviado ou descartado.
 */
export function useGravadorVoz({
  maxBytes,
  aoTerminar,
  aoErro,
}: {
  maxBytes: number;
  aoTerminar: (audio: Blob) => void;
  aoErro: (texto: string) => void;
}) {
  const [gravando, definirGravando] = React.useState(false);
  const [segundos, definirSegundos] = React.useState(0);
  const gravador = React.useRef<MediaRecorder | null>(null);
  const descartar = React.useRef(false);
  const cronometro = React.useRef<number | null>(null);

  const encerrar = React.useCallback((descarta: boolean) => {
    descartar.current = descarta;
    if (gravador.current?.state === "recording") gravador.current.stop();
  }, []);

  // Sair da tela no meio da gravação solta o microfone.
  React.useEffect(() => () => encerrar(true), [encerrar]);

  async function comecar() {
    if (
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      aoErro(
        "Este navegador não grava áudio. Grave pelo WhatsApp do aparelho.",
      );
      return;
    }
    let fluxo: MediaStream;
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      aoErro(
        "O microfone está bloqueado. Libere o microfone para este site no navegador e tente de novo.",
      );
      return;
    }
    const pedacos: Blob[] = [];
    let tamanho = 0;
    // Voz a 32 kbps: uns 4 KB por segundo, bem abaixo do limite de tamanho.
    const g = new MediaRecorder(fluxo, { audioBitsPerSecond: 32_000 });
    g.ondataavailable = (evento) => {
      if (evento.data.size === 0) return;
      pedacos.push(evento.data);
      tamanho += evento.data.size;
      if (tamanho > maxBytes * 0.9) encerrar(false);
    };
    g.onstop = () => {
      fluxo.getTracks().forEach((faixa) => faixa.stop());
      if (cronometro.current) window.clearInterval(cronometro.current);
      definirGravando(false);
      if (!descartar.current && pedacos.length > 0) {
        aoTerminar(new Blob(pedacos, { type: g.mimeType || "audio/webm" }));
      }
    };
    gravador.current = g;
    descartar.current = false;
    definirSegundos(0);
    definirGravando(true);
    const inicio = Date.now();
    cronometro.current = window.setInterval(
      () => definirSegundos(Math.round((Date.now() - inicio) / 1000)),
      500,
    );
    g.start(1000);
  }

  return {
    gravando,
    segundos,
    comecar,
    parar: () => encerrar(false),
    cancelar: () => encerrar(true),
  };
}

/** 75 vira "1:15". */
export function tempoDeGravacao(segundos: number): string {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}
