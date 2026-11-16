"use client";

import * as React from "react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type {
  ClausulaDoPedido,
  ClausulasDoPedido,
} from "@/lib/dados/tipos-contrato";
import { acaoAlterarClausula } from "../acoes";
import type { EstadoAcaoPedido } from "../estado-acoes";

/**
 * Cláusulas do contrato na revisão do pedido (0065, Auditoria 2 item 9):
 * a diretoria troca o texto de uma cláusula só para este contrato, sem
 * mudar o modelo. O comercial vê o que vai sair; a troca pede a diretoria
 * também na aprovação. Depois de gerado o contrato, nada muda aqui.
 */
export function BlocoClausulas({
  familiaId,
  clausulas,
}: {
  familiaId: string;
  clausulas: ClausulasDoPedido;
}) {
  const editar = clausulas.editavel && clausulas.podeAlterar;
  const trocadas = clausulas.clausulas.filter((c) => c.textoAlterado !== null);

  return (
    <section className="rounded-3 bg-superficie shadow-1 flex flex-col gap-4 p-5 lg:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-3 text-texto font-semibold">
          Cláusulas deste contrato
        </h2>
        <p className="text-apoio text-texto-2">
          {editar
            ? "Para um caso fora do padrão, troque o texto de uma cláusula só neste contrato. O modelo continua igual para os outros. Os campos entre chaves, como {total} ou {dias_extenso}, o sistema preenche."
            : "Só a diretoria troca o texto de uma cláusula. Se este caso pede uma condição diferente, chame a diretoria para abrir o pedido."}
        </p>
        <p className="text-apoio text-texto-2">
          {trocadas.length === 0
            ? "Nenhuma cláusula trocada: o contrato sai igual ao modelo."
            : `${trocadas.length === 1 ? "Uma cláusula trocada" : `${trocadas.length} cláusulas trocadas`} neste contrato. Com cláusula trocada, só a diretoria aprova o pedido.`}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {clausulas.clausulas.map((c) => (
          <li key={c.titulo}>
            <Clausula
              familiaId={familiaId}
              contratoId={clausulas.contratoId}
              clausula={c}
              editar={editar}
              maxCaracteres={clausulas.maxCaracteres}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Clausula({
  familiaId,
  contratoId,
  clausula,
  editar,
  maxCaracteres,
}: {
  familiaId: string;
  contratoId: string;
  clausula: ClausulaDoPedido;
  editar: boolean;
  maxCaracteres: number;
}) {
  const [estado, salvar, salvando] = React.useActionState<
    EstadoAcaoPedido,
    FormData
  >(acaoAlterarClausula, {});
  const trocada = clausula.textoAlterado !== null;
  const texto = clausula.textoAlterado ?? clausula.textoModelo;

  return (
    <details className="rounded-2 border-linha group border">
      <summary className="min-h-toque text-corpo text-texto flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 font-medium">
        {clausula.titulo}
        {trocada ? (
          <Selo variante="destaque">Trocada neste contrato</Selo>
        ) : null}
      </summary>
      <div className="flex flex-col gap-3 px-4 pt-1 pb-4">
        {editar ? (
          <form action={salvar} className="flex flex-col gap-3">
            <input type="hidden" name="familiaId" value={familiaId} />
            <input type="hidden" name="contratoId" value={contratoId} />
            <input type="hidden" name="titulo" value={clausula.titulo} />
            <CampoTexto
              key={texto}
              rotulo="Texto da cláusula neste contrato"
              name="texto"
              multilinha
              linhas={8}
              maxLength={maxCaracteres || undefined}
              defaultValue={texto}
              descricao={
                clausula.comValores
                  ? "Deixe uma linha em branco entre os parágrafos. O quadro de valores (pacote, desconto, taxa, total e forma) continua saindo do pedido."
                  : "Deixe uma linha em branco entre os parágrafos."
              }
            />
            <CampoTexto
              rotulo="Motivo da mudança"
              name="motivo"
              maxLength={200}
              descricao="Fica registrado no histórico, sem aparecer para a família."
            />
            {estado.erro ? (
              <FaixaAlerta variante="erro" titulo="A cláusula não foi salva">
                {estado.erro}
              </FaixaAlerta>
            ) : null}
            {estado.sucesso ? (
              <FaixaAlerta variante="sucesso" titulo="Cláusula salva">
                {estado.sucesso}
              </FaixaAlerta>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Botao type="submit" variante="secundario" carregando={salvando}>
                Salvar só neste contrato
              </Botao>
              {trocada ? (
                <Botao
                  type="submit"
                  name="voltar"
                  value="1"
                  variante="fantasma"
                  disabled={salvando}
                >
                  Voltar ao texto do modelo
                </Botao>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="text-corpo text-texto whitespace-pre-line">{texto}</p>
        )}
      </div>
    </details>
  );
}
