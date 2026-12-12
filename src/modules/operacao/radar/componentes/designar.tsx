"use client";

import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { EscolhaUnica } from "@/components/ui/escolha-unica";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { Candidata } from "@/lib/dados/tipos-operacao";
import { estadoInicialOperacao } from "../../comum/estado-acoes";
import { useAcao } from "../../comum/use-acao";
import { ROTULO_ESTADO_ENFERMEIRA } from "../../comum/rotulos";
import { armarParabens } from "@/modules/crm/card-enfermeira/sinal-parabens";
import { acaoAtribuirDesignacao, acaoOferecerDesignacao } from "../acoes";
import { notasDaCandidata } from "../candidatas";

/** Uma linha por enfermeira: nome e, em texto pequeno, o que a coordenação precisa saber. */
function rotuloCandidata(c: Candidata) {
  return (
    <span className="flex flex-col text-left leading-tight">
      <span>{c.nome}</span>
      <span className="text-mini text-texto-2 font-normal">
        {notasDaCandidata(c, ROTULO_ESTADO_ENFERMEIRA).join(", ")}
      </span>
    </span>
  );
}

/**
 * Quem pode ser escolhida. No registro e na troca sai só a enfermeira
 * designada hoje (`fora`): quem tinha oferta pendente ou era backup no fluxo
 * antigo pode assumir, e o banco cancela o papel anterior dela. Na oferta
 * pelo app sai quem já tem papel na família.
 */
function opcoesDe(candidatas: Candidata[], fora?: string | null) {
  return candidatas
    .filter((c) =>
      fora === undefined ? !c.jaNestaFamilia : c.profissionalId !== fora,
    )
    .map((c) => ({ valor: c.profissionalId, rotulo: rotuloCandidata(c) }));
}

function SemCandidata() {
  return (
    <FaixaAlerta variante="prioritario" titulo="Nenhuma enfermeira disponível">
      Não há outra enfermeira ativa para esta família. Confira a equipe.
    </FaixaAlerta>
  );
}

/**
 * Registro da designação (PRD 6.5 [v4.8], D-25). A conversa com a enfermeira
 * acontece fora do sistema; aqui a coordenação só registra o que foi
 * combinado. A designação nasce valendo e, a partir dela, a enfermeira recebe
 * os dados da família pelo sistema.
 */
export function FormularioDesignar({
  familiaId,
  candidatas,
}: {
  familiaId: string;
  candidatas: Candidata[];
}) {
  const { estado, enviar, pendente } = useAcao(
    acaoAtribuirDesignacao,
    estadoInicialOperacao,
  );
  const opcoes = opcoesDe(candidatas, null);
  if (opcoes.length === 0) return <SemCandidata />;

  return (
    <form
      onSubmit={(evento) => {
        // [v5 6.3] Com a designação registrada, os parabéns saem com o card dela.
        armarParabens(familiaId);
        enviar(evento);
      }}
      noValidate
      className="flex flex-col gap-4"
      data-designar="registrar"
    >
      <input type="hidden" name="familiaId" value={familiaId} />
      <EscolhaUnica
        rotulo="Quem vai atender esta família"
        name="profissionalId"
        opcoes={opcoes}
      />
      {estado.campos?.profissionalId ? (
        <p className="text-apoio text-alerta" role="alert">
          {estado.campos.profissionalId}
        </p>
      ) : null}
      <p className="text-apoio text-texto-2">
        Combine com a enfermeira antes de registrar. Depois do registro ela é
        avisada e passa a ver os dados da família em Minhas famílias.
      </p>
      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo={estado.erro} />
      ) : null}
      {estado.sucesso ? (
        <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />
      ) : null}
      <Botao
        type="submit"
        carregando={pendente}
        rotuloCarregando="Registrando"
        className="self-start"
      >
        Registrar designação
      </Botao>
    </form>
  );
}

/**
 * Troca de enfermeira no meio do atendimento (D-25): mesma tela, caminho
 * próprio. Pede o motivo, que fica no histórico; as visitas que ainda não
 * aconteceram passam para a nova enfermeira e quem sai é avisada.
 */
export function FormularioTrocar({
  familiaId,
  atual,
  atualId,
  candidatas,
}: {
  familiaId: string;
  /** Nome de quem está designada hoje. */
  atual: string;
  /** Cadastro de quem está designada hoje: sai da lista de quem assume. */
  atualId: string;
  candidatas: Candidata[];
}) {
  const { estado, enviar, pendente } = useAcao(
    acaoAtribuirDesignacao,
    estadoInicialOperacao,
  );
  const opcoes = opcoesDe(candidatas, atualId);

  return (
    <details
      className="border-linha rounded-2 bg-superficie border px-4 py-2"
      data-designar="trocar"
    >
      <summary className="text-corpo text-texto min-h-toque flex cursor-pointer items-center font-semibold">
        Trocar a enfermeira
      </summary>
      {opcoes.length === 0 ? (
        <div className="mt-4 mb-2">
          <SemCandidata />
        </div>
      ) : (
        <form
          onSubmit={enviar}
          noValidate
          className="mt-4 mb-2 flex flex-col gap-4"
        >
          <input type="hidden" name="familiaId" value={familiaId} />
          <input type="hidden" name="troca" value="1" />
          <EscolhaUnica
            rotulo={`Quem assume no lugar de ${atual}`}
            name="profissionalId"
            opcoes={opcoes}
          />
          {estado.campos?.profissionalId ? (
            <p className="text-apoio text-alerta" role="alert">
              {estado.campos.profissionalId}
            </p>
          ) : null}
          <CampoTexto
            rotulo="Motivo da troca"
            name="motivo"
            multilinha
            linhas={2}
            required
            descricao="Fica no histórico com o seu nome. As visitas que ainda não aconteceram passam para a nova enfermeira, e quem sai é avisada."
            erro={estado.campos?.motivo}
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
            carregando={pendente}
            rotuloCarregando="Trocando"
            className="self-start"
          >
            Confirmar a troca
          </Botao>
        </form>
      )}
    </details>
  );
}

/**
 * Oferta com aceite pelo aplicativo. Só aparece com
 * `parametro.designacao_oferta_app_ativa` ligado (falso por padrão, O-21): a
 * reunião de 10/11 mandou não usar o fluxo, não apagar.
 */
export function FormularioOferta({
  familiaId,
  candidatas,
}: {
  familiaId: string;
  candidatas: Candidata[];
}) {
  const { estado, enviar, pendente } = useAcao(
    acaoOferecerDesignacao,
    estadoInicialOperacao,
  );
  const opcoes = opcoesDe(candidatas);
  if (opcoes.length === 0) return null;

  return (
    <details className="border-linha rounded-2 bg-superficie border px-4 py-2">
      <summary className="text-corpo text-texto min-h-toque flex cursor-pointer items-center font-semibold">
        Enviar oferta pelo aplicativo
      </summary>
      <form
        onSubmit={enviar}
        noValidate
        className="mt-4 mb-2 flex flex-col gap-4"
      >
        <input type="hidden" name="familiaId" value={familiaId} />
        <EscolhaUnica
          rotulo="Quem recebe a oferta"
          name="profissionalId"
          opcoes={opcoes}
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
          carregando={pendente}
          rotuloCarregando="Enviando"
          className="self-start"
        >
          Fazer a oferta
        </Botao>
      </form>
    </details>
  );
}
