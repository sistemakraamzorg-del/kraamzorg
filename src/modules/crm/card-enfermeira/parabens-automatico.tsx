"use client";

import * as React from "react";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { acaoEnviarParabensNascimento } from "./acoes";
import { gerarCardPng } from "./gerar";
import type { CardEnfermeira } from "./regras";
import { consumirParabens } from "./sinal-parabens";

/**
 * [v5 6.3, D-38] Parabéns pelo nascimento com o card da enfermeira, sem toque
 * de envio. Quem dispara é o ato da coordenação nesta tela: registrar a
 * designação (ou o nascimento, com a titular já designada). O formulário
 * "arma" o envio ao ser enviado; quando a tela volta com o card da titular,
 * este componente monta o PNG e chama a ação. Abrir a tela não envia nada.
 *
 * O banco decide se sai (0107: nascimento, titular, tarefa aberta, uma
 * tentativa, textos aprovados, freio e porta de saída). Se não sair, a tarefa
 * da coordenação continua aberta e o card segue logo abaixo.
 */

async function paraBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binario = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binario);
}

export function ParabensAutomatico({
  familiaId,
  card,
}: {
  familiaId: string;
  /** O card da titular; a cada resposta do servidor chega um objeto novo. */
  card: CardEnfermeira;
}) {
  const [estado, definirEstado] = React.useState<
    { tipo: "enviado" } | { tipo: "aviso"; texto: string } | null
  >(null);

  React.useEffect(() => {
    // Texto do card em revisão não sai sozinho (o banco confere de novo).
    if (card.textos.rascunho || !consumirParabens(familiaId)) return;
    // Sem cancelar na limpeza do efeito: o sinal já foi consumido e o envio
    // é um só (o banco reserva a tentativa); o aviso aparece quando voltar.
    void (async () => {
      try {
        const imagem = await paraBase64(await gerarCardPng(card));
        const r = await acaoEnviarParabensNascimento(familiaId, imagem);
        if (r.enviado) definirEstado({ tipo: "enviado" });
        else if (r.aviso) definirEstado({ tipo: "aviso", texto: r.aviso });
      } catch {
        // Sem card ou sem rede: a tarefa da coordenação continua aberta.
      }
    })();
  }, [familiaId, card]);

  if (!estado) return null;
  return estado.tipo === "enviado" ? (
    <FaixaAlerta
      variante="sucesso"
      titulo="Parabéns enviados à família pelo WhatsApp"
    >
      A mensagem saiu com o card da enfermeira. Ela aparece na conversa e na
      linha do tempo da família.
    </FaixaAlerta>
  ) : (
    <FaixaAlerta variante="info" titulo="Os parabéns ficaram com a equipe">
      {estado.texto}
    </FaixaAlerta>
  );
}
