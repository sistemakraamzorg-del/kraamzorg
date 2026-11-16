"use client";

import * as React from "react";
import { useActionState } from "react";
import { Botao } from "@/components/ui/botao";
import { CampoSelecao } from "@/components/ui/campo-selecao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { EscolhaUnica } from "@/components/ui/escolha-unica";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { Condutor } from "@/lib/dados/tipos-venda";
import { acaoMarcarNaAgenda } from "../acoes";
import { estadoInicialSessao } from "../estado-acoes";

/**
 * Marcar a reunião inicial num horário livre da agenda da Edilaine: a
 * família, quem conduz e o e-mail que recebe o convite do Google Meet. O
 * horário vem da lista (campo escondido); o servidor confere de novo na
 * agenda antes de criar o evento.
 */
export function FormularioAgendaEdilaine({
  inicio,
  familias,
  familiaId,
  transferenciaId,
  condutores,
}: {
  inicio: string;
  familias: { id: string; nome: string }[];
  familiaId: string | null;
  transferenciaId: string | null;
  condutores: Condutor[];
}) {
  const [estado, acao, enviando] = useActionState(
    acaoMarcarNaAgenda,
    estadoInicialSessao,
  );
  const [condutor, definirCondutor] = React.useState(condutores[0]?.id ?? "");
  const campos = estado.campos ?? {};

  return (
    <form action={acao} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="inicio" value={inicio} />
      {transferenciaId ? (
        <input type="hidden" name="transferenciaId" value={transferenciaId} />
      ) : null}

      <CampoSelecao
        rotulo="Família"
        name="familiaId"
        vazio="Escolha a família"
        opcoes={familias.map((f) => ({ valor: f.id, rotulo: f.nome }))}
        defaultValue={familiaId ?? ""}
        erro={campos.familiaId}
      />

      {condutores.length > 0 ? (
        <>
          <input type="hidden" name="conduzidaPor" value={condutor} />
          <EscolhaUnica
            rotulo="Quem conduz a conversa"
            name="condutor-escolha"
            opcoes={condutores.map((c) => ({ valor: c.id, rotulo: c.nome }))}
            valor={condutor}
            onMudar={definirCondutor}
            descricao={campos.conduzidaPor}
          />
        </>
      ) : (
        <FaixaAlerta
          variante="prioritario"
          titulo="Ninguém disponível para conduzir"
        >
          A conversa precisa de alguém da coordenação ou da diretoria com acesso
          ativo. Fale com a diretoria.
        </FaixaAlerta>
      )}

      <CampoTexto
        rotulo="E-mail para o convite"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="off"
        required
        erro={campos.email}
        descricao="A família recebe o convite do Google com o link da reunião. O e-mail não fica guardado no sistema."
      />

      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo="A reunião não foi marcada">
          {estado.erro}
        </FaixaAlerta>
      ) : null}

      <Botao
        type="submit"
        disabled={enviando || condutores.length === 0}
        className="tablet:self-start self-stretch"
      >
        {enviando ? "Marcando na agenda" : "Marcar e enviar o convite"}
      </Botao>
    </form>
  );
}
