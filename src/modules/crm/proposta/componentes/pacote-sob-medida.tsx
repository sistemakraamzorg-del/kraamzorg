"use client";

import { useActionState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Botao } from "@/components/ui/botao";
import { CampoNumero } from "@/components/ui/campo-numero";
import { CampoTexto } from "@/components/ui/campo-texto";
import {
  Dialogo,
  DialogoConteudo,
  DialogoFechar,
  DialogoRodape,
} from "@/components/ui/dialogo";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type { PacoteProposta } from "@/lib/dados/tipos-venda";
import {
  criarPacoteAction,
  type EstadoFormulario,
} from "@/modules/configuracoes/acoes/pacotes";
import { hoje } from "@/modules/configuracoes/componentes/formulario-nova-versao";

const inicial: EstadoFormulario = {};

/**
 * Pacote sob medida (duração fora do padrão) criado de dentro da proposta,
 * pela mesma ação de Configurações (criarPacoteAction). Só nome, dias e
 * preço: as horas por visita e as parcelas seguem o pacote que já está na
 * proposta (`base`); sem pacote nenhum para seguir, os dois campos aparecem.
 * O pacote nasce do tipo da família (gemelar ou não), senão não entraria na
 * lista dela, e vale a partir de hoje.
 */
export function PacoteSobMedida({
  aberto,
  aoMudarAberto,
  gemelar,
  base,
  aoCriar,
  gatilho,
}: {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  gemelar: boolean;
  base: PacoteProposta | null;
  /** Recebe o id do pacote criado, para a proposta marcá-lo. */
  aoCriar: (pacoteId: string) => void;
  /** O botão que abriu: o foco volta para ele quando o diálogo fecha. */
  gatilho: RefObject<HTMLButtonElement | null>;
}) {
  const roteador = useRouter();
  const [estado, acao, enviando] = useActionState(
    async (anterior: EstadoFormulario, formulario: FormData) => {
      const resultado = await criarPacoteAction(anterior, formulario);
      if (resultado.pacoteId) {
        aoCriar(resultado.pacoteId);
        aoMudarAberto(false);
        // A lista de pacotes vem do servidor; o que já foi escolhido na
        // proposta e ainda não foi salvo continua na tela.
        roteador.refresh();
      }
      return resultado;
    },
    inicial,
  );

  return (
    <Dialogo open={aberto} onOpenChange={aoMudarAberto}>
      <DialogoConteudo
        titulo="Pacote sob medida"
        descricao={
          base
            ? `Para uma duração fora do padrão. As horas por visita e as parcelas seguem o pacote ${base.nome}, e a taxa de deslocamento acompanha os dias.`
            : "Para uma duração fora do padrão. A taxa de deslocamento acompanha os dias."
        }
        rotuloFechar="Fechar sem criar"
        onCloseAutoFocus={(evento) => {
          evento.preventDefault();
          gatilho.current?.focus();
        }}
      >
        <form action={acao} className="mt-2 flex flex-col gap-4">
          <input type="hidden" name="sobMedida" value="sim" />
          <input type="hidden" name="vigenciaInicio" value={hoje()} />
          {gemelar ? <input type="hidden" name="gemelar" value="sim" /> : null}
          <CampoTexto
            rotulo="Nome"
            name="nome"
            placeholder="Ex.: Essencial 8 dias"
            required
          />
          <CampoNumero rotulo="Dias" name="dias" unidade="dias" required />
          <CampoTexto
            rotulo="Preço (R$)"
            name="valor"
            inputMode="decimal"
            placeholder="Ex.: 4200,00"
            required
          />
          {base ? (
            <>
              <input
                type="hidden"
                name="horasPorVisita"
                value={base.horasPorVisita}
              />
              <input
                type="hidden"
                name="parcelasMaxSemJuros"
                value={base.parcelasMaxSemJuros}
              />
            </>
          ) : (
            <>
              <CampoNumero
                rotulo="Horas por visita"
                name="horasPorVisita"
                unidade="h"
                required
              />
              <CampoNumero
                rotulo="Parcelas máximas sem juros"
                name="parcelasMaxSemJuros"
                required
              />
            </>
          )}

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
