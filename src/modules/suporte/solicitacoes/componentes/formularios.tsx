"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef } from "react";
import type { FormEvent } from "react";
import { Botao } from "@/components/ui/botao";
import { CampoSelecao } from "@/components/ui/campo-selecao";
import { CampoTexto } from "@/components/ui/campo-texto";
import {
  abrirSolicitacaoAction,
  comentarSolicitacaoAction,
  mudarEstadoSolicitacaoAction,
  type EstadoAcaoSolicitacao,
} from "../acoes";
import { TEXTOS_SOLICITACOES } from "../textos";
import {
  ESTADOS_SOLICITACAO,
  PRIORIDADES_SOLICITACAO,
  type EstadoSolicitacao,
  type LimitesSolicitacao,
} from "../tipos";

const inicial: EstadoAcaoSolicitacao = {};
const T = TEXTOS_SOLICITACOES;

/**
 * Envia pela ação sem deixar o React 19 limpar os campos: se o envio falhar,
 * a pessoa não perde o que escreveu (mesmo cuidado de `form-ocorrencia.tsx`).
 */
function enviarSemLimpar(enviar: (dados: FormData) => void) {
  return (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    startTransition(() => enviar(dados));
  };
}

function Erro({ texto }: { texto?: string }) {
  return texto ? (
    <p role="alert" className="text-apoio text-alerta">
      {texto}
    </p>
  ) : null;
}

/** Retorno que não é erro: o que foi registrado, ou por que nada foi. */
function Retorno({ estado }: { estado: EstadoAcaoSolicitacao }) {
  const texto = estado.aviso ?? (estado.ok ? T.detalhe.salva : undefined);
  return texto ? (
    <p role="status" className="text-apoio text-texto-2">
      {texto}
    </p>
  ) : null;
}

/** Abrir uma solicitação (Mais > Solicitações > Nova solicitação). */
export function FormularioNovaSolicitacao({
  telas,
  limites,
}: {
  /** Telas que a pessoa abre, do registro de navegação (caminho e nome). */
  telas: { valor: string; rotulo: string }[];
  limites: Pick<LimitesSolicitacao, "tituloMax" | "descricaoMax">;
}) {
  const [estado, acao, enviando] = useActionState(
    abrirSolicitacaoAction,
    inicial,
  );
  return (
    <form
      onSubmit={enviarSemLimpar(acao)}
      className="flex max-w-[560px] flex-col gap-4"
    >
      <p className="text-apoio text-texto-2">{T.formulario.dica}</p>
      <CampoTexto
        rotulo={T.formulario.titulo}
        name="titulo"
        required
        maxLength={limites.tituloMax}
        descricao={T.formulario.tituloAjuda}
      />
      <CampoTexto
        rotulo={T.formulario.descricao}
        name="descricao"
        multilinha
        linhas={5}
        required
        maxLength={limites.descricaoMax}
        descricao={T.formulario.descricaoAjuda}
      />
      <CampoSelecao
        rotulo={T.formulario.prioridade}
        name="prioridade"
        defaultValue="normal"
        opcoes={PRIORIDADES_SOLICITACAO.map((p) => ({
          valor: p,
          rotulo: T.prioridades[p],
        }))}
      />
      <CampoSelecao
        rotulo={T.formulario.tela}
        name="telaOrigem"
        vazio={T.formulario.telaVazio}
        opcoes={telas}
        opcional
      />
      <Erro texto={estado.erro} />
      <div className="flex flex-wrap items-center gap-3">
        <Botao
          type="submit"
          carregando={enviando}
          rotuloCarregando={T.formulario.enviando}
        >
          {T.formulario.enviar}
        </Botao>
        <Link
          href="/mais/solicitacoes"
          className="text-apoio text-marinho min-h-toque inline-flex items-center font-medium underline"
        >
          {T.formulario.cancelar}
        </Link>
      </div>
    </form>
  );
}

/** Comentário na solicitação aberta ou aguardando. */
export function FormularioComentario({
  id,
  limite,
}: {
  id: string;
  limite: number;
}) {
  const [estado, acao, enviando] = useActionState(
    comentarSolicitacaoAction,
    inicial,
  );
  const formulario = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado.ok) formulario.current?.reset();
  }, [estado]);
  return (
    <form
      ref={formulario}
      onSubmit={enviarSemLimpar(acao)}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="id" value={id} />
      <CampoTexto
        rotulo={T.detalhe.comentarRotulo}
        name="texto"
        multilinha
        linhas={3}
        required
        maxLength={limite}
      />
      <Erro texto={estado.erro} />
      <Retorno estado={estado} />
      <div>
        <Botao
          type="submit"
          variante="secundario"
          carregando={enviando}
          rotuloCarregando={T.detalhe.comentarEnviando}
        >
          {T.detalhe.comentarEnviar}
        </Botao>
      </div>
    </form>
  );
}

/** A diretoria muda o estado para qualquer valor, com um comentário opcional. */
export function FormularioEstado({
  id,
  atual,
  limite,
}: {
  id: string;
  atual: EstadoSolicitacao;
  limite: number;
}) {
  const [estado, acao, enviando] = useActionState(
    mudarEstadoSolicitacaoAction,
    inicial,
  );
  const formulario = useRef<HTMLFormElement>(null);
  // Gravou: limpa só o comentário. O seletor segue no estado novo.
  useEffect(() => {
    if (!estado.ok) return;
    const campo = formulario.current?.elements.namedItem("texto");
    if (campo instanceof HTMLTextAreaElement) campo.value = "";
  }, [estado]);
  return (
    <form
      ref={formulario}
      onSubmit={enviarSemLimpar(acao)}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="id" value={id} />
      <CampoSelecao
        rotulo={T.detalhe.estado}
        name="estado"
        defaultValue={atual}
        opcoes={ESTADOS_SOLICITACAO.map((e) => ({
          valor: e,
          rotulo: T.estados[e],
        }))}
      />
      <CampoTexto
        rotulo={T.detalhe.estadoTexto}
        name="texto"
        multilinha
        linhas={2}
        opcional
        maxLength={limite}
      />
      <Erro texto={estado.erro} />
      <Retorno estado={estado} />
      <div>
        <Botao
          type="submit"
          carregando={enviando}
          rotuloCarregando={T.detalhe.estadoEnviando}
        >
          {T.detalhe.estadoEnviar}
        </Botao>
      </div>
    </form>
  );
}

/** Quem abriu reabre a solicitação resolvida. */
export function FormularioReabrir({ id }: { id: string }) {
  const [estado, acao, enviando] = useActionState(
    mudarEstadoSolicitacaoAction,
    inicial,
  );
  return (
    <form onSubmit={enviarSemLimpar(acao)} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="estado" value="aberta" />
      <p className="text-apoio text-texto-2">{T.detalhe.reabrirAjuda}</p>
      <Erro texto={estado.erro} />
      <div>
        <Botao
          type="submit"
          carregando={enviando}
          rotuloCarregando={T.detalhe.reabrirEnviando}
        >
          {T.detalhe.reabrir}
        </Botao>
      </div>
    </form>
  );
}
