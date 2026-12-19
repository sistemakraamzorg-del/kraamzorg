"use client";

import * as React from "react";
import { FiltroPilula } from "@/components/blocos/filtro-pilula";
import { Botao } from "@/components/ui/botao";
import { Dialogo, DialogoConteudo } from "@/components/ui/dialogo";
import {
  buscaComPeriodo,
  OPCOES_PERIODO,
  rotuloIntervalo,
  validarPersonalizado,
  type Periodo,
} from "@/lib/periodo";

/**
 * Barra de período das telas de métricas (ficha da Prisma de 19/12, seção 1).
 * Cada opção é um link que troca `?periodo=` na URL: o servidor recalcula e o
 * link pode ser compartilhado. "Personalizado" abre a folha inferior no
 * celular (diálogo no computador) com 2 datas nativas. Logo abaixo, a linha
 * que explica o intervalo e o período comparado. Vai no `lateral` do
 * `CabecalhoTela`: no computador fica na linha do título, à direita; no
 * celular ocupa uma linha inteira e rola de lado.
 */
export function BarraPeriodo({
  caminho,
  periodo,
  busca = {},
  hoje,
}: {
  caminho: string;
  periodo: Periodo;
  /** Os outros parâmetros da tela (aba, filtro), preservados em cada link. */
  busca?: Record<string, string | string[] | undefined>;
  /** Hoje em Brasília (AAAA-MM-DD), vindo do servidor. */
  hoje: string;
}) {
  const [aberto, setAberto] = React.useState(false);
  const [de, setDe] = React.useState(
    periodo.chave === "personalizado" ? periodo.desde : "",
  );
  const [ate, setAte] = React.useState(
    periodo.chave === "personalizado" ? periodo.ate : hoje,
  );
  const nav = React.useRef<HTMLDivElement>(null);
  const erro = de && ate ? validarPersonalizado(de, ate, hoje) : null;

  // A pílula ativa entra na área visível no celular, sem rolar a página.
  React.useEffect(() => {
    nav.current
      ?.querySelector<HTMLElement>("[aria-current=page]")
      ?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [periodo.chave]);

  const outros = Object.fromEntries(
    Object.entries(busca).filter(
      ([k]) => k !== "periodo" && k !== "de" && k !== "ate",
    ),
  );

  return (
    <div
      data-barra-periodo
      className="flex w-full max-w-full min-w-0 flex-col gap-1 lg:w-auto lg:items-end"
    >
      <div ref={nav} className="w-full max-w-full min-w-0 lg:w-auto">
        <FiltroPilula
          rotulo="Período"
          aparencia="abas"
          className="w-full lg:w-fit lg:flex-wrap lg:justify-end"
          itens={OPCOES_PERIODO.map((o) =>
            o.chave === "personalizado"
              ? {
                  rotulo: o.rotulo,
                  ativo: periodo.chave === "personalizado",
                  aoEscolher: () => setAberto(true),
                }
              : {
                  rotulo: o.rotulo,
                  ativo: periodo.chave === o.chave,
                  href: `${caminho}?${buscaComPeriodo(busca, { chave: o.chave })}`,
                },
          )}
        />
      </div>
      <p className="text-apoio text-tinta-50">
        <span className="font-mono">{rotuloIntervalo(periodo)}</span>
      </p>
      {periodo.erro ? (
        <p role="alert" className="text-apoio text-alerta-texto">
          {periodo.erro}
        </p>
      ) : null}
      <Dialogo open={aberto} onOpenChange={setAberto}>
        <DialogoConteudo
          titulo="Período personalizado"
          rotuloFechar="Fechar o período personalizado"
        >
          <form method="get" action={caminho} className="mt-4 flex flex-col gap-4">
            {Object.entries(outros).flatMap(([k, v]) =>
              v === undefined
                ? []
                : (Array.isArray(v) ? v : [v]).map((item) => (
                    <input key={`${k}-${item}`} type="hidden" name={k} value={item} />
                  )),
            )}
            <input type="hidden" name="periodo" value="personalizado" />
            <div className="grid grid-cols-2 gap-3">
              <label className="text-apoio text-texto flex flex-col gap-1 font-semibold">
                De
                <input
                  type="date"
                  name="de"
                  required
                  max={hoje}
                  value={de}
                  onChange={(e) => setDe(e.target.value)}
                  className="min-h-toque rounded-2 border-fio-2 bg-superficie text-corpo border px-3 font-mono font-normal"
                />
              </label>
              <label className="text-apoio text-texto flex flex-col gap-1 font-semibold">
                Até
                <input
                  type="date"
                  name="ate"
                  required
                  max={hoje}
                  value={ate}
                  onChange={(e) => setAte(e.target.value)}
                  className="min-h-toque rounded-2 border-fio-2 bg-superficie text-corpo border px-3 font-mono font-normal"
                />
              </label>
            </div>
            {erro ? (
              <p role="alert" className="text-apoio text-alerta-texto">
                {erro}
              </p>
            ) : null}
            <Botao type="submit" disabled={!de || !ate || !!erro}>
              Aplicar
            </Botao>
          </form>
        </DialogoConteudo>
      </Dialogo>
    </div>
  );
}
