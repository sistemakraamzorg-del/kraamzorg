import type {
  AlertaCapacidade,
  CapacidadeVisao,
  CoberturaBackup,
  MesCapacidade,
  NivelCapacidade,
  NivelMes,
  OrigemDistribuicao,
  RegiaoCapacidade,
  SemanaCapacidade,
} from "@/lib/dados/tipos-gestao";
import { familiasNoAlerta } from "@/lib/gestao/capacidade";
import {
  dataCurta,
  formatarDecimal,
  formatarPct,
  rotuloMes,
} from "@/lib/gestao/formato";
import { formatarData } from "@/lib/formatacao";
import type { DadoColuna, EstadoColuna } from "@/components/graficos/colunas";

/**
 * Textos da tela de capacidade (P45). Frases completas, sem jargão de
 * sistema (voz.md): quem lê é a diretoria e a coordenação, que decidem se
 * fecham mais contratos numa praça. Nenhum limite ou prazo mora aqui; tudo
 * chega da função do banco.
 */

export const ROTULO_NIVEL: Record<NivelCapacidade, string> = {
  folga: "Tranquila",
  atencao: "Atenção",
  sobrevenda: "Sobrevenda provável",
};

/**
 * [v4.8] D-25: enfermeira backup saiu da tela. "sem_reserva" continua na
 * conta do banco (com `backup_reserva_profissionais` zerado nunca acontece) e
 * aqui lê igual a "ok"; a tela só fala quando a equipe não cobre a semana.
 */
export const ROTULO_COBERTURA: Record<CoberturaBackup, string> = {
  ok: "Equipe cobre a semana",
  sem_reserva: "Equipe cobre a semana",
  insuficiente: "Equipe abaixo do necessário",
};

export const ROTULO_NIVEL_MES: Record<NivelMes, string> = {
  folga: "Tranquilo",
  atencao: "Atenção",
  acima: "Acima do limite",
};

export const ESTADO_DA_COLUNA: Record<NivelCapacidade, EstadoColuna> = {
  folga: "neutro",
  atencao: "atencao",
  sobrevenda: "alerta",
};

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

/** "Alerta a partir de 4 famílias na semana (80% do limite de 5)." */
export function notaDoAlerta(
  limite: number,
  alertaPct: number,
  periodo: "na semana" | "no mês",
): string {
  return `Alerta a partir de ${plural(familiasNoAlerta(limite, alertaPct), "família", "famílias")} ${periodo} (${formatarPct(alertaPct)} do limite de ${limite}).`;
}

/** "12,4 de 20 famílias" */
export function familiasDoMes(m: MesCapacidade): string {
  return `${formatarDecimal(m.familiasEsperadas)} de ${plural(m.limiteFamilias, "família", "famílias")}`;
}

/** "Novembro de 2026" */
export function tituloDoMes(m: MesCapacidade): string {
  return capitalizar(rotuloMes(m.mes));
}

/** Frase do mês para a abertura da tela; vazia quando todos estão tranquilos. */
export function fraseDosMeses(meses: MesCapacidade[]): string {
  const acima = meses.filter((m) => m.nivel === "acima");
  const atencao = meses.filter((m) => m.nivel === "atencao");
  const nomes = (lista: MesCapacidade[]) =>
    emLista(lista.map((m) => rotuloMes(m.mes)));
  if (acima.length > 0) {
    return `${capitalizar(nomes(acima))} ${acima.length === 1 ? "passa" : "passam"} do limite de famílias no mês.`;
  }
  if (atencao.length > 0) {
    return `${capitalizar(nomes(atencao))} ${atencao.length === 1 ? "pede" : "pedem"} atenção pelo total de famílias no mês.`;
  }
  return "";
}

function emLista(nomes: string[]): string {
  if (nomes.length <= 1) return nomes[0] ?? "";
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** Semana de 05/10 a 11/10. */
export function faixaDaSemana(segunda: string): string {
  const d = new Date(`${segunda}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  const domingo = d.toISOString().slice(0, 10);
  return `${dataCurta(segunda)} a ${dataCurta(domingo)}`;
}

export function detalheDaSemana(s: SemanaCapacidade): string[] {
  return [
    `Semana de ${faixaDaSemana(s.semana)}`,
    `Ocupação de ${formatarPct(s.ocupacaoPct)}`,
    `Chance de passar o limite: ${formatarPct(s.probExcessoPct)}`,
    `Famílias esperadas: ${formatarDecimal(s.familiasEsperadas)}. No pior caso razoável: ${s.familiasP90}.`,
    `Equipe livre: ${plural(s.profissionaisAtivas, "profissional", "profissionais")}, atende ${plural(s.capacidadeEquipe, "família", "famílias")}.`,
    ROTULO_COBERTURA[s.cobertura],
    ROTULO_NIVEL[s.nivel],
  ];
}

export function colunasDaRegiao(r: RegiaoCapacidade): DadoColuna[] {
  return r.semanas.map((s) => ({
    id: s.semana,
    rotulo: dataCurta(s.semana),
    valor: s.ocupacaoPct,
    estado: ESTADO_DA_COLUNA[s.nivel],
    valorTexto:
      s.nivel === "folga" ? undefined : `${Math.round(s.ocupacaoPct)}%`,
    detalhe: detalheDaSemana(s),
  }));
}

/** Frase de abertura da tela: a semana primeiro, o mês em seguida. */
export function fraseResumo(v: CapacidadeVisao): string {
  return [fraseDasSemanas(v), fraseDosMeses(v.meses)]
    .filter((t) => t !== "")
    .join(" ");
}

function fraseDasSemanas(v: CapacidadeVisao): string {
  const sobre = v.alertas.filter((a) => a.nivel === "sobrevenda");
  const atencao = v.alertas.filter((a) => a.nivel === "atencao");
  if (v.regioes.length === 0) {
    return "Nenhuma região com limite de famílias por semana está cadastrada. Cadastre o limite em Configurações para acompanhar a capacidade.";
  }
  if (sobre.length === 0 && atencao.length === 0) {
    return `Nas próximas ${v.semanas} semanas nenhuma região passa do limite da semana, e a equipe cobre o pior caso razoável.`;
  }
  const partes: string[] = [];
  if (sobre.length > 0) {
    partes.push(
      `${regioesDe(sobre)} ${new Set(sobre.map((a) => a.regiao)).size === 1 ? "tem" : "têm"} ${plural(sobre.length, "semana", "semanas")} com chance de sobrevenda`,
    );
  }
  if (atencao.length > 0) {
    partes.push(
      `${plural(atencao.length, "semana pede", "semanas pedem")} atenção por ocupação alta ou por equipe abaixo do necessário`,
    );
  }
  return `${capitalizar(partes.join(" e "))}. ${sobre.length > 0 ? (new Set(sobre.map((a) => a.regiao)).size === 1 ? "Vale conversar antes de fechar novos contratos nessa região." : "Vale conversar antes de fechar novos contratos nessas regiões.") : "Nenhuma passa do limite de famílias."}`;
}

function capitalizar(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function regioesDe(alertas: AlertaCapacidade[]): string {
  return emLista([...new Set(alertas.map((a) => a.regiao))]);
}

export function tituloDoAlerta(a: AlertaCapacidade): string {
  return `${a.regiao}, semana de ${faixaDaSemana(a.semana)}`;
}

export function textoDoAlerta(a: AlertaCapacidade): string {
  const equipe =
    a.cobertura === "insuficiente" ? ` ${ROTULO_COBERTURA.insuficiente}.` : "";
  if (a.nivel === "sobrevenda") {
    return `A chance de passar do limite de famílias é de ${formatarPct(a.probExcessoPct)}, com ocupação de ${formatarPct(a.ocupacaoPct)}.${equipe}`;
  }
  return `Ocupação de ${formatarPct(a.ocupacaoPct)}.${equipe}`;
}

/** "32s0d" a partir dos dias de diferença em relação à DPP (40s0d). */
function igDaDiferenca(dias: number): string {
  const total = 280 + dias;
  return `${Math.floor(total / 7)}s${total % 7}d`;
}

export function faixasDaDistribuicao(o: OrigemDistribuicao) {
  return o.faixas.map((f) => ({
    id: `${f.de}`,
    rotulo: `${igDaDiferenca(f.de)} a ${igDaDiferenca(f.ate)}`,
    valor: f.peso,
    valorTexto: formatarPct(f.peso),
  }));
}

export function notaDaDistribuicao(o: OrigemDistribuicao): string {
  if (o.modelo === "uniforme") {
    return "A previsão está no modelo simples: o início do atendimento é espalhado por igual nos dias ao redor da data provável do parto.";
  }
  if (o.fonte === "historico") {
    return `A previsão usa o histórico da própria Kraamzorg: ${o.historicoN} partos registrados com data provável e data de nascimento.`;
  }
  const registrados =
    o.historicoN === 0
      ? "ainda não tem partos registrados"
      : `ainda tem só ${plural(o.historicoN, "parto registrado", "partos registrados")}`;
  return `A previsão usa uma tabela de referência de quando os bebês costumam nascer em relação à data provável do parto, porque a Kraamzorg ${registrados} e precisa de ${o.historicoMinimo ?? "mais"} para usar o próprio histórico. Os números dessa tabela ainda vão ser conferidos pela Edilaine e pelo Leonardo.`;
}

export function geradoEmTexto(iso: string): string {
  return formatarData(iso) ?? "";
}
