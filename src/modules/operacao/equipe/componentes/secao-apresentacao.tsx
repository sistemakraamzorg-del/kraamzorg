"use client";

import { useActionState } from "react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { acaoSalvarApresentacao } from "../acoes";
import { estadoInicialEquipe } from "../estado-acoes";

/**
 * Apresentação da enfermeira (0090, R6d): o texto curto que vai no card
 * enviado à família quando ela é designada. Opcional; em branco, o card usa
 * o texto padrão da Kraamzorg.
 */
export function SecaoApresentacao({
  profissionalId,
  apresentacao,
}: {
  profissionalId: string;
  apresentacao: string | null;
}) {
  const [estado, acao, salvando] = useActionState(
    acaoSalvarApresentacao,
    estadoInicialEquipe,
  );
  return (
    <form action={acao} className="flex flex-col gap-3">
      <input type="hidden" name="profissionalId" value={profissionalId} />
      <CampoTexto
        rotulo="Apresentação no card da enfermeira"
        name="apresentacao"
        multilinha
        linhas={4}
        maxLength={500}
        opcional
        defaultValue={estado.valores?.apresentacao ?? apresentacao ?? ""}
        descricao="Duas ou três frases sobre ela, para a família. Em branco, o card usa o texto padrão da Kraamzorg."
      />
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
        className="self-start"
        carregando={salvando}
        rotuloCarregando="Salvando"
      >
        Salvar a apresentação
      </Botao>
    </form>
  );
}
