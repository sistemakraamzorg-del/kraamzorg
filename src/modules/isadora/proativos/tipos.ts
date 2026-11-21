import type { BancoAgente, EntradaAgenda, RespostaAgenda, ResultadoEnvio } from "../contratos";
import type { EnvioDaIsadora } from "../envio";
import type { ResumoRodadaAgenda } from "../agenda";

/**
 * [R7 proativos] Peças que o orquestrador dos proativos recebe. A rota monta
 * as reais (`deps.ts`); os testes passam dublês, sem `vi.mock`.
 */

export interface ResultadoGeracao {
  /** Texto da mensagem, ou `[SILENCIO]`; nulo quando o modelo falhou ou recusou. */
  texto: string | null;
  /** Por que não veio texto (`recusa`, `geracao_falhou`...). Nunca o texto do erro da API. */
  motivo?: string;
}

/** Recebe o prompt já preenchido e devolve só o texto (saída estruturada {texto}). */
export type GeradorTexto = (prompt: string) => Promise<ResultadoGeracao>;

export interface ResultadoModelo {
  ok: boolean;
  /** wamid da Meta, gravado em mensagem.wa_message_id para o webhook de status achar a mensagem. */
  idExterno?: string;
  erro?: string;
}

/** O que o banco devolveu em `janela_followup` quando a família está fora da janela de 24 horas. */
export interface ModeloParaEnvio {
  conversaId: string;
  telefone: string;
  nome: string;
  idioma: string;
  texto: string;
  parametros: string[];
}

export interface DepsProativos {
  banco: BancoAgente;
  agenda: {
    executar(entrada: EntradaAgenda): Promise<RespostaAgenda>;
    sincronizarSessoes(): Promise<ResumoRodadaAgenda>;
    buscarTranscricoesGoogle(): Promise<ResumoRodadaAgenda>;
  };
  gerarTexto: GeradorTexto;
  /** Núcleo: texto em mensagens curtas, com "digitando", pela UAZAPI. */
  enviar(envio: EnvioDaIsadora): Promise<ResultadoEnvio[]>;
  /** Fora da janela de 24 horas: só o modelo aprovado pela Meta, pela Cloud API. */
  enviarModelo(modelo: ModeloParaEnvio): Promise<ResultadoModelo>;
  /** Texto do prompt de `n8n/prompts/isadora-followup.md`, já sem o cabeçalho. */
  prompt: string;
  agora(): Date;
  /**
   * Quanto tempo uma rodada pode levar para começar item novo (ms). Passou disso, o resto fica reservado
   * no banco e volta a ser devido quando a reserva expirar (`agente_reserva_expira_minutos`), sem gastar
   * tentativa. Ausente: sem limite (testes).
   */
  orcamentoMs?: number;
  /** Só ids e contagens: nunca nome, telefone ou texto de família. */
  log?(evento: string, dados?: Record<string, unknown>): void;
}

export interface ResumoLote {
  devidos: number;
  enviados: number;
  /** Fechados como "não saiu": o banco tenta de novo uma vez e depois abre tarefa para o comercial. */
  naoEnviados: number;
  erros: number;
  /** Itens que a rodada não chegou a começar por falta de tempo (voltam depois da expiração da reserva). */
  adiados: number;
}

export function novoResumo(): ResumoLote {
  return { devidos: 0, enviados: 0, naoEnviados: 0, erros: 0, adiados: 0 };
}

/** Verdadeiro quando a rodada que começou em `inicio` já gastou o tempo que podia. */
export function semTempo(deps: { agora(): Date; orcamentoMs?: number }, inicio: number): boolean {
  return deps.orcamentoMs !== undefined && deps.agora().getTime() - inicio >= deps.orcamentoMs;
}

export type Estado = Record<string, unknown>;

/**
 * [revisão de segurança] Marco de envio (`agente.marcar_envio_proativo`), gravado
 * imediatamente antes de mandar uma mensagem proativa já reservada. O envio sai com
 * `registrarMensagem: false` e o registro vem depois; se a função morrer no meio, ou o
 * registro falhar, a reserva expira. Com o marco, a reserva expirada não volta a ser
 * devida (reenviaria a mesma mensagem): vira tarefa do comercial. Sem o marco gravado
 * (banco fora, item não reservado), devolve falso e quem chama NÃO envia.
 * `enviando` falso desfaz o marco da consulta quando o envio comprovadamente não saiu.
 */
export async function marcarEnvio(
  deps: Pick<DepsProativos, "banco">,
  alvo: { execucaoId?: string; consultaId?: string },
  enviando = true,
): Promise<boolean> {
  try {
    const r = await deps.banco.chamar<Estado>("marcar_envio_proativo", [
      alvo.execucaoId || null,
      alvo.consultaId || null,
      enviando,
    ]);
    return r?.ok === true;
  } catch {
    return false;
  }
}

export function texto(valor: unknown): string {
  return typeof valor === "string" ? valor : valor == null ? "" : String(valor);
}

export function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}
