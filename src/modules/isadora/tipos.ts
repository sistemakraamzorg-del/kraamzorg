import "server-only";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import type { ConfigMotor } from "./config";
import type {
  BancoAgente,
  EnvioWhatsApp,
  EntradaAgenda,
  RespostaAgenda,
} from "./contratos";

/**
 * [v4.9] Tipos compartilhados do núcleo do motor nativo: o que o pipeline, o
 * envio, o handoff e as ferramentas precisam uns dos outros, sem importar uns
 * aos outros (evita ciclo).
 */

export type Esforco = "low" | "medium" | "high" | "xhigh" | "max";

export interface PedidoEstruturado {
  prompt: string;
  /** JSON Schema da saída (`output_config.format`). */
  esquema: Record<string, unknown>;
  esforco: Esforco;
  maxTokens: number;
  /** [revisão 2, achado 8] Corta a chamada no prazo da execução (o cliente tem 90 s e 2 novas tentativas). */
  sinal?: AbortSignal;
}

export type ResultadoEstruturado =
  | { ok: true; texto: string }
  | { ok: false; motivo: "recusa" | "falha"; erro?: string };

export interface TurnoDoHistorico {
  papel: "user" | "assistant";
  texto: string;
}

export type FerramentaExecutavel = BetaRunnableTool<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface PedidoConversa {
  /** Prompt de sistema da Isadora: igual em toda mensagem (cache). */
  sistema: string;
  /** Base de conhecimento aprovada, em ordem estável (cache). */
  base: string;
  /** Contexto desta conversa (ficha, data e hora, planos...): depois do ponto de cache. */
  contexto: string;
  historico: TurnoDoHistorico[];
  /** Mensagens novas da família, já agrupadas. */
  entrada: string;
  /** Aviso do sistema (segunda chance): bloco de texto próprio, nunca dentro da fala da família. */
  avisoDoSistema?: string;
  /** [R9, D-36] Fotos desta entrada, só como contexto (nunca vão ao banco). */
  imagens?: { base64: string; mimetype: ImagemAceita }[];
  /** Cabeçalho das falas da Kraamzorg que antecedem o histórico (parametro.agente_textos_motor). */
  tituloMensagensAnteriores: string;
  ferramentas: FerramentaExecutavel[];
  maxIteracoes: number;
  maxTokens: number;
  esforco: Esforco;
  /** [revisão 2, achado 8] Corta todas as voltas do laço no prazo da execução. */
  sinal?: AbortSignal;
}

/** O que cada volta do modelo devolveu, sem o texto (só metadados, para o log). */
export interface VoltaDoModelo {
  stop_reason: string | null;
  tipos_de_bloco: string[];
  ferramentas: string[];
  tamanho_texto: number;
}

export interface ResultadoConversa {
  /** Recusa, corte por tamanho, limite de iterações ou erro da API. */
  falhou: boolean;
  motivo: string | null;
  /** Texto final da última resposta do modelo (vazio se falhou). */
  texto: string;
  /** Textos escritos nas voltas anteriores à final (junto das chamadas de ferramenta). */
  textosIntermediarios?: string[];
  /** Uma entrada por volta, para o log. */
  voltas?: VoltaDoModelo[];
}

export interface ModeloIA {
  estruturado(pedido: PedidoEstruturado): Promise<ResultadoEstruturado>;
  conversar(pedido: PedidoConversa): Promise<ResultadoConversa>;
}

export type EventoDeLog = (
  evento: string,
  dados?: Record<string, unknown>,
) => void;

/** Tudo de que uma execução da Isadora precisa; o teste troca cada peça por um dublê. */
export interface DepMotor {
  banco: BancoAgente;
  whatsapp: EnvioWhatsApp;
  ia: ModeloIA;
  agenda: (entrada: EntradaAgenda) => Promise<RespostaAgenda>;
  config: ConfigMotor;
  esperar: (ms: number) => Promise<void>;
  agora: () => Date;
  log: EventoDeLog;
  /** Texto de um arquivo de `n8n/prompts/`, entre as marcas. */
  prompt: (arquivo: string) => string;
}

/** Tipos de imagem que a API da Anthropic aceita. */
export type ImagemAceita = "image/jpeg" | "image/png" | "image/gif" | "image/webp";
