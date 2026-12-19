"use client";

import * as React from "react";
import { useActionState } from "react";
import { UserPlus } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import {
  Dialogo,
  DialogoConteudo,
  DialogoFechar,
  DialogoGatilho,
  DialogoRodape,
} from "@/components/ui/dialogo";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { CampoSelecao } from "./campo-selecao";
import { acaoCriarLead } from "../acoes";
import { estadoInicialPipeline } from "../estado-acoes";
import {
  ORIGEM_OUTRO_MAXIMO,
  ORIGENS_LEAD_FORMULARIO,
  PAPEIS_PESSOA,
  ROTULO_ORIGEM_LEAD,
  ROTULO_PAPEL_PESSOA,
  type OrigemLead,
} from "../estagios";

/**
 * Cadastro manual de lead pelo comercial (P15 item 4): família, pessoa e
 * oportunidade com origem. A oportunidade nasce em Novo, no pipeline de
 * entrada; a semana gestacional e a cidade se ajustam depois, na ficha.
 */
export function FormularioLead({
  conversaId,
  telefoneInicial,
  nomeContatoInicial,
}: {
  /** Conversa sem família (respostas Camila 18/12): o botão vira "Criar lead" e a conversa fica ligada. */
  conversaId?: string;
  telefoneInicial?: string;
  nomeContatoInicial?: string;
} = {}) {
  const rotulo = conversaId ? "Criar lead" : "Cadastrar família";
  const [aberto, definirAberto] = React.useState(false);
  // [v4.8] D-26: "Outro" abre a caixa de texto livre.
  const [origem, definirOrigem] = React.useState<OrigemLead>("desconhecida");
  const [estado, acao, enviando] = useActionState(
    async (_anterior: typeof estadoInicialPipeline, formulario: FormData) => {
      const resultado = await acaoCriarLead(estadoInicialPipeline, formulario);
      if (resultado.sucesso) {
        definirAberto(false);
        definirOrigem("desconhecida");
      }
      return resultado;
    },
    estadoInicialPipeline,
  );

  return (
    <Dialogo open={aberto} onOpenChange={definirAberto}>
      <DialogoGatilho asChild>
        <Botao
          variante="secundario"
          tamanho="compacto"
          iconeEsquerda={<UserPlus aria-hidden="true" className="size-4" />}
        >
          {rotulo}
        </Botao>
      </DialogoGatilho>
      <DialogoConteudo
        titulo={rotulo}
        descricao="Família, contato e origem. A oportunidade nasce em Novo."
        rotuloFechar="Fechar sem cadastrar"
      >
        <form action={acao} className="flex flex-col gap-4">
          {conversaId ? (
            <input type="hidden" name="conversaId" value={conversaId} />
          ) : null}
          <CampoTexto rotulo="Nome da família" name="nomeFamilia" required />
          <CampoTexto
            rotulo="Nome do contato"
            name="nomeContato"
            defaultValue={nomeContatoInicial}
            required
            descricao="Se for a paciente, escreva o nome completo: é ele que aparece nas listas."
          />
          <CampoSelecao
            rotulo="Quem é o contato"
            name="papelContato"
            defaultValue="mae"
            opcoes={PAPEIS_PESSOA.map((papel) => ({
              valor: papel,
              rotulo: ROTULO_PAPEL_PESSOA[papel],
            }))}
          />
          <CampoTexto
            rotulo="Telefone do contato"
            name="telefoneE164"
            type="tel"
            defaultValue={telefoneInicial}
            placeholder="(11) 90000-0000"
            descricao="Com DDD, por exemplo (11) 90000-0000."
            required
          />
          <CampoTexto
            rotulo="DPP"
            name="dpp"
            type="date"
            opcional
            descricao="Data provável do parto, se a família já sabe."
          />
          <CampoTexto rotulo="Bairro" name="bairro" opcional />
          <CampoTexto
            rotulo="Cidade"
            name="cidadeInformada"
            opcional
            descricao="Como a família escreveu; a cidade cadastrada se resolve depois."
          />
          <CampoSelecao
            rotulo="Origem"
            name="origem"
            value={origem}
            onChange={(evento) =>
              definirOrigem(evento.target.value as OrigemLead)
            }
            opcoes={ORIGENS_LEAD_FORMULARIO.map((opcao) => ({
              valor: opcao,
              rotulo: ROTULO_ORIGEM_LEAD[opcao],
            }))}
          />
          {origem === "outro" ? (
            <CampoTexto
              rotulo="Qual foi a origem"
              name="origemOutro"
              maxLength={ORIGEM_OUTRO_MAXIMO}
              opcional
              descricao="Escreva com as palavras da família, por exemplo uma palestra ou um grupo."
            />
          ) : null}
          {estado.erro ? (
            <FaixaAlerta variante="erro" titulo={estado.erro} />
          ) : null}
          <DialogoRodape>
            <DialogoFechar asChild>
              <Botao variante="secundario">Cancelar</Botao>
            </DialogoFechar>
            <Botao
              type="submit"
              carregando={enviando}
              rotuloCarregando="Cadastrando"
            >
              Cadastrar
            </Botao>
          </DialogoRodape>
        </form>
      </DialogoConteudo>
    </Dialogo>
  );
}
