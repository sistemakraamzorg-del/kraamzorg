import { CircleCheck, Wallet } from "lucide-react";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type { PagamentoEquipe } from "@/lib/dados/tipos-gestao";
import { formatarData, formatarMoeda } from "@/lib/formatacao";
import { TituloSecao } from "@/modules/operacao/comum/titulo-secao";
import {
  fraseAReceber,
  fraseDoCalculo,
  TEXTO_AGUARDANDO,
  TEXTOS_PAGAMENTOS as T,
} from "./textos";

function Linha({ p }: { p: PagamentoEquipe }) {
  // Sem valor da hora o total ainda não existe: a frase explica, sem "R$ 0".
  const semValor = p.motivoBloqueio === "sem_valor_hora";
  return (
    <li className="rounded-2 bg-superficie flex flex-col gap-1 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {semValor ? null : (
          <span className="text-3 text-texto font-mono font-medium tabular-nums">
            {formatarMoeda(p.totalCentavos)}
          </span>
        )}
        {p.status === "pago" ? (
          <Selo variante="sucesso">Pago</Selo>
        ) : p.status === "liberado" ? (
          <Selo variante="destaque">Liberado</Selo>
        ) : (
          <Selo variante="neutro">Aguardando</Selo>
        )}
      </div>
      <p className="text-apoio text-texto-2">
        {fraseDoCalculo(p)}
        {p.pagoEm ? `. Pago em ${formatarData(p.pagoEm) ?? p.pagoEm}.` : null}
      </p>
      {p.motivoBloqueio ? (
        <p className="text-apoio text-texto-2">
          {TEXTO_AGUARDANDO[p.motivoBloqueio]}
        </p>
      ) : null}
    </li>
  );
}

/**
 * Pagamentos da enfermeira que logou (P46, `api.meus_pagamentos`): o que há a
 * receber (liberado ou aguardando) e o que já foi pago. O nome da família não
 * vem do banco e não aparece. `null` é a leitura que falhou (sem sinal ou
 * banco fora): a tela diz isso em frase, sem derrubar o portal.
 */
export function MeusPagamentos({
  pagamentos,
}: {
  pagamentos: readonly PagamentoEquipe[] | null;
}) {
  if (!pagamentos) {
    return (
      <FaixaAlerta variante="erro" titulo={T.erroTitulo}>
        {T.erroTexto}
      </FaixaAlerta>
    );
  }
  if (pagamentos.length === 0) {
    return (
      <EstadoVazio
        nivelTitulo="h2"
        titulo={T.vazioTitulo}
        texto={T.vazioTexto}
      />
    );
  }
  const aReceber = pagamentos.filter((p) => p.status !== "pago");
  const recebidos = pagamentos
    .filter((p) => p.status === "pago")
    .sort((a, b) => (b.pagoEm ?? "").localeCompare(a.pagoEm ?? ""));

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="pg-a-receber" className="flex flex-col gap-3">
        <TituloSecao
          id="pg-a-receber"
          icone={<Wallet />}
          tom="dourado"
          titulo={T.aReceber}
        />
        <div className="rounded-3 bg-dourado-claro flex flex-col gap-2 p-3">
          <p className="text-apoio text-texto px-2 pt-1">
            {aReceber.length === 0 ? T.nadaAReceber : fraseAReceber(aReceber)}
          </p>
          {aReceber.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {aReceber.map((p) => (
                <Linha key={p.id} p={p} />
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="pg-recebido" className="flex flex-col gap-3">
        <TituloSecao
          id="pg-recebido"
          icone={<CircleCheck />}
          tom="salvia"
          titulo={T.recebido}
        />
        <div className="rounded-3 bg-salvia-clara flex flex-col gap-2 p-3">
          {recebidos.length === 0 ? (
            <p className="text-apoio text-texto px-2 py-1">{T.nadaRecebido}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {recebidos.map((p) => (
                <Linha key={p.id} p={p} />
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="text-apoio text-texto-2">{T.privacidade}</p>
    </div>
  );
}
