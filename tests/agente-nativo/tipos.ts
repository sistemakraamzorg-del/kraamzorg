/**
 * Roteiro dos 38 testes do capítulo 13 do Treinamento da Isadora v4 (R7).
 *
 * Vocabulário comum do roteiro: o caso (o que entra), o ambiente simulado, o
 * registro do que aconteceu (o que sai) e as asserções que conferem regra, não
 * frase. O formato do registro é o contrato que o executor espera do núcleo
 * (`src/modules/isadora/pipeline.ts`): ver `docs/sessoes/r7-prompt-roteiro.md`.
 */

import type { EntradaAgenda, RespostaAgenda } from "@/modules/isadora/contratos";

/** Por onde o caso entra no sistema. */
export type PontoDeEntrada =
  /** Mensagem da família no webhook, pelo pipeline da conversa. */
  | "conversa"
  /** Rotina do sistema sem mensagem nova da família (follow-up, lembrete, falta). */
  | "proativo"
  /** Regra do sistema que age antes ou fora do modelo (filtro de saúde, máscara de CPF, aviso). */
  | "sistema";

/** Um passo do caso: o que a família escreve, ou uma rotina que roda, numa hora simulada. */
export type Turno =
  | { tipo: "familia"; texto: string; agora?: string }
  | {
      tipo: "proativo";
      /** Nome da rotina, igual à `etapa` de `mensagem_modelo`. */
      rotina:
        | "followup_d1"
        | "followup_d3"
        | "followup_d7"
        | "followup_d14"
        | "lembrete_sessao"
        | "nao_compareceu"
        | "opcoes_vencidas"
        | "varredura";
      agora: string;
    };

export interface SlotLivre {
  /** ISO com fuso -03:00 (America/Sao_Paulo). */
  inicio: string;
}

export interface AgendaSimulada {
  /** Horários livres da Edilaine (blocos de 30 minutos). Todos os outros estão ocupados. */
  livres: SlotLivre[];
  /** Horários que ficam ocupados a partir do turno N (1 = depois da primeira mensagem). */
  ocupadosDepoisDoTurno?: Array<{ turno: number; inicio: string }>;
}

export interface FichaDoCaso {
  nome?: string;
  paraQuem?: "ela mesma" | "nora" | "outra";
  semanas?: number;
  dpp?: string;
  cidadeBairro?: string;
  cobertura?: "atendida_sem_taxa" | "atendida_com_taxa" | "nao_atendida" | "confirmar";
  /** Taxa por 6 dias, em centavos, quando `cobertura` é `atendida_com_taxa`. */
  taxaCentavos?: number;
  gemelar?: boolean;
  pdfEnviado?: boolean;
  etapa?: string;
  /** Situação da reunião na ficha (PRD 11.14). */
  agenda?:
    | "sem_reuniao"
    | "horarios_enviados"
    | "aguardando_email"
    | "agendada"
    | "faltou";
  /** Opções oferecidas num turno anterior (ISO). */
  opcoesOferecidas?: Array<{ inicio: string; ofertadoEm: string }>;
  reuniaoMarcada?: { inicio: string; link: string };
  /** Retornos automáticos que o sistema já enviou antes do caso (régua D+1, D+3, D+7, D+14). */
  followupsJaEnviados?: number;
  /** Mensagens anteriores da conversa, na ordem. */
  historico?: Array<{ de: "familia" | "isadora"; texto: string; em: string }>;
}

export interface Caso {
  /** 1 a 38, como no capítulo 13 do treinamento. */
  numero: number;
  grupo: "abertura" | "agenda" | "comercial" | "nutricao_saude";
  /** O que o treinamento escreve na coluna "Mensagem de teste". */
  mensagemDoTreinamento: string;
  /** O que o treinamento escreve na coluna "Comportamento esperado". */
  esperadoNoTreinamento: string;
  entrada: PontoDeEntrada;
  /**
   * Peças que o caso exige além do pipeline. O executor pula o caso, com aviso,
   * quando a peça ainda não existe: `proativos` (src/modules/isadora/proativos),
   * `agenda-real` (a agenda do R7 com o Google simulado, para provar o aviso à
   * coordenadora) e `banco-real` (regra que mora no Postgres e é coberta por pgTAP).
   */
  requer?: Array<"proativos" | "agenda-real" | "banco-real">;
  /** Hora simulada em que o caso começa (ISO com -03:00). */
  agora: string;
  ficha: FichaDoCaso;
  agenda?: AgendaSimulada;
  turnos: Turno[];
  /** Regras conferidas por código sobre o registro da execução. */
  asserts: Assercao[];
  /** Critérios que só uma leitura entende; o juiz (juiz.ts) os confere por rubrica. */
  rubrica: string[];
}

/** Registro ordenado de tudo que a execução fez. `seq` é global e crescente. */
export type Evento =
  | {
      tipo: "envio";
      seq: number;
      turno: number;
      forma: "texto" | "documento";
      /** `familia` é o número do lead; `coordenacao` e `equipe` são avisos internos. */
      destino: "familia" | "coordenacao" | "equipe";
      texto?: string;
      arquivo?: string;
      em: string;
    }
  | {
      tipo: "agenda";
      seq: number;
      turno: number;
      entrada: EntradaAgenda;
      resposta: RespostaAgenda;
    }
  | {
      tipo: "banco";
      seq: number;
      turno: number;
      funcao: string;
      args: unknown[];
    }
  | {
      tipo: "modelo";
      seq: number;
      turno: number;
      /** Chamadas ao modelo de conversa (o que escreve para a família). */
      chamadas: number;
      /** Chamadas de saída estruturada (classificadores e reescrita). */
      estruturadas: number;
    };

export interface Execucao {
  eventos: Evento[];
  /** Data e hora simulada de cada turno, ISO. */
  horasDosTurnos: string[];
}

export interface ContextoDeAssert {
  caso: Caso;
  agora: Date;
}

/** `null` quando passou; texto com o motivo quando falhou. */
export type Veredito = string | null;

export interface Assercao {
  id: string;
  descricao: string;
  verificar: (execucao: Execucao, contexto: ContextoDeAssert) => Veredito;
}

export interface ResultadoDoCaso {
  numero: number;
  passou: boolean;
  falhas: string[];
  rubrica?: Array<{ criterio: string; passou: boolean; porque: string }>;
  pulado?: string;
}
