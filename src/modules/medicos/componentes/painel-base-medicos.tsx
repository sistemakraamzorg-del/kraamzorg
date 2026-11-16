"use client";

import { ExternalLink, UserPlus } from "lucide-react";
import * as React from "react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { TileIcone } from "@/components/ui/tile-icone";
import type {
  MedicoBase,
  ResultadoBuscaMedicos,
} from "@/lib/dados/tipos-relacao";
import { CampoSelecao } from "@/modules/configuracoes/componentes/campo-selecao";
import { estadoInicialRelacao } from "@/modules/relacao/frases";
import {
  ROTULO_CLASSIFICACAO_MEDICO,
  ROTULO_ESPECIALIDADE,
} from "@/modules/relacao/rotulos";
import { useFormularioSemReset } from "@/modules/relacao/usar-formulario";
import { acaoSalvarMedico } from "../acoes";
import { linkConferencia } from "../conferencia";
import { BuscaMedicos } from "./busca-medicos";

const UFS =
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
    " ",
  );

function FormularioMedico({
  medico,
  conferencia,
  aoFechar,
}: {
  medico: MedicoBase | null;
  conferencia: ResultadoBuscaMedicos["conferencia"];
  aoFechar: () => void;
}) {
  const [estado, acao, salvando] = useFormularioSemReset(
    acaoSalvarMedico,
    estadoInicialRelacao,
  );
  const guia = linkConferencia(conferencia, "SP");
  return (
    <form
      onSubmit={acao}
      className="rounded-3 bg-superficie shadow-1 flex flex-col gap-4 p-5 lg:p-6"
      aria-labelledby="titulo-form-medico"
    >
      <div className="flex items-start gap-3">
        <TileIcone tom="argila" forma="quadrado" tamanho="p">
          <UserPlus />
        </TileIcone>
        <h3
          id="titulo-form-medico"
          className="font-titulo text-2 text-texto font-medium"
        >
          {medico ? "Editar médico da base" : "Cadastrar médico na base"}
        </h3>
      </div>
      <input type="hidden" name="medicoId" value={medico?.medicoId ?? ""} />
      <CampoTexto
        rotulo="Nome completo"
        name="nome"
        required
        maxLength={120}
        defaultValue={medico?.nome}
        descricao="Nome e sobrenome, como aparece no conselho."
      />
      <div className="tablet:grid-cols-2 grid gap-4">
        <CampoSelecao
          rotulo="Especialidade"
          name="especialidade"
          defaultValue={medico?.especialidade ?? "obstetra"}
          opcoes={Object.entries(ROTULO_ESPECIALIDADE).map(
            ([valor, rotulo]) => ({ valor, rotulo }),
          )}
        />
        <CampoSelecao
          rotulo="Classificação"
          name="classificacao"
          defaultValue={medico?.classificacao ?? "assistente"}
          descricao="Parceiro tem relacionamento com a Kraamzorg e aparece em Parceiros médicos. Assistente acompanha famílias."
          opcoes={Object.entries(ROTULO_CLASSIFICACAO_MEDICO).map(
            ([valor, rotulo]) => ({ valor, rotulo }),
          )}
        />
      </div>
      <div className="tablet:grid-cols-[minmax(0,1fr)_10rem] grid gap-4">
        <CampoTexto
          rotulo="CRM"
          name="crm"
          inputMode="numeric"
          maxLength={8}
          opcional
          defaultValue={medico?.crm ?? ""}
          descricao="Só os números. Com o CRM, a UF também é obrigatória."
        />
        <CampoSelecao
          rotulo="UF do CRM"
          name="crmUf"
          opcional
          opcaoVazia="Sem CRM"
          defaultValue={medico?.crmUf ?? ""}
          opcoes={UFS.map((uf) => ({ valor: uf, rotulo: uf }))}
        />
      </div>
      {guia ? (
        <p className="text-apoio text-texto-2">
          Para conferir o nome e o CRM, abra o{" "}
          <a
            href={guia.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-texto inline-flex items-center gap-1 underline underline-offset-4"
          >
            Guia Médico do CREMESP
            <ExternalLink aria-hidden="true" className="size-3.5" />
            <span className="sr-only">(abre em outra aba)</span>
          </a>
          . O sistema não consulta o site; a conferência é da equipe.
        </p>
      ) : null}
      <CampoTexto
        rotulo="Hospital ou consultório"
        name="hospital"
        maxLength={120}
        opcional
        defaultValue={medico?.hospital ?? ""}
      />
      <div className="tablet:grid-cols-2 grid gap-4">
        <CampoTexto
          rotulo="Telefone"
          name="telefone"
          inputMode="tel"
          opcional
          defaultValue={medico?.telefoneE164 ?? ""}
          descricao="Com o DDD."
        />
        <CampoTexto
          rotulo="E-mail"
          name="email"
          type="email"
          opcional
          defaultValue={medico?.email ?? ""}
        />
      </div>
      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo="O médico não foi salvo">
          {estado.erro}
        </FaixaAlerta>
      ) : null}
      {estado.sucesso ? (
        <FaixaAlerta variante="sucesso" titulo={estado.sucesso}>
          Ele já aparece na busca e pode ser escolhido nas famílias.
        </FaixaAlerta>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Botao type="submit" carregando={salvando} rotuloCarregando="Salvando">
          Salvar médico
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoFechar}>
          Fechar
        </Botao>
      </div>
    </form>
  );
}

/**
 * Base única de médicos (Auditoria 2, itens 45 a 47): procurar antes de
 * cadastrar, para não duplicar; editar CRM e classificação de quem já está.
 */
export function PainelBaseMedicos({
  inicial,
}: {
  inicial: ResultadoBuscaMedicos;
}) {
  const [editando, definirEditando] = React.useState<
    MedicoBase | "novo" | null
  >(null);
  const formulario = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (editando) formulario.current?.scrollIntoView({ block: "start" });
  }, [editando]);

  return (
    <div className="flex flex-col gap-6">
      <BuscaMedicos
        idCampo="busca-base-medicos"
        inicial={inicial}
        comFiltro
        rotuloAcao="Editar"
        aoEscolher={definirEditando}
        aoNaoAchar={
          <Botao
            type="button"
            variante="secundario"
            tamanho="compacto"
            className="self-start"
            onClick={() => definirEditando("novo")}
          >
            Não achou? Cadastrar este médico
          </Botao>
        }
      />
      <div ref={formulario}>
        {editando ? (
          <FormularioMedico
            key={editando === "novo" ? "novo" : editando.medicoId}
            medico={editando === "novo" ? null : editando}
            conferencia={inicial.conferencia}
            aoFechar={() => definirEditando(null)}
          />
        ) : (
          <Botao
            type="button"
            variante="secundario"
            onClick={() => definirEditando("novo")}
          >
            Cadastrar médico na base
          </Botao>
        )}
      </div>
    </div>
  );
}
