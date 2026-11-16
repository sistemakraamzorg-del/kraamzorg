"use client";

import * as React from "react";
import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2 } from "lucide-react";
import { AbasPilula } from "@/components/ui/abas-pilula";
import { Botao } from "@/components/ui/botao";
import { CampoSelecao } from "@/components/ui/campo-selecao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type { EstadoFormulario } from "@/modules/configuracoes/acoes/comum";
import { salvarColunasPipelineAction } from "../acoes-colunas";
import {
  aparaNomes,
  criarColuna,
  moverColuna,
  moverEstagio,
  normalizarColunas,
  removerColuna,
  renomearColuna,
  rotuloColuna,
  rotuloDoEstagio,
  separarEstagio,
  UNIVERSO_P1,
  UNIVERSO_P2,
  validarColunas,
  validarNomeColuna,
} from "../colunas";
import type { ColunaConfig, EstagioColuna, UniversoColunas } from "../colunas";

const inicial: EstadoFormulario = {};

/** Valor do seletor de coluna que tira a etapa do grupo e a deixa numa coluna só dela. */
const COLUNA_PROPRIA = "propria";

/**
 * Os dois editores de colunas das Configurações (R6, ação 10, e R6c): o
 * quadro de entrada (pipeline 1) e o de venda e pré-atendimento (pipeline 2).
 * Os dois ficam montados e só um aparece, para a edição que ainda não foi
 * salva não se perder ao trocar de quadro.
 */
export function EditoresColunasPipeline({
  entrada,
  venda,
  rotuloMax,
}: {
  entrada: ColunaConfig[];
  venda: ColunaConfig[];
  rotuloMax: number | null;
}) {
  const [quadro, definirQuadro] = useState<"1" | "2">("2");
  return (
    <div className="flex flex-col gap-4">
      <AbasPilula
        rotulo="Quadro das colunas"
        ativa={quadro}
        aoEscolher={(v) => definirQuadro(v === "1" ? "1" : "2")}
        larga="celular"
        abas={[
          { valor: "1", rotulo: "1 · Entrada e qualificação" },
          { valor: "2", rotulo: "2 · Venda e pré-atendimento" },
        ]}
      />
      <div hidden={quadro !== "2"}>
        <EditorColunasPipeline
          universo={UNIVERSO_P2}
          colunas={venda}
          rotuloMax={rotuloMax}
        />
      </div>
      <div hidden={quadro !== "1"}>
        <EditorColunasPipeline
          universo={UNIVERSO_P1}
          colunas={entrada}
          rotuloMax={rotuloMax}
        />
      </div>
    </div>
  );
}

/**
 * Editor das colunas de um quadro: a diretoria cria coluna nova, renomeia,
 * junta e separa etapas, remove, sobe, desce, esconde e volta ao padrão. Nada
 * vale antes de Salvar. Só mexe na exibição: as etapas e as regras de passagem
 * ficam como estão, e toda etapa fica em exatamente uma coluna, então
 * nenhuma família some do quadro (PRD 7.2 [v4.8, R6c]).
 */
export function EditorColunasPipeline({
  universo,
  colunas: iniciais,
  rotuloMax,
}: {
  universo: UniversoColunas;
  colunas: ColunaConfig[];
  rotuloMax: number | null;
}) {
  const [colunas, definirColunas] = useState(iniciais);
  const [estado, acao, enviando] = useActionState(
    salvarColunasPipelineAction,
    inicial,
  );
  const [nomeNova, definirNomeNova] = useState("");
  const [escolhidas, definirEscolhidas] = useState<EstagioColuna[]>([]);
  const padrao = normalizarColunas(universo.padrao, universo);
  // o que vai para o banco: nomes sem espaço nas pontas
  const paraSalvar = aparaNomes(colunas);
  const mudou = JSON.stringify(paraSalvar) !== JSON.stringify(iniciais);
  const noPadrao = JSON.stringify(paraSalvar) === JSON.stringify(padrao);
  const problema = validarColunas(paraSalvar, universo, rotuloMax);
  const nomeNovaLimpo = nomeNova.trim();
  const problemaNome = nomeNovaLimpo
    ? validarNomeColuna(nomeNovaLimpo, rotuloMax)
    : null;
  const opcoesColuna = colunas.map((c, i) => ({
    valor: String(i),
    rotulo: rotuloColuna(c),
  }));

  function criar() {
    if (!nomeNovaLimpo || escolhidas.length === 0 || problemaNome) return;
    definirColunas((c) => criarColuna(c, universo, nomeNovaLimpo, escolhidas));
    definirNomeNova("");
    definirEscolhidas([]);
  }

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="pipeline" value={universo.pipeline} />
      <input type="hidden" name="colunas" value={JSON.stringify(paraSalvar)} />
      <p className="text-apoio text-texto-2">
        {universo.pipeline === 1
          ? "Aqui você organiza as colunas do quadro Entrada e qualificação. "
          : "Aqui você organiza as colunas do quadro Venda e pré-atendimento. "}
        A ordem vale também para a Lista e a Tabela. Toda etapa fica em uma
        coluna só, então nenhuma família some: para juntar etapas, escolha a
        coluna delas; para separar, escolha &quot;Uma coluna só dela&quot;.
        Remover uma coluna não apaga etapa nenhuma: cada etapa volta numa coluna
        própria. Uma coluna escondida só some do quadro enquanto estiver vazia.
        Etapa nova de verdade, com regras de passagem, pede ajuda do
        desenvolvimento.
      </p>

      <ol className="flex flex-col gap-2.5" aria-label="Colunas do quadro">
        {colunas.map((coluna, i) => {
          const nome = rotuloColuna(coluna);
          const grupo = coluna.estagios.length > 1;
          return (
            <li
              key={coluna.estagios[0]}
              className={`border-linha bg-branco rounded-2 flex flex-col gap-3 border p-3 ${
                coluna.visivel ? "" : "bg-creme-2"
              }`}
            >
              <div className="flex flex-wrap items-end gap-2">
                <span className="text-tinta-50 min-h-toque-campo flex w-6 flex-none items-center justify-end font-mono text-[11px]">
                  {i + 1}
                </span>
                <CampoTexto
                  rotulo={
                    <span className="flex flex-wrap items-center gap-1.5">
                      Nome da coluna {i + 1}
                      {coluna.visivel ? null : (
                        <Selo variante="neutro">Escondida</Selo>
                      )}
                    </span>
                  }
                  containerClassName="min-w-0 flex-1 basis-48"
                  value={coluna.rotulo ?? ""}
                  placeholder={rotuloDoEstagio(coluna.estagios[0]!)}
                  maxLength={rotuloMax ?? undefined}
                  autoComplete="off"
                  onChange={(e) =>
                    definirColunas((c) => renomearColuna(c, i, e.target.value))
                  }
                />
                <div className="flex flex-none items-center gap-1">
                  <Botao
                    type="button"
                    variante="icone"
                    aria-label={`Subir a coluna ${nome}`}
                    disabled={i === 0}
                    onClick={() => definirColunas((c) => moverColuna(c, i, -1))}
                    iconeEsquerda={
                      <ArrowUp aria-hidden="true" className="size-4" />
                    }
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
                  <Botao
                    type="button"
                    variante="icone"
                    aria-label={`Remover a coluna ${nome}`}
                    // coluna de uma etapa só e sem nome próprio: remover não mudaria nada
                    disabled={
                      JSON.stringify(removerColuna(colunas, universo, i)) ===
                      JSON.stringify(colunas)
                    }
                    onClick={() =>
                      definirColunas((c) => removerColuna(c, universo, i))
                    }
                    iconeEsquerda={
                      <Trash2 aria-hidden="true" className="size-4" />
                    }
                  />
                </div>
              </div>

              <ul
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                aria-label={`Etapas da coluna ${nome}`}
              >
                {coluna.estagios.map((estagio) => (
                  <li key={estagio}>
                    <CampoSelecao
                      rotulo={`Etapa ${rotuloDoEstagio(estagio)}, na coluna`}
                      name={`coluna-da-etapa-${estagio}`}
                      value={String(i)}
                      opcoes={
                        grupo
                          ? [
                              ...opcoesColuna,
                              {
                                valor: COLUNA_PROPRIA,
                                rotulo: "Uma coluna só dela",
                              },
                            ]
                          : opcoesColuna
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        definirColunas((c) =>
                          v === COLUNA_PROPRIA
                            ? separarEstagio(c, universo, estagio)
                            : moverEstagio(c, universo, estagio, Number(v)),
                        );
                      }}
                    />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>

      <fieldset className="border-linha bg-areia-clara rounded-2 flex flex-col gap-3 border p-3">
        <legend className="px-1 text-[13px] font-semibold">Nova coluna</legend>
        <CampoTexto
          rotulo="Nome da nova coluna"
          value={nomeNova}
          maxLength={rotuloMax ?? undefined}
          autoComplete="off"
          erro={problemaNome}
          onChange={(e) => definirNomeNova(e.target.value)}
        />
        <div className="flex flex-col gap-1">
          <p className="text-apoio text-texto-2">
            Etapas que ela junta (elas saem da coluna onde estão hoje)
          </p>
          <ul className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
            {universo.ordem.map((estagio) => {
              const onde = colunas.find((c) => c.estagios.includes(estagio));
              return (
                <li key={estagio}>
                  <label className="min-h-toque flex cursor-pointer items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      className="size-4 flex-none"
                      checked={escolhidas.includes(estagio)}
                      onChange={(e) =>
                        definirEscolhidas((atual) =>
                          e.target.checked
                            ? [...atual, estagio]
                            : atual.filter((x) => x !== estagio),
                        )
                      }
                    />
                    <span>
                      {rotuloDoEstagio(estagio)}
                      {onde ? (
                        <span className="text-apoio text-texto-2">
                          {" "}
                          (hoje em {rotuloColuna(onde)})
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <Botao
            type="button"
            variante="secundario"
            disabled={
              !nomeNovaLimpo || escolhidas.length === 0 || !!problemaNome
            }
            onClick={criar}
          >
            Criar coluna
          </Botao>
        </div>
      </fieldset>

      {problema ? <FaixaAlerta variante="erro" titulo={problema} /> : null}
      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo={estado.erro} />
      ) : null}
      {estado.sucesso && !mudou ? (
        <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Botao
          type="submit"
          disabled={!mudou || !!problema}
          carregando={enviando}
          rotuloCarregando="Salvando"
        >
          Salvar as colunas
        </Botao>
        <Botao
          type="button"
          variante="secundario"
          disabled={noPadrao}
          onClick={() => definirColunas(padrao)}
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
