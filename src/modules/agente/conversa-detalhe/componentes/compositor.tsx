"use client";

import { estadoInicialEnvioConversa } from "../../estado-acoes";
import * as React from "react";
import { useActionState, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  MessageCircle,
  Mic,
  Paperclip,
  SendHorizontal,
  Smile,
  Square,
  X,
} from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { montarLinkWhatsApp } from "@/lib/messaging";
import { primeiroNome } from "../../formatacao";
import {
  acaoEnviarMensagemConversa,
  acaoRegistrarIntencaoResposta,
} from "../acoes";
import { ACEITA_ANEXO, conferirMidia, megas } from "../midia";
import { tempoDeGravacao, useGravadorVoz } from "./gravador-voz";
import { reduzirImagem } from "./reduzir-imagem";
import { SeletorEmoji } from "./seletor-emoji";

export interface CompositorProps {
  conversaId: string;
  familiaId: string | null;
  telefoneE164: string | null;
  nomeContato: string | null;
  /** `mensagem_modelo.formulario_contrato` e se já foi aprovado. */
  formularioContrato: { texto: string; aprovado: boolean } | null;
  /**
   * A resposta sai pelo número da Kraamzorg: `comercial_resposta_no_app`
   * ligado e `conversa_resposta_canal` diferente de `manual`.
   */
  comercialRespondeNoApp: boolean;
  /**
   * Por quantos minutos o nome de quem tocou em "Abrir no WhatsApp" continua
   * valendo (`parametro.conversa_resposta_intencao`); null sem validade, e
   * então a tela não promete o nome.
   */
  minutosIntencaoResposta?: number | null;
  /** A equipe já assumiu a conversa (a Isadora saiu). */
  assumida: boolean;
  freioAtivo: boolean;
  /** Falso em conversa de não lead: nenhum atalho de texto comercial. */
  ofereceTextoComercial?: boolean;
  /**
   * [R11, D-41] Limite, em bytes, da foto, do documento ou da nota de voz
   * que sai pelo sistema. Null quando o canal não envia mídia (manual ou
   * Cloud API): os botões de anexar e de gravar não aparecem.
   */
  midiaMaxBytes?: number | null;
}

/** O que está pronto para sair: a legenda é o texto do campo. */
interface Anexo {
  arquivo: Blob;
  rotulo: string;
  /** Só na nota de voz, para ouvir antes de enviar. */
  urlAudio?: string;
}

/** Variáveis `{nome}`, `{link}`... que ainda estão no texto. */
function variaveisPendentes(texto: string): string[] {
  return [...new Set(texto.match(/\{[a-z_]+\}/g) ?? [])];
}

/**
 * Compositor da conversa (protótipo `comercial-conversa.html`, C2): atalho
 * do formulário do contrato, "Abrir no WhatsApp" sempre disponível (a tela
 * está desenhada para as duas saídas, `fluxos.md` item 3) e "Enviar" pelo
 * app só quando `comercial_resposta_no_app` estiver ligado, o canal não for
 * `manual` e a conversa já tiver sido assumida (o envio do app não pausa a
 * Isadora; sem assumir, ela responderia junto). Ao tocar em "Abrir no
 * WhatsApp" com texto, grava a intenção de envio: a mensagem que voltar igual
 * pelo webhook leva o nome de quem tocou (D-29).
 * [R11, D-41] Emoji em qualquer saída (o seletor só escreve no campo). Anexo
 * (foto, PDF, documento, com o texto do campo como legenda) e nota de voz só
 * onde o "Enviar" pelo app aparece e o canal leva mídia: saem por
 * `POST /api/conversas/[id]/midia`, com as mesmas conferências do texto. O
 * arquivo fica na memória da aba até sair; o nome dele não é enviado.
 */
export function Compositor({
  conversaId,
  familiaId,
  telefoneE164,
  nomeContato,
  formularioContrato,
  comercialRespondeNoApp,
  minutosIntencaoResposta = null,
  assumida,
  freioAtivo,
  ofereceTextoComercial = true,
  midiaMaxBytes = null,
}: CompositorProps) {
  const roteador = useRouter();
  const [texto, definirTexto] = useState("");
  const [emojiAberto, definirEmojiAberto] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const [estado, acaoEnviar, enviando] = useActionState(
    async (anterior: typeof estadoInicialEnvioConversa, dados: FormData) => {
      const novo = await acaoEnviarMensagemConversa(anterior, dados);
      // Saiu pelo sistema: o campo esvazia, como no WhatsApp. No canal
      // manual o texto fica, porque o link ainda vai ser aberto.
      if (novo.sucesso && !novo.link) definirTexto("");
      return novo;
    },
    estadoInicialEnvioConversa,
  );

  /** Escreve o emoji onde o cursor está e devolve o cursor para depois dele. */
  function inserirEmoji(emoji: string) {
    definirEmojiAberto(false);
    const el = campo.current;
    const inicio = el?.selectionStart ?? texto.length;
    const fim = el?.selectionEnd ?? texto.length;
    definirTexto(texto.slice(0, inicio) + emoji + texto.slice(fim));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(inicio + emoji.length, inicio + emoji.length);
    });
  }

  const [anexo, definirAnexo] = useState<Anexo | null>(null);
  const [enviandoMidia, definirEnviandoMidia] = useState(false);
  const [avisoMidia, definirAvisoMidia] = useState<{
    erro?: string;
    sucesso?: string;
  }>({});
  const seletorArquivo = useRef<HTMLInputElement>(null);

  function trocarAnexo(novo: Anexo | null) {
    if (anexo?.urlAudio) URL.revokeObjectURL(anexo.urlAudio);
    definirAnexo(novo);
  }

  const limite = midiaMaxBytes ?? 0;
  const voz = useGravadorVoz({
    maxBytes: limite,
    aoErro: (erro) => definirAvisoMidia({ erro }),
    aoTerminar: (audio) =>
      trocarAnexo({
        arquivo: audio,
        rotulo: "Nota de voz pronta para enviar",
        urlAudio: URL.createObjectURL(audio),
      }),
  });

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    definirAvisoMidia({});
    const ehFoto = arquivo.type.startsWith("image/");
    // Foto acima do limite é reduzida no aparelho antes de conferir.
    const pronto =
      ehFoto && arquivo.size > limite ? await reduzirImagem(arquivo) : arquivo;
    const conferencia = conferirMidia(
      { tipo: pronto.type, tamanho: pronto.size },
      limite,
    );
    if (!conferencia.ok) {
      definirAvisoMidia({ erro: conferencia.erro });
      return;
    }
    // O nome do arquivo não aparece nem é enviado: pode ter nome de paciente.
    trocarAnexo({
      arquivo: pronto,
      rotulo: `${ehFoto ? "Foto pronta" : "Documento pronto"} para enviar (${megas(pronto.size)} MB)`,
    });
  }

  async function enviarAnexo() {
    if (!anexo || enviandoMidia) return;
    definirEnviandoMidia(true);
    definirAvisoMidia({});
    const ehVoz = Boolean(anexo.urlAudio);
    const dados = new FormData();
    // Nome fixo: o servidor não lê o nome e gera o que a família vê.
    dados.set("arquivo", anexo.arquivo, "arquivo");
    if (!ehVoz) dados.set("legenda", texto);
    try {
      const resposta = await fetch(`/api/conversas/${conversaId}/midia`, {
        method: "POST",
        body: dados,
      });
      const corpo = (await resposta.json().catch(() => ({}))) as {
        erro?: string;
        sucesso?: string;
      };
      if (!resposta.ok) {
        definirAvisoMidia({
          erro:
            corpo.erro ??
            "Não foi possível enviar agora. Tente de novo em instantes.",
        });
        return;
      }
      trocarAnexo(null);
      if (!ehVoz) definirTexto("");
      definirAvisoMidia({ sucesso: corpo.sucesso ?? "Enviado." });
      roteador.refresh();
    } catch {
      definirAvisoMidia({
        erro: "Sem sinal agora. O arquivo não saiu. Tente de novo quando a conexão voltar.",
      });
    } finally {
      definirEnviandoMidia(false);
    }
  }

  const pendentes = useMemo(() => variaveisPendentes(texto), [texto]);
  // Sem família ligada não há freio para conferir (`pode_enviar_mensagem`
  // é por família): nesse caso a resposta é só pelo WhatsApp do aparelho.
  const canalDoApp = comercialRespondeNoApp && Boolean(familiaId);
  const podeEnviarPeloApp = canalDoApp && assumida;

  const linkWhatsApp = useMemo(
    () => (telefoneE164 ? montarLinkWhatsApp(telefoneE164, texto) : null),
    [telefoneE164, texto],
  );

  if (!telefoneE164) {
    return (
      <p className="bg-superficie text-apoio text-texto-2 shrink-0 px-4 py-4">
        Esta conversa não tem telefone cadastrado; não é possível responder por
        aqui.
      </p>
    );
  }

  const idCampo = `mensagem-${conversaId}`;
  const idEmojis = `emojis-${conversaId}`;
  const enviaMidia = podeEnviarPeloApp && limite > 0;

  return (
    // O campo de resposta embaixo, como no WhatsApp: a barra branca que
    // fecha a conversa, com o atalho do formulário por cima e as duas
    // saídas (app e WhatsApp do aparelho) ao lado do campo.
    <form
      action={acaoEnviar}
      // Com anexo pronto, o "Enviar" manda o arquivo (e o texto como legenda).
      onSubmit={(evento) => {
        if (!anexo) return;
        evento.preventDefault();
        void enviarAnexo();
      }}
      className="bg-superficie flex max-h-[70%] shrink-0 flex-col gap-2 overflow-y-auto px-3 pt-3 [&>*]:shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:px-4 lg:pb-4"
    >
      {/* Só o id: o telefone e a família são lidos no servidor. */}
      <input type="hidden" name="conversaId" value={conversaId} />

      {/* Com freio, nenhuma sugestão de texto comercial (fluxos.md, fluxo E, estados). */}
      {formularioContrato && !freioAtivo && ofereceTextoComercial ? (
        <div className="flex flex-wrap items-center gap-2">
          <Botao
            type="button"
            variante="secundario"
            tamanho="compacto"
            iconeEsquerda={
              <FileText
                aria-hidden="true"
                className="size-4"
                strokeWidth={1.75}
              />
            }
            onClick={() =>
              definirTexto(
                // Sem nome de pessoa, o {nome} fica no texto e a tela pede
                // para trocar antes de enviar ("Oi, a família" não serve).
                primeiroNome(nomeContato) === "a família"
                  ? formularioContrato.texto
                  : formularioContrato.texto.replaceAll(
                      "{nome}",
                      primeiroNome(nomeContato),
                    ),
              )
            }
          >
            {formularioContrato.aprovado
              ? "Formulário do contrato"
              : "Formulário do contrato (rascunho)"}
          </Botao>
        </div>
      ) : null}

      <label htmlFor={idCampo} className="text-mini text-texto-2 font-semibold">
        Mensagem para {primeiroNome(nomeContato)}
      </label>
      {/* Ferramentas do campo, numa linha própria para caber em 390 px. */}
      <div className="flex items-center gap-1">
        <Botao
          type="button"
          variante="icone"
          aria-label={emojiAberto ? "Fechar emojis" : "Abrir emojis"}
          aria-expanded={emojiAberto}
          aria-controls={idEmojis}
          onClick={() => definirEmojiAberto((aberto) => !aberto)}
        >
          <Smile aria-hidden="true" className="size-5" strokeWidth={1.75} />
        </Botao>
        {enviaMidia && !voz.gravando ? (
          <>
            <input
              ref={seletorArquivo}
              type="file"
              accept={ACEITA_ANEXO}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(evento) => {
                void escolherArquivo(evento.target.files?.[0]);
                evento.target.value = "";
              }}
            />
            <Botao
              type="button"
              variante="icone"
              aria-label="Anexar foto ou arquivo"
              onClick={() => seletorArquivo.current?.click()}
            >
              <Paperclip
                aria-hidden="true"
                className="size-5"
                strokeWidth={1.75}
              />
            </Botao>
            <Botao
              type="button"
              variante="icone"
              aria-label="Gravar áudio"
              onClick={() => {
                definirAvisoMidia({});
                void voz.comecar();
              }}
            >
              <Mic aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </Botao>
          </>
        ) : null}
        {voz.gravando ? (
          <div
            role="status"
            className="flex flex-1 flex-wrap items-center justify-end gap-2"
          >
            <span className="text-apoio text-texto flex items-center gap-2">
              <span
                aria-hidden="true"
                className="bg-dourado size-2.5 animate-pulse rounded-full"
              />
              Gravando
              <span className="font-mono">
                {tempoDeGravacao(voz.segundos)}
              </span>
            </span>
            <Botao
              type="button"
              variante="fantasma"
              tamanho="compacto"
              onClick={voz.cancelar}
            >
              Cancelar
            </Botao>
            <Botao
              type="button"
              variante="secundario"
              tamanho="compacto"
              onClick={voz.parar}
              iconeEsquerda={
                <Square
                  aria-hidden="true"
                  className="size-4"
                  strokeWidth={1.75}
                />
              }
            >
              Parar
            </Botao>
          </div>
        ) : null}
      </div>
      {anexo ? (
        <div className="rounded-3 bg-areia-clara text-apoio text-texto flex flex-wrap items-center gap-2 px-3 py-1">
          <span className="flex-1 font-semibold">{anexo.rotulo}</span>
          {anexo.urlAudio ? (
            <audio
              controls
              src={anexo.urlAudio}
              aria-label="Ouvir a nota de voz antes de enviar"
              className="h-10 max-w-full"
            />
          ) : null}
          <Botao
            type="button"
            variante="icone"
            aria-label="Tirar o anexo"
            onClick={() => trocarAnexo(null)}
          >
            <X aria-hidden="true" className="size-5" strokeWidth={1.75} />
          </Botao>
          <span className="text-mini text-texto-2 w-full">
            {anexo.urlAudio
              ? "A nota de voz sai sem texto. O que estiver no campo fica para a próxima mensagem."
              : "O texto do campo vai junto, como legenda."}
          </span>
        </div>
      ) : null}
      {emojiAberto ? (
        <SeletorEmoji id={idEmojis} aoEscolher={inserirEmoji} />
      ) : null}
      <div className="flex items-end gap-2 max-[390px]:flex-col">
        <textarea
          id={idCampo}
          ref={campo}
          name="texto"
          rows={1}
          value={texto}
          onChange={(evento) => definirTexto(evento.target.value)}
          placeholder={
            freioAtivo
              ? "Escreva você, pelo nome"
              : `Escreva para ${primeiroNome(nomeContato)}`
          }
          className="rounded-3 border-borda-campo bg-superficie text-corpo text-texto placeholder:text-texto-3 min-h-toque hover:border-marinho-72 field-sizing-content max-h-40 w-full flex-1 max-[390px]:flex-none resize-none border-[1.5px] px-4 py-2.5"
        />
        <div className="flex shrink-0 items-center gap-2">
          {linkWhatsApp ? (
            <Botao
              asChild
              tamanho="compacto"
              variante="secundario"
              iconeEsquerda={
                <MessageCircle
                  aria-hidden="true"
                  className="size-4"
                  strokeWidth={1.75}
                />
              }
            >
              <a
                href={linkWhatsApp}
                target="_blank"
                rel="noopener"
                // Guarda quem vai enviar e com qual texto: se a mensagem
                // voltar igual pelo número da Kraamzorg, leva o seu nome.
                // Melhor esforço; o link abre de qualquer jeito.
                onClick={() => {
                  if (texto.trim()) {
                    void acaoRegistrarIntencaoResposta(conversaId, texto);
                  }
                }}
              >
                {/* No celular, só "WhatsApp" aparece; o nome acessível
                    continua "Abrir no WhatsApp". */}
                <span>
                  <span className="max-tablet:sr-only">Abrir no </span>
                  WhatsApp
                </span>
              </a>
            </Botao>
          ) : null}
          {podeEnviarPeloApp ? (
            <Botao
              type="submit"
              tamanho="compacto"
              disabled={
                anexo
                  ? !anexo.urlAudio && pendentes.length > 0
                  : texto.trim().length === 0 || pendentes.length > 0
              }
              carregando={enviando || enviandoMidia}
              rotuloCarregando="Enviando"
              iconeEsquerda={
                <SendHorizontal
                  aria-hidden="true"
                  className="size-4"
                  strokeWidth={1.75}
                />
              }
            >
              <span>
                Enviar
                <span className="max-tablet:sr-only"> pelo app</span>
              </span>
            </Botao>
          ) : null}
        </div>
      </div>

      {pendentes.length > 0 ? (
        <p className="text-apoio text-aviso-texto" role="status">
          Troque {pendentes.join(", ")} pelo dado certo antes de enviar.
        </p>
      ) : null}

      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo="A mensagem não saiu">
          {estado.erro}
        </FaixaAlerta>
      ) : null}
      {avisoMidia.erro ? (
        <FaixaAlerta variante="erro" titulo="O arquivo não saiu">
          {avisoMidia.erro}
        </FaixaAlerta>
      ) : null}
      {avisoMidia.sucesso ? (
        <p className="text-sucesso text-apoio" role="status">
          {avisoMidia.sucesso}
        </p>
      ) : null}
      {estado.sucesso ? (
        <p className="text-sucesso text-apoio" role="status">
          {estado.sucesso}{" "}
          {estado.link ? (
            <a
              href={estado.link}
              target="_blank"
              rel="noopener"
              className="font-semibold underline"
            >
              Abrir no WhatsApp com o texto
            </a>
          ) : null}
        </p>
      ) : null}

      {canalDoApp && !assumida ? (
        <p className="text-apoio text-texto-2" role="note">
          Para responder por aqui, assuma a conversa primeiro. Assim a Isadora
          não responde junto.
        </p>
      ) : null}

      <p className="text-mini text-texto-2 max-tablet:hidden">
        {podeEnviarPeloApp
          ? "Sai pelo número da Kraamzorg, sem assinatura. Seu nome aparece só para a equipe."
          : "A conversa segue no seu celular. As mensagens voltam para cá pelo número da Kraamzorg."}
      </p>
      {/* Visível também no celular: é a regra de quando o nome aparece. */}
      <p className="text-mini text-texto-2">
        {minutosIntencaoResposta
          ? `Pelo botão Abrir no WhatsApp, seu nome só aparece aqui, para a equipe, se o texto enviado for igual ao da tela e sair em até ${minutosIntencaoResposta} ${minutosIntencaoResposta === 1 ? "minuto" : "minutos"}. O que for escrito direto no celular aparece como Equipe.`
          : "As respostas enviadas pelo celular aparecem aqui como Equipe."}
      </p>
    </form>
  );
}
