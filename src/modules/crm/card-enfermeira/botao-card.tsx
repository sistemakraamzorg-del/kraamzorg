"use client";

import * as React from "react";
import { IdCard, ImageDown, Share2 } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import {
  Dialogo,
  DialogoConteudo,
  DialogoGatilho,
} from "@/components/ui/dialogo";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { gerarCardPng, type ImagensCard } from "./gerar";
import type { CardEnfermeira } from "./regras";

// Nome genérico de propósito: nem a enfermeira nem a família vão no nome do arquivo.
const NOME_ARQUIVO = "enfermeira-kraamzorg.png";

/**
 * Botão "Gerar card da enfermeira" (reunião de 10/11, R6d): o card de
 * apresentação da titular, para mandar à família no WhatsApp. Mesmo fluxo da
 * arte de boas-vindas: montado aqui no navegador, sai por compartilhar
 * (WhatsApp no celular) ou baixar. Nada vai para o servidor nem para o storage.
 */
export function BotaoCardEnfermeira({ card }: { card: CardEnfermeira }) {
  const [aberto, definirAberto] = React.useState(false);
  const [arquivoGerado, definirArquivo] = React.useState<File | null>(null);
  const [erro, definirErro] = React.useState<string | null>(null);
  const [semFoto, definirSemFoto] = React.useState(!card.fotoUrl);
  const imagens = React.useRef<ImagensCard>({});

  React.useEffect(() => {
    if (!aberto) return;
    let cancelado = false;
    (async () => {
      try {
        const blob = await gerarCardPng(card, imagens.current);
        if (cancelado) return;
        definirSemFoto(!imagens.current.foto);
        definirArquivo(new File([blob], NOME_ARQUIVO, { type: "image/png" }));
        definirErro(null);
      } catch {
        if (!cancelado)
          definirErro(
            "Não deu para montar o card neste aparelho. Atualize a página e tente de novo.",
          );
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [aberto, card]);

  const arquivo = aberto ? arquivoGerado : null;
  const previa = React.useMemo(
    () => (arquivo ? URL.createObjectURL(arquivo) : null),
    [arquivo],
  );
  React.useEffect(
    () => () => {
      if (previa) URL.revokeObjectURL(previa);
    },
    [previa],
  );

  function baixar() {
    if (!previa) return;
    const a = document.createElement("a");
    a.href = previa;
    a.download = NOME_ARQUIVO;
    a.click();
  }

  async function compartilhar() {
    if (!arquivo) return;
    if (navigator.canShare?.({ files: [arquivo] })) {
      try {
        await navigator.share({ files: [arquivo] });
      } catch (e) {
        // Cancelar o compartilhamento não é erro.
        if ((e as Error).name !== "AbortError") baixar();
      }
      return;
    }
    baixar();
  }

  return (
    <Dialogo open={aberto} onOpenChange={definirAberto}>
      <DialogoGatilho asChild>
        <Botao variante="secundario" tamanho="compacto" className="self-start">
          <IdCard aria-hidden className="size-4" />
          Gerar card da enfermeira
        </Botao>
      </DialogoGatilho>
      <DialogoConteudo
        titulo="Card da enfermeira"
        descricao="A apresentação da enfermeira designada, para mandar à família. O card é montado neste aparelho e não fica guardado no sistema."
        rotuloFechar="Fechar o card da enfermeira"
      >
        <div className="mt-4 flex flex-col gap-4">
          {card.textos.rascunho ? (
            <FaixaAlerta
              variante="info"
              titulo="O texto do card ainda está em revisão"
            >
              Confira o título e a apresentação antes de enviar à família.
            </FaixaAlerta>
          ) : null}
          {semFoto ? (
            <p className="text-apoio text-texto-2">
              Sem foto autorizada da enfermeira, o card leva o logo da
              Kraamzorg.
            </p>
          ) : null}
          {erro ? <FaixaAlerta variante="erro" titulo={erro} /> : null}
          {previa ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:), sem otimização
            <img
              src={previa}
              alt="Prévia do card da enfermeira"
              className="rounded-2 border-linha aspect-square w-full border"
            />
          ) : (
            <div className="rounded-2 bg-areia-clara aspect-square w-full" />
          )}
          <p className="text-apoio text-texto-2">
            O texto e a foto vêm do cadastro da equipe; sem texto, vale o texto
            padrão.
          </p>
          <div className="flex flex-wrap gap-2">
            <Botao onClick={compartilhar} disabled={!arquivo}>
              <Share2 aria-hidden className="size-4" />
              Compartilhar
            </Botao>
            <Botao variante="secundario" onClick={baixar} disabled={!arquivo}>
              <ImageDown aria-hidden className="size-4" />
              Baixar
            </Botao>
          </div>
        </div>
      </DialogoConteudo>
    </Dialogo>
  );
}
