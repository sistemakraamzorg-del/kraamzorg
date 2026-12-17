"use client";

import {podeAprovar} from "../conferencias";
import * as React from "react";
import { useActionState } from "react";
import { Copy, FileText, Send, Share2 } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type { EvolucaoDetalhe } from "@/lib/dados/tipos-evolucao";
import { acaoDevolverEvolucao } from "../acoes";
import { ROTULO_STATUS, VARIANTE_STATUS } from "../documento";
import {
  estadoInicialEvolucao,
  type EstadoAcaoEvolucao,
} from "../estado-acoes";
import type { PainelEvolucao } from "../final";
import {
  acaoAprovarEvolucaoFinal,
  acaoCompartilharEvolucao,
  acaoSalvarEvolucaoFinal,
} from "../final-acoes";

/**
 * Evolução final (reunião de 15/10): um campo de texto livre por documento
 * (puérpera para o obstetra, recém-nascido para o pediatra), o painel do
 * período ao lado só para consulta, e o botão Compartilhar relatório, que
 * copia o texto validado com o link curto. Poucos toques, botões grandes:
 * há enfermeiras que usam só o celular.
 */

interface Props {
 restrito?:boolean;
  acompanhamentoId: string;
  documento: string;
  rotulo: string;
  detalhe: EvolucaoDetalhe | null;
  texto: string;
  painel: PainelEvolucao;
  ehCoordenacao: boolean;
  /** Rota do PDF; o link só aparece depois da aprovação (PRD 9.5). */
  caminhoPdf: string;
}

function Mensagem({ estado }: { estado: EstadoAcaoEvolucao }) {
  if (estado.erro) {
    return (
      <FaixaAlerta variante="erro" titulo={estado.erro}>
        {estado.pontos?.length ? (
          <ul className="list-disc pl-5">
            {estado.pontos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : null}
      </FaixaAlerta>
    );
  }
  if (estado.sucesso) return <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />;
  return null;
}

const numero = (n: number, casas = 0) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

export function PainelDoPeriodo({ painel }: { painel: PainelEvolucao }) {
  const vazio = painel.pesos.length === 0 && painel.sinais.length === 0;
  return (
    <aside
      aria-labelledby="painel-periodo"
      className="rounded-3 border-linha bg-superficie flex flex-col gap-4 border p-4"
    >
      <div>
        <h2 id="painel-periodo" className="font-titulo text-3 text-texto font-medium">
          Para consulta
        </h2>
        <p className="text-apoio text-texto-2">
          Vem dos checklists do período. Não entra no relatório.
        </p>
      </div>
      {vazio ? (
        <p className="text-corpo text-texto-2">Nenhum peso ou sinal vital registrado no período.</p>
      ) : null}
      {painel.pesos.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-corpo text-texto font-semibold">Pesos</h3>
          <table className="text-corpo w-full">
            <tbody>
              {painel.pesos.map((p) => (
                <tr key={`${p.dia}-${p.data}`} className="border-linha border-t">
                  <th scope="row" className="text-texto-2 py-1.5 text-left font-mono font-medium">
                    D{p.dia}
                  </th>
                  <td className="text-texto py-1.5 text-right font-mono">{numero(p.pesoG)} g</td>
                </tr>
              ))}
            </tbody>
          </table>
          {painel.ganhoAbsolutoG !== null ? (
            <dl className="text-corpo grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
              <dt className="text-texto-2">Ganho absoluto</dt>
              <dd className="text-texto font-mono">{numero(painel.ganhoAbsolutoG)} g</dd>
              <dt className="text-texto-2">Ganho médio diário</dt>
              <dd className="text-texto font-mono">
                {numero(painel.ganhoMedioDiarioGDia ?? 0, 1)} g/dia
              </dd>
            </dl>
          ) : null}
          <p className="text-apoio text-texto-2">Ganho contado a partir do menor peso.</p>
        </div>
      ) : null}
      {painel.sinais.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-corpo text-texto font-semibold">Sinais vitais, menor e maior</h3>
          <dl className="text-corpo grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
            {painel.sinais.map((s) => (
              <React.Fragment key={s.rotulo}>
                <dt className="text-texto-2">{s.rotulo}</dt>
                <dd className="text-texto font-mono">
                  {numero(s.faixa.min, s.unidade === "°C" ? 1 : 0)} a{" "}
                  {numero(s.faixa.max, s.unidade === "°C" ? 1 : 0)} {s.unidade}
                </dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      ) : null}
    </aside>
  );
}

function Compartilhar({ relatorioId }: { relatorioId: string }) {
  const [pronto, definirPronto] = React.useState<{ texto: string } | null>(null);
  const [erro, definirErro] = React.useState<string | null>(null);
  const [aviso, definirAviso] = React.useState<string | null>(null);
  const [gerando, iniciar] = React.useTransition();

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      definirAviso("Texto e link copiados. Abra a conversa com o médico no WhatsApp e cole.");
    } catch {
      definirAviso("Não deu para copiar sozinho. Toque e segure no texto abaixo para copiar.");
    }
  }

  return (
    <section aria-labelledby="compartilhar-titulo" className="flex flex-col gap-3">
      <h2 id="compartilhar-titulo" className="sr-only">
        Compartilhar relatório
      </h2>
      {!pronto ? (
        <Botao
          largaTotal
          disabled={gerando}
          onClick={() =>
            iniciar(async () => {
              definirErro(null);
              const r = await acaoCompartilharEvolucao(relatorioId);
              if ("erro" in r) {
                definirErro(r.erro);
                return;
              }
              definirPronto({ texto: r.texto });
              await copiar(r.texto);
            })
          }
        >
          <Share2 className="size-[18px]" aria-hidden="true" />
          {gerando ? "Preparando o relatório..." : "Compartilhar relatório"}
        </Botao>
      ) : (
        <>
          {aviso ? (
            <p role="status" className="text-corpo text-sucesso font-semibold">
              {aviso}
            </p>
          ) : null}
          <p className="rounded-2 bg-areia-clara text-corpo text-texto p-4 break-words whitespace-pre-wrap select-all">
            {pronto.texto}
          </p>
          <div className="flex flex-col gap-2">
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <Botao
                largaTotal
                onClick={() => void navigator.share({ text: pronto.texto }).catch(() => undefined)}
              >
                <Send className="size-[18px]" aria-hidden="true" />
                Enviar pelo WhatsApp
              </Botao>
            ) : null}
            <Botao largaTotal variante="secundario" onClick={() => void copiar(pronto.texto)}>
              <Copy className="size-[18px]" aria-hidden="true" />
              Copiar de novo
            </Botao>
          </div>
          <p className="text-apoio text-texto-2">
            O sistema não envia sozinho. O link abre o PDF e vale por tempo limitado.
          </p>
        </>
      )}
      {erro ? <FaixaAlerta variante="erro" titulo={erro} /> : null}
    </section>
  );
}

function SomenteDesignada({id,children}:{id:string;children:React.ReactNode}){
  const [permitida,definir]=React.useState<boolean|null>(null);
  React.useEffect(()=>{
    let atual=true;
    podeAprovar(id).then(ok=>{if(atual)definir(ok)}).catch(()=>{if(atual)definir(false)});
    return ()=>{atual=false};
  },[id]);
  return permitida ? children : <p role="status">{permitida===null?"Conferindo permissão…":"Aprovação restrita à responsável designada com segundo fator."}</p>;
}

export function EvolucaoFinal({
 restrito=false,
  acompanhamentoId,
  documento,
  rotulo,
  detalhe,
  texto,
  painel,
  ehCoordenacao,
  caminhoPdf,
}: Props) {
  const [estado, salvar, salvando] = useActionState(
    acaoSalvarEvolucaoFinal,
    estadoInicialEvolucao,
  );
  const [estadoDevolver, devolver] = useActionState(
    acaoDevolverEvolucao,
    estadoInicialEvolucao,
  );
  const [aprovacao, definirAprovacao] = React.useState<EstadoAcaoEvolucao>({});
  const [aprovando, iniciarAprovacao] = React.useTransition();

  const status = detalhe?.status ?? "rascunho";
  const podeEditar = !detalhe || detalhe.podeEditar;
  const pronto = ["aprovado", "enviado", "erro_envio"].includes(status);
  const versao = estado.versao ?? detalhe?.versao ?? "";

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start flex flex-col gap-6">
      <section aria-labelledby="evolucao-final-titulo" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="evolucao-final-titulo" className="font-titulo text-2 text-texto font-medium">
            {rotulo}
          </h2>
          {detalhe ? (
            <Selo variante={VARIANTE_STATUS[status]}>{ROTULO_STATUS[status]}</Selo>
          ) : null}
        </div>

        {detalhe?.notaRevisao && status === "rascunho" ? (
          <FaixaAlerta variante="info" titulo="Recado da coordenação">
            {detalhe.notaRevisao}
          </FaixaAlerta>
        ) : null}
        <Mensagem estado={estado} />
        <Mensagem estado={aprovacao} />
        <Mensagem estado={estadoDevolver} />

        <form
          className="flex flex-col gap-3"
          onSubmit={(evento) => {
            evento.preventDefault();
            const quem = (evento.nativeEvent as SubmitEvent).submitter;
            const dados = new FormData(evento.currentTarget, quem);
            React.startTransition(() => salvar(dados));
          }}
        >
          <input type="hidden" name="acompanhamentoId" value={acompanhamentoId} />
          <input type="hidden" name="documento" value={documento} />
          <input type="hidden" name="versao" value={versao} />
          <label htmlFor="texto-evolucao" className="text-corpo text-texto font-semibold">
            Texto da evolução
          </label>
          <textarea
            id="texto-evolucao"
            name="texto"
            defaultValue={texto}
            readOnly={!podeEditar}
            rows={14}
            aria-describedby="texto-evolucao-ajuda"
            className="rounded-2 border-linha bg-superficie text-corpo text-texto focus-visible:border-dourado min-h-60 w-full border p-3 leading-relaxed outline-none read-only:bg-areia-clara"
          />
          <p id="texto-evolucao-ajuda" className="text-apoio text-texto-2">
            Escreva como no relatório ao médico. Deixe uma linha em branco entre os parágrafos.
          </p>
          {podeEditar ? (
            <div className="flex flex-col gap-2">
              {!ehCoordenacao && status === "rascunho" ? (
                <Botao largaTotal type="submit" name="entregar" value="1" disabled={salvando}>
                  <Send className="size-[18px]" aria-hidden="true" />
                  Salvar e entregar para aprovação
                </Botao>
              ) : null}
              <Botao largaTotal variante="secundario" type="submit" disabled={salvando}>
                Salvar
              </Botao>
            </div>
          ) : null}
        </form>

        {detalhe?.podeAprovar ? (
          <div className="flex flex-col gap-3">
<Permissao restrito={restrito} key={detalhe.id+":"+detalhe.versao} id={detalhe.id}>            <Botao
              largaTotal
              disabled={aprovando}
              onClick={() =>
                iniciarAprovacao(async () =>
                  definirAprovacao(await acaoAprovarEvolucaoFinal(detalhe.id, detalhe.versao)),
                )
              }
            >
              Aprovar
            </Botao>
</Permissao>            <form action={devolver} className="flex flex-col gap-2">
              <input type="hidden" name="relatorioId" value={detalhe.id} />
              <label htmlFor="motivo-devolver" className="text-corpo text-texto font-semibold">
                Recado para a enfermeira, se for devolver
              </label>
              <textarea
                id="motivo-devolver"
                name="motivo"
                rows={3}
                className="rounded-2 border-linha bg-superficie text-corpo w-full border p-3"
              />
              <Botao variante="secundario" type="submit">
                Devolver com o recado
              </Botao>
            </form>
          </div>
        ) : null}

        {status === "em_revisao" && !restrito && !ehCoordenacao ? (
          <p className="text-corpo text-texto-2">
            Entregue para a aprovação da coordenação. Quando ela aprovar, o
            documento aparece como aprovado na sua lista e o botão Compartilhar
            relatório aparece aqui. Com o aviso do aparelho ligado, você também
            recebe um aviso.
          </p>
        ) : null}

        {detalhe && !pronto ? (
          <p className="text-apoio text-texto-2">
            O PDF é gerado só depois da aprovação da coordenação.
          </p>
        ) : null}

        {detalhe && pronto && !restrito ? <Compartilhar relatorioId={detalhe.id} /> : null}

        {detalhe && pronto ? (
          <a
            href={caminhoPdf}
            target="_blank"
            rel="noopener noreferrer"
            className="text-corpo text-texto min-h-toque inline-flex items-center gap-2 font-semibold underline decoration-1 underline-offset-4"
          >
            <FileText className="size-[18px]" aria-hidden="true" />
            Ver o PDF
          </a>
        ) : null}
      </section>

      <PainelDoPeriodo painel={painel} />
    </div>
  );
}
function Permissao({restrito,id,children}:{restrito:boolean;id:string;children:React.ReactNode}){
 return restrito?<SomenteDesignada id={id}>{children}</SomenteDesignada>:children;
}
