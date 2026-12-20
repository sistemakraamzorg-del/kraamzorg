"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Botao } from "@/components/ui/botao";
import { CampoArquivo } from "@/components/ui/campo-arquivo";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { LIMITE_PDF_BYTES } from "@/lib/armazenamento/caminhos";

/**
 * Envio de um PDF para uma rota do app (anexo da família, 0171; contrato
 * assinado da venda legada, 0172). Mesmo formulário do anexo da candidata
 * (0063), mas por fetch: a rota aceita até 4 MB, a Server Action não.
 */
export function EnvioPdf({
  url,
  rotuloBotao,
  campos = {},
  confirmacao,
}: {
  url: string;
  rotuloBotao: string;
  /** Campos escondidos que vão junto (ex.: familiaId). */
  campos?: Record<string, string>;
  /** Caixa obrigatória antes de enviar (ex.: conferi as assinaturas). */
  confirmacao?: string;
}) {
  const router = useRouter();
  const [estado, definirEstado] = useState<{ erro?: string; sucesso?: string }>(
    {},
  );
  const [enviando, definirEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    definirEstado({});
    definirEnviando(true);
    try {
      const resposta = await fetch(url, {
        method: "POST",
        body: new FormData(formulario),
      });
      const corpo = (await resposta.json().catch(() => ({}))) as {
        erro?: string;
        sucesso?: string;
      };
      if (!resposta.ok) {
        definirEstado({
          erro:
            corpo.erro ??
            "O arquivo não foi guardado. Tente de novo em instantes.",
        });
      } else {
        definirEstado({ sucesso: corpo.sucesso ?? "Arquivo guardado." });
        formulario.reset();
        router.refresh();
      }
    } catch {
      definirEstado({
        erro: "Sem conexão agora. Nada foi guardado; tente de novo.",
      });
    } finally {
      definirEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3">
      {Object.entries(campos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      <CampoArquivo
        rotulo="Arquivo"
        name="arquivo"
        maxBytes={LIMITE_PDF_BYTES}
        formatos="PDF"
        accept="application/pdf"
      />
      {confirmacao ? (
        <label className="text-corpo text-texto min-h-toque flex items-center gap-2">
          <input
            type="checkbox"
            name="conferido"
            value="sim"
            required
            className="size-5"
          />
          {confirmacao}
        </label>
      ) : null}
      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo={estado.erro} />
      ) : null}
      {estado.sucesso ? (
        <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />
      ) : null}
      <Botao
        type="submit"
        variante="secundario"
        tamanho="compacto"
        carregando={enviando}
        rotuloCarregando="Enviando"
        className="self-start"
      >
        {rotuloBotao}
      </Botao>
    </form>
  );
}
