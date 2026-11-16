"use client";

import * as React from "react";
import { useActionState, useState } from "react";
import { AtSign, UserCheck } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import {
  Dialogo,
  DialogoConteudo,
  DialogoFechar,
  DialogoGatilho,
  DialogoRodape,
} from "@/components/ui/dialogo";
import { EscolhaUnica } from "@/components/ui/escolha-unica";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import {
  etiquetaVisivel,
  podeMarcarColega,
  rotuloAtendente,
} from "../../atendimento-regras";
import { estadoInicialAgente } from "../../estado-acoes";
import type {
  AtendenteConversa,
  PessoaAtendimento,
  SituacaoConversa,
} from "../../tipos";
import { acaoPausarConversa } from "../../acoes";
import { acaoTransferirConversa } from "../acoes";

export interface FaixaAtendenteProps {
  conversaId: string;
  situacao: SituacaoConversa;
  atendente: AtendenteConversa | null;
  /** Quem pode ser marcado agora. */
  colegas: PessoaAtendimento[];
  /** `parametro.conversa_mencao.nota_max`. */
  notaMax: number | null;
  /**
   * Transferência aberta que ninguém assumiu: quem assume é a faixa da
   * transferência, então aqui não aparece um segundo "Assumir conversa".
   */
  transferenciaSemDono: boolean;
}

/**
 * Quem está atendendo a conversa e o botão de marcar um colega (PRD 6.4
 * [v4.8], D-29). Um número só, várias pessoas: a etiqueta diz com quem a
 * conversa está, e todos continuam lendo o histórico inteiro. Marcar passa a
 * conversa para o colega e avisa no sistema; o recado é interno e nunca vai
 * à família. Com a Isadora conduzindo a faixa não aparece: primeiro alguém
 * assume. Quem não está na etiqueta pode assumir daqui (`api.assumir_conversa`
 * grava a etiqueta mesmo com a Isadora já fora): conversa pausada, com o
 * comercial sem ninguém marcado, ou assumida antes de a etiqueta existir.
 */
export function FaixaAtendente({
  conversaId,
  situacao,
  atendente,
  colegas,
  notaMax,
  transferenciaSemDono,
}: FaixaAtendenteProps) {
  const [aberto, definirAberto] = useState(false);
  const [estado, acao, enviando] = useActionState(
    acaoTransferirConversa,
    estadoInicialAgente,
  );

  const [estadoAssumir, acaoAssumir, assumindo] = useActionState(
    acaoPausarConversa,
    estadoInicialAgente,
  );

  if (!podeMarcarColega(situacao)) return null;
  const comEtiqueta = etiquetaVisivel(situacao, atendente);
  const podeAssumir =
    !transferenciaSemDono && !(comEtiqueta && atendente.souEu);

  return (
    <div
      id="t-atendente"
      className="rounded-3 border-linha bg-superficie flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border px-4 py-3"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Selo
          variante={comEtiqueta ? "marinho" : "contorno"}
          icone={<UserCheck />}
        >
          {comEtiqueta
            ? rotuloAtendente(atendente)
            : "Ninguém da equipe assumiu ainda"}
        </Selo>
        <span className="text-mini text-texto-2">
          Toda a equipe do atendimento vê esta conversa.
          {podeAssumir && situacao === "pausada"
            ? " Se você assumir, a Isadora sai desta conversa e só volta por Devolver à Isadora."
            : null}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {podeAssumir ? (
          <form action={acaoAssumir}>
            <input type="hidden" name="conversaId" value={conversaId} />
            <input type="hidden" name="origem" value="assumir" />
            <Botao
              type="submit"
              variante="secundario"
              tamanho="compacto"
              carregando={assumindo}
              rotuloCarregando="Assumindo"
              iconeEsquerda={
                <UserCheck
                  aria-hidden="true"
                  className="size-4"
                  strokeWidth={1.75}
                />
              }
            >
              Assumir conversa
            </Botao>
          </form>
        ) : null}
        {colegas.length > 0 ? (
          <Dialogo open={aberto} onOpenChange={definirAberto}>
            <DialogoGatilho asChild>
              <Botao
                type="button"
                variante="secundario"
                tamanho="compacto"
                iconeEsquerda={
                  <AtSign
                    aria-hidden="true"
                    className="size-4"
                    strokeWidth={1.75}
                  />
                }
              >
                Marcar colega
              </Botao>
            </DialogoGatilho>
            <DialogoConteudo
              titulo="Passar esta conversa para um colega"
              rotuloFechar="Fechar"
              descricao="A pessoa marcada é avisada no sistema e passa a atender esta conversa. Você continua vendo tudo. A Isadora não volta por causa disso."
            >
              {/* Fecha ao enviar, como "Devolver à Isadora": o resultado
                aparece na faixa, embaixo da etiqueta. */}
              <form
                action={acao}
                onSubmit={() => definirAberto(false)}
                className="flex flex-col gap-4"
              >
                <input type="hidden" name="conversaId" value={conversaId} />
                <EscolhaUnica
                  rotulo="Para quem"
                  name="paraPerfilId"
                  valorPadrao={
                    colegas.length === 1 ? colegas[0]?.id : undefined
                  }
                  opcoes={colegas.map((c) => ({ valor: c.id, rotulo: c.nome }))}
                />
                <CampoTexto
                  rotulo="Recado para o colega"
                  name="nota"
                  opcional
                  multilinha
                  linhas={3}
                  maxLength={notaMax ?? undefined}
                  descricao="Fica só entre a equipe. A família não recebe este recado."
                />
                <DialogoRodape>
                  <DialogoFechar asChild>
                    <Botao type="button" variante="secundario">
                      Cancelar
                    </Botao>
                  </DialogoFechar>
                  <Botao
                    type="submit"
                    carregando={enviando}
                    rotuloCarregando="Passando"
                  >
                    Passar a conversa
                  </Botao>
                </DialogoRodape>
              </form>
            </DialogoConteudo>
          </Dialogo>
        ) : null}
      </div>

      {estadoAssumir.erro ? (
        <div className="basis-full">
          <FaixaAlerta variante="erro" titulo="A conversa não foi assumida">
            {estadoAssumir.erro}
          </FaixaAlerta>
        </div>
      ) : null}
      {estado.erro ? (
        <div className="basis-full">
          <FaixaAlerta variante="erro" titulo="A conversa não foi passada">
            {estado.erro}
          </FaixaAlerta>
        </div>
      ) : null}
      {estado.sucesso ? (
        <p role="status" className="text-sucesso text-apoio basis-full">
          {estado.sucesso}
        </p>
      ) : null}
    </div>
  );
}
