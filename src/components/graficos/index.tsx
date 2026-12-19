"use client";

import * as React from "react";
import { formatarMoeda } from "@/lib/formatacao";
import { formatarMoedaCurta, formatarPct } from "@/lib/gestao/formato";
import { cn } from "@/lib/utils";
import {
  TRANSICAO_DESTAQUE,
  useInteracaoGrafico,
  useSeriesOcultas,
} from "./interacao";

/**
 * Gráficos do painel [v4.6]. Direção: institucional e legível. Cor sólida do
 * tema, linhas de grade finas, número escrito no dado, comparação ao lado e
 * dica ao passar o mouse (ou focar com o teclado). SVG e HTML puros, sem
 * biblioteca. Cada gráfico leva um rótulo acessível com os números.
 */

export type TomGrafico =
  | "dourado"
  | "sucesso"
  | "aviso"
  | "marinho"
  | "sensivel"
  | "areia"
  | "alerta"
  | "azul"
  | "lavanda";

const COR: Record<TomGrafico, string> = {
  dourado: "var(--dourado-vivo)",
  sucesso: "var(--sucesso-vivo)",
  aviso: "var(--aviso-vivo)",
  marinho: "var(--marinho)",
  sensivel: "var(--sensivel)",
  areia: "var(--areia)",
  alerta: "var(--alerta-vivo)",
  azul: "var(--azul-vivo)",
  lavanda: "var(--lavanda-vivo)",
};

/**
 * Como o valor é escrito. Texto simples (e não função) para poder vir de
 * componente de servidor. "moeda" espera centavos; "percentual" espera 0 a 100.
 */
export type FormatoValor = "numero" | "moeda" | "percentual";

function escrever(formato: FormatoValor, v: number, curto = false): string {
  if (formato === "moeda")
    return curto ? formatarMoedaCurta(v) : formatarMoeda(v);
  if (formato === "percentual") return formatarPct(v);
  // Número no jeito brasileiro: 17,1 e 1.250 (nunca 17.1 nem 1250).
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v);
}

/**
 * Dica que aparece ao passar o mouse ou ao focar o elemento. Fora disso ela
 * não existe na página (`hidden`, e não só transparente): invisível, mas com
 * largura, ela empurrava a página para o lado no celular. Quando aparece,
 * quebra a linha antes de passar da largura da tela.
 */
function Dica({
  children,
  visivel,
}: {
  children: React.ReactNode;
  visivel: boolean;
}) {
  return (
    <span
      role="status"
      className={cn(
        "bg-marinho text-texto-inverso text-apoio rounded-2 shadow-2 pointer-events-none absolute -top-2 left-1/2 z-10 w-max max-w-[min(18rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-full px-2.5 py-1.5 text-center transition-[opacity,display] transition-discrete duration-140 starting:opacity-0",
        visivel ? "block" : "hidden",
      )}
    >
      {children}
    </span>
  );
}

/**
 * Legenda clicável (ficha de métricas, seção 3): cada item esconde ou mostra
 * a série. Série oculta: quadradinho vazado e texto `tinta-50`, sem riscado.
 * A última visível não se esconde.
 */
export function LegendaSeries({
  itens,
  ocultas,
  alternar,
  travada,
  className,
}: {
  itens: { rotulo: string; cor: string }[];
  ocultas: ReadonlySet<number>;
  alternar: (i: number) => void;
  travada: (i: number) => boolean;
  className?: string;
}) {
  return (
    <ul className={cn("text-apoio flex flex-wrap gap-x-2 gap-y-1", className)}>
      {itens.map((l, k) => {
        const oculta = ocultas.has(k);
        const preso = travada(k);
        return (
          <li key={l.rotulo}>
            <button
              type="button"
              aria-pressed={!oculta}
              aria-disabled={preso || undefined}
              onClick={() => (preso ? undefined : alternar(k))}
              className={cn(
                "min-h-toque rounded-2 inline-flex items-center gap-2 px-1.5 lg:min-h-8",
                oculta ? "text-tinta-50" : "text-texto-2",
                preso && "cursor-default",
              )}
            >
              <span
                aria-hidden="true"
                className="rounded-pilula size-2.5 shrink-0"
                style={
                  oculta
                    ? { boxShadow: `inset 0 0 0 1.5px ${l.cor}` }
                    : { background: l.cor }
                }
              />
              {l.rotulo}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Linha pequena com área suave, para os cartões de resumo. Com `rotulos`, a
 * dica segue o ponto mais próximo no eixo X (mouse, toque e setas), com a
 * linha-guia vertical de 1 px.
 */
export function Sparkline({
  valores,
  tom = "dourado",
  rotulo,
  className,
  rotulos,
  formato = "numero",
}: {
  valores: number[];
  tom?: TomGrafico;
  rotulo: string;
  className?: string;
  /** Data ou período de cada ponto ("12/12/2026"); liga a dica. */
  rotulos?: string[];
  formato?: FormatoValor;
}) {
  const id = `spark-${React.useId().replace(/:/g, "")}`;
  const w = 120;
  const h = 36;
  const pontos = valores.length > 1 ? valores : [0, 0];
  const max = Math.max(...pontos, 1);
  const passo = w / (pontos.length - 1);
  const y = (v: number) => h - 3 - (v / max) * (h - 8);
  const linha = pontos
    .map(
      (v, i) =>
        `${i === 0 ? "M" : "L"}${(i * passo).toFixed(1)} ${y(v).toFixed(1)}`,
    )
    .join(" ");
  const area = `${linha} L${w} ${h} L0 ${h} Z`;
  const ultimo = pontos[pontos.length - 1] ?? 0;
  const interativo = !!rotulos && valores.length > 1;
  const { ativo, setAtivo, raiz } = useInteracaoGrafico(
    interativo ? valores.length : 0,
  );
  const perto = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (valores.length - 1));
    setAtivo(Math.min(Math.max(i, 0), valores.length - 1));
  };
  const svg = (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={rotulo}
      className={`grafico-revelar ${className ?? "h-9 w-full"}`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={COR[tom]} stopOpacity="0.22" />
          <stop offset="100%" stopColor={COR[tom]} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path
        d={linha}
        fill="none"
        stroke={COR[tom]}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={ativo !== null ? ativo * passo : w}
        cy={y(ativo !== null ? pontos[ativo]! : ultimo)}
        r="2.4"
        fill={COR[tom]}
      />
    </svg>
  );
  if (!interativo) return svg;
  const pct = ativo !== null ? (ativo / (valores.length - 1)) * 100 : 0;
  return (
    <div
      {...raiz}
      className="relative outline-none focus-visible:shadow-[var(--anel-hoje)]"
      onPointerMove={(e) => (e.pointerType === "mouse" ? perto(e) : undefined)}
      onPointerLeave={(e) =>
        e.pointerType === "mouse" ? setAtivo(null) : undefined
      }
      onPointerDown={(e) => (e.pointerType === "mouse" ? undefined : perto(e))}
    >
      {svg}
      {ativo !== null ? (
        <>
          <span
            aria-hidden="true"
            className="bg-marinho-14 pointer-events-none absolute inset-y-0 w-px"
            style={{ left: `${pct}%` }}
          />
          <span
            className="absolute top-0"
            style={{ left: `${Math.min(Math.max(pct, 15), 85)}%` }}
          >
            <Dica visivel>
              <span className="font-mono">{rotulos![ativo]}</span>
              {`: ${escrever(formato, valores[ativo]!)}`}
            </Dica>
          </span>
        </>
      ) : null}
    </div>
  );
}

export interface ItemBarra {
  rotulo: string;
  /** Identidade da barra quando o rótulo pode repetir (ex.: o id da pessoa). */
  chave?: string;
  valor: number;
  tom?: TomGrafico;
  /** Texto à direita da barra (ex.: "23" ou "61%"). */
  nota?: string;
  /** Texto da dica ao passar o mouse (padrão: "rótulo: valor"). */
  dica?: string;
}

/** Barras horizontais de cor sólida, com valor escrito e dica. */
export function BarrasHorizontais({
  itens,
  rotulo,
  larguraRotulo = "7.5rem",
  formato = "numero",
}: {
  itens: ItemBarra[];
  rotulo: string;
  larguraRotulo?: string;
  formato?: FormatoValor;
}) {
  const max = Math.max(...itens.map((i) => i.valor), 1);
  const total = itens.reduce((a, i) => a + i.valor, 0);
  const { ativo, raiz, item, opacidade } = useInteracaoGrafico(itens.length);
  return (
    <ul
      {...raiz}
      aria-label={`${rotulo}: ${itens.map((i) => `${i.rotulo} ${escrever(formato, i.valor)}`).join(", ")}`}
      className="rounded-2 flex flex-col gap-2.5 outline-none focus-visible:shadow-[var(--anel-hoje)]"
    >
      {itens.map((i, k) => {
        const pct = total > 0 ? Math.round((i.valor / total) * 100) : 0;
        return (
          <li
            key={i.chave ?? i.rotulo}
            {...item(k)}
            className={cn("relative grid items-center gap-3", TRANSICAO_DESTAQUE)}
            style={{
              gridTemplateColumns: `${larguraRotulo} 1fr auto`,
              opacity: opacidade(k),
            }}
          >
            <span className="text-apoio text-texto-2 truncate text-right">
              {i.rotulo}
            </span>
            <span className="bg-areia-clara rounded-pilula h-4 overflow-hidden">
              <span
                className="grafico-largura rounded-pilula block h-full"
                style={{
                  width: `${Math.max((i.valor / max) * 100, i.valor > 0 ? 3 : 0)}%`,
                  background: COR[i.tom ?? "dourado"],
                  animationDelay: `${k * 50}ms`,
                }}
              />
            </span>
            <span className="text-apoio text-texto min-w-10 text-right font-mono whitespace-nowrap tabular-nums">
              {i.nota ?? escrever(formato, i.valor, true)}
            </span>
            <Dica visivel={ativo === k}>
              {i.dica ??
                `${i.rotulo}: ${escrever(formato, i.valor)} (${pct}% do total)`}
            </Dica>
          </li>
        );
      })}
    </ul>
  );
}

export interface ItemColuna {
  rotulo: string;
  /** Identidade da coluna quando o rótulo pode repetir. */
  chave?: string;
  valor: number;
  /** Segunda série opcional (ex.: "viraram contrato"). */
  valor2?: number;
  /** Texto no topo da coluna no lugar do valor (ex.: "sem amostra"). */
  valorTexto?: string;
  /** Texto da dica; uma lista vira uma linha por item. */
  dica?: string | string[];
}

/** Colunas verticais com grade, valor no topo e dica; `valor2` desenha um par. */
export function Colunas({
  itens,
  rotulo,
  altura = 140,
  tom = "dourado",
  tom2 = "sucesso",
  referencia,
  tomReferencia = "alerta",
  formato = "numero",
  legenda,
  maxValoresNoTopo = Infinity,
}: {
  itens: ItemColuna[];
  rotulo: string;
  altura?: number;
  tom?: TomGrafico;
  tom2?: TomGrafico;
  /** Linha de comparação (ex.: limite de ocupação), no mesmo eixo dos valores. */
  referencia?: { valor: number; rotulo: string };
  tomReferencia?: TomGrafico;
  formato?: FormatoValor;
  /** Nome de cada série, na ordem (série única ou par). */
  legenda?: string[];
  /** Acima disso o valor some do topo das colunas (fica na dica). */
  maxValoresNoTopo?: number;
}) {
  const { ocultas, alternar, travada } = useSeriesOcultas(2);
  const ver1 = !ocultas.has(0);
  const ver2 = !ocultas.has(1);
  const { ativo, raiz, item, opacidade } = useInteracaoGrafico(itens.length);
  const max = Math.max(
    ...itens.flatMap((i) => [ver1 ? i.valor : 0, ver2 ? (i.valor2 ?? 0) : 0]),
    referencia?.valor ?? 0,
    1,
  );
  const dupla = itens.some((i) => i.valor2 !== undefined);
  const escreve = itens.length * (dupla ? 2 : 1) <= maxValoresNoTopo;
  const w = (v: number) => escrever(formato, v);
  return (
    <div>
      <div
        {...raiz}
        role="group"
        aria-label={`${rotulo}: ${itens.map((i) => `${i.rotulo} ${w(i.valor)}${i.valor2 !== undefined ? ` e ${w(i.valor2)}` : ""}`).join(", ")}`}
        className="rounded-2 outline-none focus-visible:shadow-[var(--anel-hoje)]"
      >
        <div className="relative mt-6" style={{ height: altura }}>
          {[0, 0.5, 1].map((f) => (
            <span
              key={f}
              aria-hidden="true"
              className="border-linha absolute inset-x-0 border-t border-dashed"
              style={{ bottom: `${f * 100}%` }}
            />
          ))}
          {referencia ? (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 z-[1] border-t-2 border-dotted"
              style={{
                bottom: `${(referencia.valor / max) * 100}%`,
                borderColor: COR[tomReferencia],
              }}
            >
              <span
                className="text-texto-inverso text-apoio rounded-pilula absolute -top-6 right-0 px-2 py-0.5"
                style={{ background: COR[tomReferencia] }}
              >
                {referencia.rotulo}
                {formato === "numero"
                  ? ""
                  : `: ${escrever(formato, referencia.valor, true)}`}
              </span>
            </span>
          ) : null}
          <div className="absolute inset-0 flex items-end gap-3">
            {itens.map((i, k) => (
              <div
                key={i.chave ?? i.rotulo}
                {...item(k)}
                className={cn(
                  "relative flex h-full flex-1 items-end justify-center gap-1",
                  TRANSICAO_DESTAQUE,
                )}
                style={{ opacity: opacidade(k) }}
              >
                {ver1 ? (
                  <span
                    className="grafico-altura rounded-t-1 relative w-full max-w-8"
                    style={{
                      height: `${(Math.max(i.valor, 0) / max) * 100}%`,
                      background: COR[tom],
                      animationDelay: `${k * 50}ms`,
                    }}
                  >
                    {(escreve && !dupla) || i.valorTexto ? (
                      <span
                        className={
                          i.valorTexto
                            ? "text-apoio max-sm:text-mini text-texto-2 absolute bottom-full left-1/2 w-min -translate-x-1/2 pb-1 text-center leading-tight"
                            : `text-apoio text-texto absolute -top-5 left-1/2 -translate-x-1/2 font-mono whitespace-nowrap tabular-nums ${dupla ? "max-sm:hidden" : ""}`
                        }
                      >
                        {i.valorTexto ?? escrever(formato, i.valor, true)}
                      </span>
                    ) : null}
                  </span>
                ) : null}
                {dupla && ver2 ? (
                  <span
                    className="grafico-altura rounded-t-1 relative w-full max-w-8"
                    style={{
                      height: `${(Math.max(i.valor2 ?? 0, 0) / max) * 100}%`,
                      background: COR[tom2],
                      animationDelay: `${k * 50}ms`,
                    }}
                  ></span>
                ) : null}
                <Dica visivel={ativo === k}>
                  {Array.isArray(i.dica) ? (
                    <span className="flex flex-col">
                      {i.dica.map((l) => (
                        <span key={l}>{l}</span>
                      ))}
                    </span>
                  ) : (
                    (i.dica ??
                    `${i.rotulo}: ${w(i.valor)}${dupla ? ` e ${w(i.valor2 ?? 0)}` : ""}`)
                  )}
                </Dica>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-2 flex gap-3">
          {itens.map((i) => (
            <span
              key={i.chave ?? i.rotulo}
              className="text-apoio text-texto-3 flex-1 text-center"
            >
              {i.rotulo}
              {dupla ? (
                <span className="text-texto mt-1 flex flex-col items-center gap-0.5 font-mono tabular-nums">
                  {ver1 ? (
                    <span className="inline-flex items-center gap-1">
                      <span
                        aria-hidden="true"
                        className="rounded-pilula size-2"
                        style={{ background: COR[tom] }}
                      />
                      {escrever(formato, i.valor, true)}
                    </span>
                  ) : null}
                  {ver2 ? (
                    <span className="inline-flex items-center gap-1">
                      <span
                        aria-hidden="true"
                        className="rounded-pilula size-2"
                        style={{ background: COR[tom2] }}
                      />
                      {escrever(formato, i.valor2 ?? 0, true)}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </span>
          ))}
        </div>
      </div>
      {legenda && legenda.length > 0 ? (
        dupla && legenda.length > 1 ? (
          <LegendaSeries
            className="mt-3"
            itens={legenda.map((l, k) => ({
              rotulo: l,
              cor: COR[k === 0 ? tom : tom2],
            }))}
            ocultas={ocultas}
            alternar={alternar}
            travada={travada}
          />
        ) : (
          <ul className="text-apoio text-texto-2 mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {legenda.map((l, k) => (
              <li key={l} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="rounded-pilula size-2.5"
                  style={{ background: COR[k === 0 ? tom : tom2] }}
                />
                {l}
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}

export interface FatiaRosca {
  rotulo: string;
  valor: number;
  tom: TomGrafico;
}

/**
 * Rosca (ou pizza, com `espessura` grande), número no centro e legenda com
 * percentual. A fatia ativa (hover, toque ou setas) engrossa e as outras caem
 * para .4; cada item da legenda esconde ou mostra a fatia.
 */
export function Rosca({
  fatias,
  centro,
  rotulo,
  espessura = 14,
  formato = "numero",
}: {
  fatias: FatiaRosca[];
  centro: { valor: string; legenda: string };
  rotulo: string;
  /** 14 = rosca; 44 = pizza cheia. */
  espessura?: number;
  formato?: FormatoValor;
}) {
  const { ocultas, alternar, travada } = useSeriesOcultas(fatias.length);
  const { ativo, raiz, item, opacidade } = useInteracaoGrafico(fatias.length);
  const valor = (i: number) => (ocultas.has(i) ? 0 : fatias[i]!.valor);
  const total = Math.max(
    fatias.reduce((a, _, i) => a + valor(i), 0),
    1,
  );
  const r = espessura >= 40 ? 24 : 42;
  const c = 2 * Math.PI * r;
  const inicios = fatias.map((_, i) =>
    fatias.slice(0, i).reduce((a, __, j) => a + (valor(j) / total) * c, 0),
  );
  const pizza = espessura >= 40;
  const pct = (i: number) => Math.round((valor(i) / total) * 100);
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg
        {...raiz}
        viewBox="0 0 120 120"
        role="img"
        aria-label={`${rotulo}: ${fatias.map((f) => `${f.rotulo} ${escrever(formato, f.valor)}`).join(", ")}`}
        className="rounded-pilula size-36 shrink-0 outline-none focus-visible:shadow-[var(--anel-hoje)]"
      >
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="var(--areia-clara)"
          strokeWidth={espessura}
        />
        {fatias.map((f, i) => {
          if (ocultas.has(i)) return null;
          const tam = (f.valor / total) * c;
          return (
            <circle
              key={f.rotulo}
              {...item(i)}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke={COR[f.tom]}
              strokeWidth={ativo === i ? espessura + 3 : espessura}
              strokeDasharray={`${Math.max(tam - 1.5, 0)} ${c - Math.max(tam - 1.5, 0)}`}
              strokeDashoffset={-inicios[i]!}
              transform="rotate(-90 60 60)"
              className="grafico-arco"
              style={
                {
                  transition:
                    "stroke-width var(--dur-rapida) var(--curva-estado), opacity var(--dur-rapida) var(--curva-estado)",
                  opacity: opacidade(i),
                  "--circunferencia": c,
                  animationDelay: `${i * 80}ms`,
                } as React.CSSProperties
              }
            >
              <title>{`${f.rotulo}: ${escrever(formato, f.valor)} (${pct(i)}%)`}</title>
            </circle>
          );
        })}
        {pizza ? null : (
          <>
            <text
              x="60"
              y="58"
              textAnchor="middle"
              className="fill-[var(--texto)]"
              style={{ fontSize: 22, fontFamily: "var(--font-titulo)" }}
            >
              {ativo !== null
                ? escrever(formato, fatias[ativo]!.valor, true)
                : centro.valor}
            </text>
            <text
              x="60"
              y="74"
              textAnchor="middle"
              className="fill-[var(--texto-3)]"
              style={{ fontSize: 8 }}
            >
              {ativo !== null ? fatias[ativo]!.rotulo : centro.legenda}
            </text>
          </>
        )}
      </svg>
      <ul className="flex min-w-0 flex-1 flex-col gap-0.5">
        {fatias.map((f, i) => {
          const oculta = ocultas.has(i);
          const preso = travada(i);
          return (
            <li key={f.rotulo}>
              <button
                type="button"
                aria-pressed={!oculta}
                aria-disabled={preso || undefined}
                onClick={() => (preso ? undefined : alternar(i))}
                onPointerEnter={item(i).onPointerEnter}
                onPointerLeave={item(i).onPointerLeave}
                className={cn(
                  "text-apoio min-h-toque rounded-2 flex w-full items-center gap-2 px-1 text-left lg:min-h-8",
                  oculta ? "text-tinta-50" : "text-texto-2",
                  TRANSICAO_DESTAQUE,
                  preso && "cursor-default",
                )}
                style={{ opacity: oculta ? 1 : opacidade(i) }}
              >
                <span
                  aria-hidden="true"
                  className="rounded-pilula size-2.5 shrink-0"
                  style={
                    oculta
                      ? { boxShadow: `inset 0 0 0 1.5px ${COR[f.tom]}` }
                      : { background: COR[f.tom] }
                  }
                />
                <span className="min-w-0 break-words">{f.rotulo}</span>
                <span
                  className={cn(
                    "ml-auto font-mono whitespace-nowrap tabular-nums",
                    oculta ? "text-tinta-50" : "text-texto",
                  )}
                >
                  {escrever(formato, f.valor)}{" "}
                  {oculta ? null : (
                    <span className="text-texto-3">{pct(i)}%</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
