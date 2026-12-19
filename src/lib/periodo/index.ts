import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";

/**
 * Período das telas de métricas (ficha da Prisma de 19/12, seção 1): a barra
 * de período troca `?periodo=` (ou `?periodo=personalizado&de=&ate=`) na URL,
 * o componente de servidor resolve aqui o intervalo e o período anterior
 * equivalente, e as consultas filtram pelos dois. Datas de calendário
 * (AAAA-MM-DD) no fuso de Brasília, pontas inclusivas.
 */

export type ChavePeriodo =
  | "7d"
  | "30d"
  | "90d"
  | "mes"
  | "mes-anterior"
  | "ano"
  | "personalizado";

export interface Intervalo {
  desde: string;
  ate: string;
}

export interface Periodo extends Intervalo {
  chave: ChavePeriodo;
  anterior: Intervalo;
  /** Frase do erro do personalizado inválido (a tela volta ao padrão). */
  erro?: string;
}

// Tipo (não interface) para caber em Record<string, ...> ao repassar a busca à BarraPeriodo.
export type BuscaPeriodo = {
  periodo?: string | string[];
  de?: string | string[];
  ate?: string | string[];
};

/** As 7 opções, sempre nesta ordem (ficha, seção 1). */
export const OPCOES_PERIODO: { chave: ChavePeriodo; rotulo: string }[] = [
  { chave: "7d", rotulo: "7 dias" },
  { chave: "30d", rotulo: "30 dias" },
  { chave: "90d", rotulo: "90 dias" },
  { chave: "mes", rotulo: "Este mês" },
  { chave: "mes-anterior", rotulo: "Mês passado" },
  { chave: "ano", rotulo: "Este ano" },
  { chave: "personalizado", rotulo: "Personalizado" },
];

// ponytail: teto técnico do personalizado vindo da ficha da Prisma (1 ano),
// para a consulta não varrer a base inteira; vira parâmetro se a Kraamzorg pedir outro.
export const MAXIMO_DIAS_PERSONALIZADO = 366;

export const ERRO_ORDEM_DATAS =
  "A data final precisa ser depois da inicial e até hoje.";
export const ERRO_PERIODO_LONGO = "Escolha até 1 ano.";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DIA_MS = 86_400_000;

const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const somarDias = (d: string, n: number) => iso(ms(d) + n * DIA_MS);
const dois = (n: number) => String(n).padStart(2, "0");
const ultimoDia = (ano: number, mes: number) =>
  new Date(Date.UTC(ano, mes, 0)).getUTCDate();

function dataValida(d: string | undefined): d is string {
  return !!d && DATA.test(d) && iso(ms(d)) === d;
}

function primeiro(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Dias do intervalo, contando as duas pontas. */
export function diasDoIntervalo(p: Intervalo): number {
  return Math.round((ms(p.ate) - ms(p.desde)) / DIA_MS) + 1;
}

/** O intervalo do mesmo tamanho logo antes. */
export function intervaloAnterior(p: Intervalo): Intervalo {
  const dias = diasDoIntervalo(p);
  return { desde: somarDias(p.desde, -dias), ate: somarDias(p.desde, -1) };
}

/** Frase do erro do personalizado, ou nulo quando as datas servem. */
export function validarPersonalizado(
  de: string | undefined,
  ate: string | undefined,
  hoje = hojeBrasilia(),
): string | null {
  if (!dataValida(de) || !dataValida(ate) || ate < de || ate > hoje)
    return ERRO_ORDEM_DATAS;
  if (diasDoIntervalo({ desde: de, ate }) > MAXIMO_DIAS_PERSONALIZADO)
    return ERRO_PERIODO_LONGO;
  return null;
}

/** Intervalo e período anterior de uma opção fixa. */
export function intervaloDaChave(
  chave: Exclude<ChavePeriodo, "personalizado">,
  hoje = hojeBrasilia(),
): { atual: Intervalo; anterior: Intervalo } {
  const [ano, mes, dia] = hoje.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const mesAntes = (a: number, m: number) =>
    m === 1 ? { a: a - 1, m: 12 } : { a, m: m - 1 };
  const mesInteiro = (a: number, m: number): Intervalo => ({
    desde: `${a}-${dois(m)}-01`,
    ate: `${a}-${dois(m)}-${dois(ultimoDia(a, m))}`,
  });
  switch (chave) {
    case "7d":
    case "30d":
    case "90d": {
      const n = Number(chave.slice(0, -1));
      const atual = { desde: somarDias(hoje, -(n - 1)), ate: hoje };
      return { atual, anterior: intervaloAnterior(atual) };
    }
    case "mes": {
      const p = mesAntes(ano, mes);
      return {
        atual: { desde: `${ano}-${dois(mes)}-01`, ate: hoje },
        anterior: {
          desde: `${p.a}-${dois(p.m)}-01`,
          ate: `${p.a}-${dois(p.m)}-${dois(Math.min(dia, ultimoDia(p.a, p.m)))}`,
        },
      };
    }
    case "mes-anterior": {
      const p = mesAntes(ano, mes);
      const pp = mesAntes(p.a, p.m);
      return { atual: mesInteiro(p.a, p.m), anterior: mesInteiro(pp.a, pp.m) };
    }
    case "ano":
      return {
        atual: { desde: `${ano}-01-01`, ate: hoje },
        anterior: {
          desde: `${ano - 1}-01-01`,
          ate: `${ano - 1}-${dois(mes)}-${dois(Math.min(dia, ultimoDia(ano - 1, mes)))}`,
        },
      };
  }
}

const CHAVES = new Set<string>(OPCOES_PERIODO.map((o) => o.chave));

/**
 * Período da busca da URL. Sem `?periodo`, ou com valor desconhecido, vale o
 * padrão da tela. Personalizado inválido volta ao padrão e leva a frase do erro.
 */
export function resolverPeriodo(
  busca: BuscaPeriodo,
  padrao: Exclude<ChavePeriodo, "personalizado">,
  hoje = hojeBrasilia(),
): Periodo {
  const chave = primeiro(busca.periodo);
  if (chave === "personalizado") {
    const de = primeiro(busca.de);
    const ate = primeiro(busca.ate);
    const erro = validarPersonalizado(de, ate, hoje);
    if (!erro) {
      const atual = { desde: de!, ate: ate! };
      return { chave, ...atual, anterior: intervaloAnterior(atual) };
    }
    return { ...resolverPeriodo({}, padrao, hoje), erro };
  }
  const efetiva =
    chave && CHAVES.has(chave)
      ? (chave as Exclude<ChavePeriodo, "personalizado">)
      : padrao;
  const { atual, anterior } = intervaloDaChave(efetiva, hoje);
  return { chave: efetiva, ...atual, anterior };
}

/** A data (ou o instante) cai dentro do intervalo? Instante vira dia de Brasília. */
export function noIntervalo(
  valor: string | null | undefined,
  p: Intervalo,
): boolean {
  if (!valor) return false;
  const dia = DATA.test(valor) ? valor : hojeBrasilia(new Date(valor));
  return dia >= p.desde && dia <= p.ate;
}

/**
 * Pontas em timestamptz para a consulta: `>= inicio` e `< fim`. Brasília está
 * em UTC−3 fixo desde 2019 (sem horário de verão).
 */
export function limitesInstante(p: Intervalo): { inicio: string; fim: string } {
  return {
    inicio: `${p.desde}T00:00:00-03:00`,
    fim: `${somarDias(p.ate, 1)}T00:00:00-03:00`,
  };
}

/** "19/12/2026" a partir de "2026-12-19". */
export function dataBr(d: string): string {
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}

/** "01/12/2026 a 19/12/2026, comparado a 01/11/2026 a 19/11/2026". */
export function rotuloIntervalo(p: Periodo): string {
  return `${dataBr(p.desde)} a ${dataBr(p.ate)}, comparado a ${dataBr(p.anterior.desde)} a ${dataBr(p.anterior.ate)}`;
}

/**
 * Busca da URL com o período, preservando os outros parâmetros da tela
 * (aba, filtro). Os parâmetros de período antigos saem.
 */
export function buscaComPeriodo(
  outros: Record<string, string | string[] | undefined>,
  periodo: { chave: ChavePeriodo; desde?: string; ate?: string },
): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(outros)) {
    if (k === "periodo" || k === "de" || k === "ate" || v === undefined)
      continue;
    for (const item of Array.isArray(v) ? v : [v]) q.append(k, item);
  }
  q.set("periodo", periodo.chave);
  if (periodo.chave === "personalizado" && periodo.desde && periodo.ate) {
    q.set("de", periodo.desde);
    q.set("ate", periodo.ate);
  }
  return q.toString();
}

/** Só os parâmetros de período da busca atual, para levar a outro link (abas). */
export function buscaDoPeriodo(p: Periodo): string {
  return buscaComPeriodo({}, { chave: p.chave, desde: p.desde, ate: p.ate });
}

/** Lista de dias do intervalo, para séries diárias. */
export function diasDe(p: Intervalo): string[] {
  const n = diasDoIntervalo(p);
  return Array.from({ length: n }, (_, i) => somarDias(p.desde, i));
}
