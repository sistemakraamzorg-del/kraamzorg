import type { EstadoSensivel, ResumoConversa } from "@/lib/dados/tipos";
import { rotulo } from "@/lib/rotulos-a-confirmar";
import type {
  ConversaComPausa,
  SemRespostaIsadora,
  SituacaoConversa,
} from "./tipos";

/**
 * Freio que desliga a Isadora para a família inteira (PRD 8.3): bloqueio
 * total e encerrado sensível. Em "atenção" a Isadora continua; só conteúdo
 * e marketing param.
 */
export function freioDesligaIsadora(
  estado: EstadoSensivel | null | undefined,
): boolean {
  return estado === "bloqueio_total" || estado === "encerrado_sensivel";
}

/**
 * Em que mão está a conversa (protótipo `comercial-conversas.html`, C5).
 * O freio vem antes de tudo (PRD 11.7, precedência do silêncio): com
 * bloqueio total ou encerrado sensível a Isadora está desligada, e a tela
 * nunca diz que ela conduz nem oferece triagem comercial (DESIGN.md, 11.8).
 * Sem freio, espelha o filtro que `AgenteRepositorio.listarConversas`
 * aplica em `situacao`. [0103, item 9] Quando o banco diz que a Isadora não
 * responde (número da equipe, desligada, fora da lista de teste), essa
 * regra vence tudo, como em `privado.agente_estado_conversa`: a tela nunca
 * diz "Isadora conduzindo" para quem ela não atende.
 */
export function situacaoDaConversa(
  conversa: Pick<
    ResumoConversa,
    "classificacao" | "agenteEncerradoEm" | "agentePausadoAte"
  > &
    Partial<Pick<ResumoConversa, "transferenciaAbertaId">>,
  agora: Date = new Date(),
  estadoSensivel: EstadoSensivel = "normal",
  semResposta: SemRespostaIsadora | null = null,
): SituacaoConversa {
  if (semResposta) return semResposta;
  if (freioDesligaIsadora(estadoSensivel)) return "freio";
  const ehLead = ["lead", "cliente", "nao_classificado"].includes(
    conversa.classificacao,
  );
  if (!ehLead) return "nao_lead";
  if (conversa.agenteEncerradoEm) return "equipe";
  // Comparação por instante, não por string: o Supabase pode devolver
  // timestamptz com deslocamento numérico ("+00:00") em vez de "Z", e a
  // ordem lexical dos dois formatos não bate com a ordem cronológica.
  // Com transferência aberta a pausa não vence (0053, A-01): só a equipe
  // resolve ou devolve à Isadora.
  if (
    conversa.agentePausadoAte &&
    (conversa.transferenciaAbertaId ||
      new Date(conversa.agentePausadoAte).getTime() > agora.getTime())
  ) {
    return "pausada";
  }
  return "isadora";
}

export function paraConversaComPausa(
  conversa: ResumoConversa,
  pausaMotivo: string | null,
  ultimaMensagem: ConversaComPausa["ultimaMensagem"],
  agora: Date = new Date(),
  transferenciaAberta: ConversaComPausa["transferenciaAberta"] = null,
  estadoSensivel: ConversaComPausa["estadoSensivel"] = "normal",
  semResposta: SemRespostaIsadora | null = null,
): ConversaComPausa {
  return {
    ...conversa,
    pausaMotivo,
    situacao: situacaoDaConversa(conversa, agora, estadoSensivel, semResposta),
    ultimaMensagem,
    transferenciaAberta,
    estadoSensivel,
  };
}

/**
 * O que "Marcar como resolvida" faz com a Isadora (0053: pausa vencida só
 * vale com transferência aberta). Pausa ainda no prazo: segue pausada. Pausa
 * já vencida: a Isadora volta a responder, e a faixa diz isso antes da
 * confirmação (revisão 2, item 13).
 */
export function efeitoDeResolver(
  pausadoAte: string | null | undefined,
  agora: Date = new Date(),
): string {
  if (!pausadoAte) {
    return "Encerra a transferência e não muda quem responde a conversa.";
  }
  const ate = new Date(pausadoAte).getTime();
  if (Number.isNaN(ate)) {
    return "Encerra a transferência e não muda quem responde a conversa.";
  }
  return ate > agora.getTime()
    ? "Encerra a transferência. A Isadora segue pausada até o fim da pausa."
    : "Encerra a transferência. A pausa já terminou: a Isadora volta a responder esta família.";
}

export type EstadoPrazo = "vencido" | "perto" | "normal";

/**
 * Cor do prazo (fluxos.md, fluxo E, "Prazos"): aviso quando falta menos de
 * 25% da janela entre a abertura e o vencimento; alerta quando vence.
 * Proporção da janela, e não minutos fixos, porque o SLA vai de "imediato"
 * a "1 dia" conforme o motivo (PRD 11.4).
 */
export function estadoPrazo(
  criadoEm: string,
  slaVenceEm: string | null,
  agora: Date,
): EstadoPrazo {
  if (!slaVenceEm) return "normal";
  const vence = new Date(slaVenceEm).getTime();
  if (Number.isNaN(vence)) return "normal";
  if (vence <= agora.getTime()) return "vencido";
  const inicio = new Date(criadoEm).getTime();
  const janela = vence - inicio;
  if (!Number.isFinite(janela) || janela <= 0) return "perto";
  return (vence - agora.getTime()) / janela < 0.25 ? "perto" : "normal";
}

/**
 * Quantas transferências pedem atenção agora: prazo vencido ou prioridade
 * máxima, ainda sem ninguém (crítica do CRM, P0 item 1). Vira o contador
 * em alerta da aba Início do comercial; um número maior não é mais
 * chamativo por si, então a casca só precisa saber se há alguma.
 */
export function contarTransferenciasCriticas(
  fila: readonly {
    status: string;
    prioridade: string;
    criadoEm: string;
    slaVenceEm: string | null;
  }[],
  agora: Date = new Date(),
): number {
  return fila.filter(
    (t) =>
      t.status !== "assumido" &&
      (t.prioridade === "maxima" ||
        estadoPrazo(t.criadoEm, t.slaVenceEm, agora) === "vencido"),
  ).length;
}

/** "18:00" no fuso de Brasília; vazio para data inválida. */
export function horaBrasilia(iso: string | null): string {
  if (!iso) return "";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(data);
}

/**
 * Quando algo chegou, em frase curta para ir depois de "recebida" ou
 * "desde": "às 11:48" no mesmo dia, "ontem às 11:48" no dia anterior e
 * "em 28/09 às 11:48" antes disso. Só a hora, sem o dia, fazia um relato
 * de dois dias atrás parecer de hoje. Vazio para data inválida.
 */
export function quandoRecebida(
  iso: string | null,
  agora: Date = new Date(),
): string {
  if (!iso) return "";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "";
  const dia = (d: Date) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
    }).format(d);
  const hora = horaBrasilia(iso);
  if (dia(data) === dia(agora)) return `às ${hora}`;
  const ontem = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  if (dia(data) === dia(ontem)) return `ontem às ${hora}`;
  return `em ${dia(data)} às ${hora}`;
}

/**
 * Quando a pausa termina, em frase: "volta às 18:00" no mesmo dia,
 * "volta em 26/09 às 09:00" em outro dia (telas.md C5, "volta às 18:00").
 */
export function textoVoltaDaPausa(
  iso: string | null,
  agora: Date = new Date(),
): string | null {
  if (!iso) return null;
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return null;
  const dia = (d: Date) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
    }).format(d);
  const hora = horaBrasilia(iso);
  return dia(data) === dia(agora)
    ? `volta às ${hora}`
    : `volta em ${dia(data)} às ${hora}`;
}

export const ROTULO_SITUACAO: Record<SituacaoConversa, string> = {
  isadora: "Isadora conduzindo",
  equipe: "Com a equipe",
  pausada: "Pausada",
  nao_lead: rotulo("naoLead"),
  freio: "Freio: Isadora desligada",
  silencio: "Número da equipe",
  desligada: "Isadora desligada",
  fora_da_lista: "Fora da lista de teste",
};

/**
 * [v4.3, D-20] Quem conduz a conversa, em palavra: a conversa encerrada para
 * a Isadora é do Leonardo (humano_comercial, aberto pelo registro de "reunião
 * realizada"); as demais situações mantêm o rótulo de sempre.
 */
export const ROTULO_LEONARDO_CONDUZ = "Leonardo conduzindo";

export function rotuloDaSituacao(
  situacao: SituacaoConversa,
  motivoEncerramento?: string | null,
): string {
  if (situacao === "equipe" && motivoEncerramento === "reuniao_realizada") {
    return ROTULO_LEONARDO_CONDUZ;
  }
  return ROTULO_SITUACAO[situacao];
}

export type QuemConduz = "isadora" | "leonardo" | "equipe";

/**
 * Selo da ficha: quem responde à família hoje. Só faz sentido para conversa
 * de lead ou cliente; `null` para o resto (candidata, fornecedor, número
 * solto).
 */
export function quemConduzAConversa(
  conversa: Parameters<typeof situacaoDaConversa>[0] &
    Partial<Pick<ResumoConversa, "agenteEncerradoMotivo">>,
  agora: Date = new Date(),
  estadoSensivel: EstadoSensivel = "normal",
  semResposta: SemRespostaIsadora | null = null,
): QuemConduz | null {
  const situacao = situacaoDaConversa(conversa, agora, estadoSensivel, semResposta);
  if (situacao === "isadora") return "isadora";
  // [item 15] "Leonardo" só depois da reunião realizada; o resto é a equipe.
  if (situacao === "equipe") {
    return conversa.agenteEncerradoMotivo === "reuniao_realizada"
      ? "leonardo"
      : "equipe";
  }
  if (situacao === "pausada") return "equipe";
  // Freio e Isadora sem resposta: o selo não diz quem conduz (não afirma
  // que a Isadora conduz numa família em freio, item 15).
  return null;
}

export const TITULO_FILTRO: Record<"todas" | SituacaoConversa, string> = {
  todas: "Todas",
  isadora: "Isadora conduzindo",
  equipe: "Com a equipe",
  pausada: "Pausadas",
  nao_lead: rotulo("naoLead"),
  freio: "Com freio",
  silencio: "Número da equipe",
  desligada: "Isadora desligada",
  fora_da_lista: "Fora da lista de teste",
};

/** Primeiro nome, para textos como "Escreva para Bianca". */
export function primeiroNome(nome: string | null): string {
  if (!nome) return "a família";
  const primeiro = nome.trim().split(/\s+/)[0] ?? nome;
  // "Família Teste Aurora" não é nome de pessoa: "Escreva para Família"
  // soaria estranho. Nesse caso, a frase fala da família.
  if (!primeiro || /^fam[ií]lia$/i.test(primeiro) || primeiro.startsWith("+"))
    return "a família";
  return primeiro;
}
