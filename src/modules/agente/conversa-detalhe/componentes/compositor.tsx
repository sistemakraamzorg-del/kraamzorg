"use client";

import { estadoInicialEnvioConversa } from "../../estado-acoes";
import * as React from "react";
import { useActionState, useMemo, useRef, useState } from "react";
import {
  FileText,
  MessageCircle,
  SendHorizontal,
  Smile,
} from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { montarLinkWhatsApp } from "@/lib/messaging";
import { primeiroNome } from "../../formatacao";
import {
  acaoEnviarMensagemConversa,
  acaoRegistrarIntencaoResposta,
} from "../acoes";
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
 * [R11, D-41] Emoji em qualquer saída (o seletor só escreve no campo).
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
}: CompositorProps) {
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
    const el = campo.current;
    const inicio = el?.selectionStart ?? texto.length;
    const fim = el?.selectionEnd ?? texto.length;
    definirTexto(texto.slice(0, inicio) + emoji + texto.slice(fim));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(inicio + emoji.length, inicio + emoji.length);
    });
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

  return (
    // O campo de resposta embaixo, como no WhatsApp: a barra branca que
    // fecha a conversa, com o atalho do formulário por cima e as duas
    // saídas (app e WhatsApp do aparelho) ao lado do campo.
    <form
      action={acaoEnviar}
      className="bg-superficie flex shrink-0 flex-col gap-2 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:px-4 lg:pb-4"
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
      </div>
      {emojiAberto ? (
        <SeletorEmoji id={idEmojis} aoEscolher={inserirEmoji} />
      ) : null}
      <div className="flex items-end gap-2">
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
          className="rounded-3 border-borda-campo bg-superficie text-corpo text-texto placeholder:text-texto-3 min-h-toque hover:border-marinho-72 field-sizing-content max-h-40 w-full flex-1 resize-none border-[1.5px] px-4 py-2.5"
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
              disabled={texto.trim().length === 0 || pendentes.length > 0}
              carregando={enviando}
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
