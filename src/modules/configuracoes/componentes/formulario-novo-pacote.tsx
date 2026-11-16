"use client";

import { useActionState, useState } from "react";
import { CirclePlus } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { CampoNumero } from "@/components/ui/campo-numero";
import { CampoTexto } from "@/components/ui/campo-texto";
import {
  Dialogo,
  DialogoConteudo,
  DialogoFechar,
  DialogoGatilho,
  DialogoRodape,
} from "@/components/ui/dialogo";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { criarPacoteAction, type EstadoFormulario } from "../acoes/pacotes";
import { hoje } from "./formulario-nova-versao";

const inicial: EstadoFormulario = {};

/**
 * Novo pacote com a primeira versão de preço (Revisão 1, 15/10). "Sob
 * medida" é o pacote fora do padrão (ex.: 8 dias) criado para uma
 * proposta: aparece na proposta, nunca nos planos da Isadora.
 */
export function FormularioNovoPacote() {
  const [aberto, setAberto] = useState(false);
  const [estado, acao, enviando] = useActionState(
    async (anterior: EstadoFormulario, formulario: FormData) => {
      const resultado = await criarPacoteAction(anterior, formulario);
      if (resultado.sucesso) setAberto(false);
      return resultado;
    },
    inicial,
  );

  return (
    <Dialogo open={aberto} onOpenChange={setAberto}>
      <DialogoGatilho asChild>
        <Botao
          variante="secundario"
          iconeEsquerda={<CirclePlus aria-hidden="true" className="size-4" />}
        >
          Novo pacote
        </Botao>
      </DialogoGatilho>
      <DialogoConteudo
        titulo="Novo pacote"
        descricao="O preço vira a primeira versão do pacote. A taxa de deslocamento da proposta acompanha os dias."
        rotuloFechar="Fechar sem criar"
      >
        <form action={acao} className="mt-2 flex flex-col gap-4">
          <CampoTexto
            rotulo="Nome"
            name="nome"
            placeholder="Ex.: Essencial 8 dias"
            required
          />
          <CampoNumero
            rotulo="Dias"
            name="dias"
            defaultValue="6"
            unidade="dias"
          />
          <CampoNumero
            rotulo="Horas por visita"
            name="horasPorVisita"
            defaultValue="4"
            unidade="h"
          />
          <CampoTexto
            rotulo="Preço (R$)"
            name="valor"
            inputMode="decimal"
            placeholder="Ex.: 4200,00"
            required
          />
          <CampoNumero
            rotulo="Parcelas máximas sem juros"
            name="parcelasMaxSemJuros"
            defaultValue="4"
          />
          <CampoTexto
            rotulo="Vigência inicial"
            name="vigenciaInicio"
            type="date"
            defaultValue={hoje()}
            required
          />
          <label className="text-corpo text-texto min-h-toque flex items-center gap-2">
            <input
              type="checkbox"
              name="gemelar"
              value="sim"
              className="size-5"
            />
            Gemelar
          </label>
          <label className="text-corpo text-texto min-h-toque flex items-center gap-2">
            <input
              type="checkbox"
              name="sobMedida"
              value="sim"
              defaultChecked
              className="size-5"
            />
            Sob medida: só na proposta, fora dos planos da Isadora
          </label>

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
              rotuloCarregando="Criando"
            >
              Criar pacote
            </Botao>
          </DialogoRodape>
        </form>
      </DialogoConteudo>
    </Dialogo>
  );
}
