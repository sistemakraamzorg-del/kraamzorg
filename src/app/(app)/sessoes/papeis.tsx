"use client";

import { useActionState, useState } from "react";
import { UserCog } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import {
  Dialogo,
  DialogoConteudo,
  DialogoFechar,
  DialogoGatilho,
} from "@/components/ui/dialogo";
import { EscolhaMultipla } from "@/components/ui/escolha-multipla";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import {
  descreverPapeis,
  PAPEIS,
  PAPEIS_COM_MFA,
  ROTULO_PAPEL,
  type Papel,
} from "@/lib/auth/papeis";
import { definirPapeis, type EstadoPapeis } from "./acoes";

const inicial: EstadoPapeis = {};

/**
 * "Alterar papéis" de uma pessoa que já entrou (Revisão 1, item 9). Os
 * acessos se somam: enfermeira e coordenação vê tudo pela coordenação.
 * Sem nenhum papel, a folha avisa antes de salvar.
 */
export function AlterarPapeis({
  usuarioId,
  nome,
  papeis,
}: {
  usuarioId: string;
  nome: string;
  papeis: Papel[];
}) {
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<string[]>(papeis);
  const [estado, acao, enviando] = useActionState(
    async (anterior: EstadoPapeis, formulario: FormData) => {
      const resultado = await definirPapeis(anterior, formulario);
      if (resultado.sucesso) setAberto(false);
      return resultado;
    },
    inicial,
  );

  return (
    <div className="flex flex-col items-start gap-2">
      <Dialogo
        open={aberto}
        onOpenChange={(abrir) => {
          if (abrir) setMarcados(papeis);
          setAberto(abrir);
        }}
      >
        <DialogoGatilho asChild>
          <Botao
            variante="secundario"
            tamanho="compacto"
            iconeEsquerda={
              <UserCog
                aria-hidden="true"
                className="size-4"
                strokeWidth={1.75}
              />
            }
          >
            Alterar papéis
            <span className="sr-only"> de {nome}</span>
          </Botao>
        </DialogoGatilho>
        <DialogoConteudo
          titulo={`Papéis de ${nome}`}
          descricao="Uma pessoa pode ter mais de um papel, e os acessos se somam. A enfermeira só vê as famílias designadas a ela; coordenação e diretoria veem todas."
          rotuloFechar="Fechar sem salvar"
        >
          <form action={acao} className="mt-6 flex flex-col gap-4">
            <input type="hidden" name="usuarioId" value={usuarioId} />
            <EscolhaMultipla
              rotulo="Papéis"
              descricao={`${descreverPapeis(PAPEIS_COM_MFA)} entram sempre com o código do aplicativo.`}
              name="papeis"
              valores={marcados}
              onMudar={setMarcados}
              opcoes={PAPEIS.map((papel) => ({
                valor: papel,
                rotulo: ROTULO_PAPEL[papel],
              }))}
            />
            {marcados.length === 0 ? (
              <FaixaAlerta variante="prioritario" titulo="Sem nenhum papel">
                A pessoa continua entrando no sistema, mas não vê nada até
                ganhar um papel de novo.
              </FaixaAlerta>
            ) : null}
            {estado.erro ? (
              <FaixaAlerta variante="erro" titulo={estado.erro} />
            ) : null}
            <Botao
              type="submit"
              largaTotal
              carregando={enviando}
              rotuloCarregando="Salvando"
            >
              Salvar papéis
            </Botao>
            <DialogoFechar asChild>
              <Botao variante="fantasma" largaTotal>
                Manter como está
              </Botao>
            </DialogoFechar>
          </form>
        </DialogoConteudo>
      </Dialogo>
      {estado.sucesso ? (
        <p role="status" className="text-apoio text-sucesso">
          {estado.sucesso}
        </p>
      ) : null}
    </div>
  );
}
