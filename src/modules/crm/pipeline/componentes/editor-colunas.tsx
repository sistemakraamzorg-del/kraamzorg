"use client";

import * as React from "react";
import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type { EstadoFormulario } from "@/modules/configuracoes/acoes/comum";
import { salvarColunasPipelineAction } from "../acoes-colunas";
import {
  COLUNAS_P2_PADRAO,
  moverColuna,
  normalizarColunasP2,
  rotuloColuna,
} from "../colunas";
import type { ColunaConfig } from "../colunas";
import { ROTULO_ESTAGIO_P2 } from "../estagios";

const inicial: EstadoFormulario = {};

/**
 * Editor das colunas do quadro "Venda e pré-atendimento" (R6, ação 10): a
 * diretoria sobe, desce e esconde coluna e volta ao padrão. Nada vale antes
 * de Salvar. Só mexe na exibição; os estágios e as regras de passagem ficam
 * como estão (PRD 7.2 [v4.8]).
 */
export function EditorColunasPipeline({
  colunas: iniciais,
}: {
  colunas: ColunaConfig[];
}) {
  const [colunas, definirColunas] = useState(iniciais);
  const [estado, acao, enviando] = useActionState(
    salvarColunasPipelineAction,
    inicial,
  );
  const mudou = JSON.stringify(colunas) !== JSON.stringify(iniciais);
  const noPadrao =
    JSON.stringify(colunas) ===
    JSON.stringify(normalizarColunasP2(COLUNAS_P2_PADRAO));

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="colunas" value={JSON.stringify(colunas)} />
      <p className="text-apoio text-texto-2">
        A ordem daqui é a ordem das colunas no quadro Venda e pré-atendimento,
        e também da Lista e da Tabela. Uma coluna escondida só some do quadro
        enquanto estiver vazia: se houver família nela, ela continua
        aparecendo, para ninguém sumir de vista.
      </p>

      <ol className="flex flex-col gap-2" aria-label="Colunas do quadro">
        {colunas.map((coluna, i) => {
          const nome = rotuloColuna(coluna);
          return (
            <li
              key={coluna.estagios[0]}
              className={`border-linha bg-branco rounded-2 flex flex-wrap items-center gap-2 border p-2.5 ${
                coluna.visivel ? "" : "bg-creme-2"
              }`}
            >
              <span className="text-tinta-50 w-6 flex-none text-right font-mono text-[11px]">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold">
                  {nome}
                  {coluna.visivel ? null : (
                    <Selo variante="neutro">Escondida</Selo>
                  )}
                </p>
                {coluna.estagios.length > 1 ? (
                  <p className="text-apoio text-texto-2">
                    Junta as etapas{" "}
                    {coluna.estagios
                      .map((e) => ROTULO_ESTAGIO_P2[e])
                      .join(", ")}
                    .
                  </p>
                ) : null}
              </div>
              <div className="flex flex-none items-center gap-1">
                <Botao
                  type="button"
                  variante="icone"
                  aria-label={`Subir a coluna ${nome}`}
                  disabled={i === 0}
                  onClick={() => definirColunas((c) => moverColuna(c, i, -1))}
                  iconeEsquerda={<ArrowUp aria-hidden="true" className="size-4" />}
                />
                <Botao
                  type="button"
                  variante="icone"
                  aria-label={`Descer a coluna ${nome}`}
                  disabled={i === colunas.length - 1}
                  onClick={() => definirColunas((c) => moverColuna(c, i, 1))}
                  iconeEsquerda={
                    <ArrowDown aria-hidden="true" className="size-4" />
                  }
                />
                <Botao
                  type="button"
                  variante="icone"
                  aria-pressed={!coluna.visivel}
                  aria-label={
                    coluna.visivel
                      ? `Esconder a coluna ${nome}`
                      : `Mostrar a coluna ${nome}`
                  }
                  onClick={() =>
                    definirColunas((c) =>
                      c.map((x, j) =>
                        j === i ? { ...x, visivel: !x.visivel } : x,
                      ),
                    )
                  }
                  iconeEsquerda={
                    coluna.visivel ? (
                      <Eye aria-hidden="true" className="size-4" />
                    ) : (
                      <EyeOff aria-hidden="true" className="size-4" />
                    )
                  }
                />
              </div>
            </li>
          );
        })}
      </ol>

      {estado.erro ? <FaixaAlerta variante="erro" titulo={estado.erro} /> : null}
      {estado.sucesso && !mudou ? (
        <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Botao
          type="submit"
          disabled={!mudou}
          carregando={enviando}
          rotuloCarregando="Salvando"
        >
          Salvar a ordem
        </Botao>
        <Botao
          type="button"
          variante="secundario"
          disabled={noPadrao}
          onClick={() => definirColunas(normalizarColunasP2(COLUNAS_P2_PADRAO))}
        >
          Voltar ao padrão
        </Botao>
        {mudou ? (
          <span className="text-apoio text-texto-2" role="status">
            Há mudanças que ainda não foram salvas.
          </span>
        ) : null}
      </div>
    </form>
  );
}
