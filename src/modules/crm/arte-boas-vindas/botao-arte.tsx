"use client";

import * as React from "react";
import localFont from "next/font/local";
import {
  ImageDown,
  ImagePlus,
  MessageCircle,
  Share2,
  Sparkles,
} from "lucide-react";
import { inter, jost } from "@/app/fonts";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import {
  Dialogo,
  DialogoConteudo,
  DialogoGatilho,
} from "@/components/ui/dialogo";
import { EscolhaUnica } from "@/components/ui/escolha-unica";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import {
  desenharArte,
  LADO,
  type ModeloArte,
  type TextosArte,
} from "./desenho";
import { acaoEnviarArte } from "./acoes";

// Cursiva livre (SIL OFL 1.1) no lugar da letra de assinatura do Canva. Só
// esta tela (e o card da enfermeira) carrega o arquivo.
export const cursiva = localFont({
  src: "../../../app/fonts/allison-latin-400-normal.woff2",
  weight: "400",
  display: "block",
  preload: false,
});

// Nome genérico de propósito: nome de paciente nunca vai para nome de arquivo.
const NOME_ARQUIVO = "boas-vindas-kraamzorg.png";

type Imagem = HTMLImageElement;

export function carregarImagem(src: string): Promise<Imagem> {
  return new Promise((resolver, rejeitar) => {
    const img = new Image();
    img.onload = () => resolver(img);
    img.onerror = rejeitar;
    img.src = src;
  });
}

export async function carregarFontes() {
  await Promise.all([
    document.fonts.load(`300 60px ${jost.style.fontFamily}`),
    document.fonts.load(`400 28px ${inter.style.fontFamily}`),
    document.fonts.load(`600 30px ${inter.style.fontFamily}`),
    document.fonts.load(`76px ${cursiva.style.fontFamily}`),
  ]);
}

/**
 * Botão "Gerar arte de boas-vindas" (pedido do Leonardo): a equipe escolhe
 * bebê único ou gêmeos, confere o nome da mãe e, se quiser, uma foto do
 * próprio aparelho. A imagem é montada aqui no navegador e sai por
 * compartilhar (WhatsApp no celular) ou baixar. [R8, D-35] Com a família,
 * "Enviar pelo WhatsApp" manda a imagem direto pelo número oficial: ela só
 * passa pela memória do servidor e nunca vai ao storage.
 */
export function BotaoArteBoasVindas({
  familiaId,
  nomeMae,
  gemeos,
  textos,
}: {
  familiaId?: string;
  nomeMae: string;
  gemeos: boolean;
  textos: TextosArte;
}) {
  const [aberto, definirAberto] = React.useState(false);
  const [modelo, definirModelo] = React.useState<ModeloArte>(
    gemeos ? "gemeos" : "unico",
  );
  const [nome, definirNome] = React.useState(nomeMae);
  const [foto, definirFoto] = React.useState<Imagem | null>(null);
  const [arquivoGerado, definirArquivo] = React.useState<File | null>(null);
  const [erro, definirErro] = React.useState<string | null>(null);
  const [enviando, definirEnviando] = React.useState(false);
  const [enviado, definirEnviado] = React.useState(false);
  const logo = React.useRef<Imagem | null>(null);

  // Redesenha a cada mudança enquanto o diálogo está aberto.
  React.useEffect(() => {
    if (!aberto || !nome.trim()) return;
    let cancelado = false;
    (async () => {
      try {
        await carregarFontes();
        logo.current ??= await carregarImagem(
          "/brand/logo-vertical-dourado.png",
        ).catch(() => null);
        const canvas = document.createElement("canvas");
        canvas.width = LADO;
        canvas.height = LADO;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("sem canvas");
        desenharArte(ctx, {
          modelo,
          nome,
          textos,
          fontes: {
            titulo: jost.style.fontFamily,
            corpo: inter.style.fontFamily,
            cursiva: cursiva.style.fontFamily,
          },
          foto,
          logo: logo.current,
        });
        const blob = await new Promise<Blob | null>((r) =>
          canvas.toBlob(r, "image/png"),
        );
        if (!blob) throw new Error("sem imagem");
        if (cancelado) return;
        definirArquivo(new File([blob], NOME_ARQUIVO, { type: "image/png" }));
        definirErro(null);
      } catch {
        if (!cancelado)
          definirErro(
            "Não deu para montar a arte neste aparelho. Atualize a página e tente de novo.",
          );
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [aberto, modelo, nome, foto, textos]);

  // Fechado ou sem nome, a arte da rodada anterior não vale.
  const arquivo = aberto && nome.trim() ? arquivoGerado : null;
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

  async function escolherFoto(evento: React.ChangeEvent<HTMLInputElement>) {
    const escolhido = evento.target.files?.[0];
    if (!escolhido) return;
    const url = URL.createObjectURL(escolhido);
    try {
      definirFoto(await carregarImagem(url));
    } catch {
      definirErro("Essa foto não abriu. Escolha outra imagem.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function baixar() {
    if (!previa) return;
    const a = document.createElement("a");
    a.href = previa;
    a.download = NOME_ARQUIVO;
    a.click();
  }

  async function enviarWhatsapp() {
    if (!arquivo || !familiaId) return;
    definirEnviando(true);
    definirErro(null);
    try {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      let binario = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const r = await acaoEnviarArte(familiaId, btoa(binario));
      if (r.ok) definirEnviado(true);
      else definirErro(r.erro);
    } catch {
      definirErro("Não deu para enviar agora. Tente de novo ou use Compartilhar.");
    } finally {
      definirEnviando(false);
    }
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
          <Sparkles aria-hidden className="size-4" />
          Gerar arte de boas-vindas
        </Botao>
      </DialogoGatilho>
      <DialogoConteudo
        titulo="Arte de boas-vindas"
        descricao="Confira o nome e escolha a foto. A arte é montada neste aparelho e não fica guardada no sistema."
        rotuloFechar="Fechar a arte de boas-vindas"
      >
        <div className="mt-4 flex flex-col gap-4">
          <EscolhaUnica
            rotulo="Modelo"
            name="modeloArte"
            opcoes={[
              { valor: "unico", rotulo: "Bebê único" },
              { valor: "gemeos", rotulo: "Gêmeos" },
            ]}
            valor={modelo}
            onMudar={(v) => definirModelo(v as ModeloArte)}
          />
          {modelo === "gemeos" && textos.gemeosRascunho ? (
            <FaixaAlerta
              variante="info"
              titulo="O texto de gêmeos ainda está em revisão"
            >
              Confira a frase antes de enviar à família.
            </FaixaAlerta>
          ) : null}
          <CampoTexto
            rotulo="Nome da mãe na arte"
            name="nomeArte"
            value={nome}
            onChange={(e) => definirNome(e.target.value)}
            descricao="Pode deixar só o primeiro nome."
            autoComplete="off"
            erro={nome.trim() ? undefined : "Escreva o nome que vai na arte."}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-apoio text-texto font-medium">
              Foto (opcional)
            </span>
            {/* O input nativo mostra o texto no idioma do navegador; o rótulo é o botão. */}
            <label className="rounded-2 border-fio-2 bg-superficie text-apoio text-texto hover:bg-creme-2 min-h-toque inline-flex cursor-pointer items-center gap-2 self-start border px-4 font-medium focus-within:outline-2">
              <ImagePlus aria-hidden className="size-4" />
              {foto ? "Trocar a foto" : "Escolher a foto"}
              <input
                type="file"
                accept="image/*"
                onChange={escolherFoto}
                className="sr-only"
              />
            </label>
            <span className="text-apoio text-texto-2">
              {foto
                ? "A foto fica só neste aparelho."
                : "Sem foto, a arte leva o logo da Kraamzorg."}
            </span>
          </div>
          {erro ? <FaixaAlerta variante="erro" titulo={erro} /> : null}
          {enviado ? (
            <FaixaAlerta
              variante="sucesso"
              titulo="Cartão enviado à família pelo WhatsApp da Kraamzorg."
            />
          ) : null}
          {previa ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:), sem otimização
            <img
              src={previa}
              alt="Prévia da arte de boas-vindas"
              className="rounded-2 border-linha aspect-square w-full border"
            />
          ) : (
            <div className="rounded-2 bg-areia-clara aspect-square w-full" />
          )}
          <div className="flex flex-wrap gap-2">
            {familiaId ? (
              <Botao
                onClick={enviarWhatsapp}
                disabled={!arquivo || enviado}
                carregando={enviando}
                rotuloCarregando="Enviando"
              >
                <MessageCircle aria-hidden className="size-4" />
                Enviar pelo WhatsApp
              </Botao>
            ) : null}
            <Botao
              variante={familiaId ? "secundario" : "primario"}
              onClick={compartilhar}
              disabled={!arquivo}
            >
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
