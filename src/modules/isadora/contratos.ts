import "server-only";

/**
 * [v4.9] Motor nativo da Isadora (PRD D-31 a D-34, 11.15). Contratos entre as
 * peças, para as frentes do R7 trabalharem em paralelo:
 *
 * - banco.ts    (núcleo):    conexão do servidor com o papel n8n_agente.
 * - uazapi.ts   (núcleo):    envio e leitura pela UAZAPI, só no servidor.
 * - pipeline.ts (núcleo):    uma execução por conversa, na ordem do fluxo 3.
 * - agenda/     (agenda):    a Agenda da Isadora (fluxo 4) com o Google no servidor.
 * - proativos/  (proativos): follow-up, lembrete, falta e consulta devolvida.
 *
 * Regra que nenhuma peça quebra: o conversa_id vem do banco
 * (agente.registrar_mensagem), nunca de um valor que o modelo preenche.
 */

/** Funções do schema agente que o motor nativo chama (Apêndice A do PRD). */
export type FuncaoAgente =
  | "registrar_mensagem"
  | "registrar_transcricao"
  | "pode_responder"
  | "pode_enviar"
  | "mensagem_sistema"
  | "sincronizar_memoria"
  | "pausar"
  | "contexto_conversa"
  | "checar_termos_alerta"
  | "mensagem_alerta"
  | "planos_vigentes"
  | "verificar_cobertura"
  | "verificar_disponibilidade"
  | "ficha_para_agente"
  | "atualizar_lead"
  | "registrar_marco"
  | "registrar_handoff"
  | "registrar_notificacao_handoff"
  | "marcar_nao_lead"
  | "followups_devidos"
  | "registrar_followup"
  | "janela_followup"
  | "parametros_agenda"
  | "registrar_opcoes_horario"
  | "validar_opcao_horario"
  | "registrar_conferencia_horario"
  | "reuniao_da_conversa"
  | "registrar_reuniao"
  | "registrar_remarcacao"
  | "registrar_cancelamento"
  | "registrar_consulta_equipe"
  | "proativos_agenda_devidos"
  | "registrar_lembrete"
  | "fechar_consulta"
  | "sessoes_para_sincronizar"
  | "sincronizar_reuniao"
  | "aviso_coordenacao_reuniao"
  | "reunioes_sem_transcricao"
  | "gravar_transcricao_google"
  // novas do R7 (migration 0092 em diante)
  | "reivindicar_execucao"
  | "liberar_execucao"
  // [0103] entrada esgotada encerrada depois do aviso à equipe
  | "encerrar_esgotada"
  | "conversas_sem_resposta"
  | "base_conhecimento_completa"
  // [núcleo, 0092] parâmetros do motor que o papel n8n_agente não lê da tabela
  | "config_motor"
  // [revisão de segurança] alerta de saúde pendente (0092) e marco de envio dos proativos (0094)
  | "marcar_alerta_pendente"
  | "marcar_envio_proativo"
  // [0099] parada da Isadora: registro e aviso ao grupo
  | "registrar_parada"
  // [0100, D-37] primeira mensagem ao lead do formulário do site
  | "leads_site_devidos"
  | "fechar_lead_site"
  // [0104, v5 7.6] refresh ao devolver a conversa
  | "reabrir_para_refresh"
  // [0108, D-39] etapa por leitura da conversa
  | "conversas_para_leitura"
  | "aplicar_leitura_etapa"
  // [0116, D-42] anúncio de clique para o WhatsApp
  | "registrar_anuncio";

export interface BancoAgente {
  /** select agente.<funcao>($1..$n): devolve o jsonb da função. */
  chamar<T = Record<string, unknown>>(funcao: FuncaoAgente, args: unknown[]): Promise<T>;
}

export interface ResultadoEnvio {
  ok: boolean;
  messageId?: string;
  erro?: string;
}

export interface EnvioWhatsApp {
  /** Texto com "digitando" antes (UAZAPI `delay`, em ms). */
  texto(numero: string, texto: string, opcoes?: { digitandoMs?: number }): Promise<ResultadoEnvio>;
  /** Documento (a apresentação em PDF). */
  documento(numero: string, url: string, nomeArquivo: string): Promise<ResultadoEnvio>;
  /** Transcrição de áudio recebido ([R9] Whisper da Cloudflare; sem ela, a da UAZAPI). */
  transcreverAudio(messageId: string): Promise<{ texto: string | null }>;
  /** [R9] Mídia recebida em base64 (UAZAPI /message/download), ou `null`. Nunca vai ao banco. */
  baixarMidia(messageId: string, opcoes?: { mp3?: boolean }): Promise<MidiaBaixada | null>;
  /**
   * Volta a instância a offline no fim da resposta. O "digitando" pede a conta online e,
   * online, o celular do número pode parar de tocar as notificações (doc da UAZAPI).
   */
  ficarOffline?(): Promise<void>;
}

export interface MidiaBaixada {
  /** Base64 puro, sem o prefixo `data:`. */
  base64: string;
  /** Tipo sem parâmetros, em minúsculas ("image/jpeg", "audio/mpeg"). */
  mimetype: string;
}

/** Entrada da Agenda da Isadora: mesma forma do fluxo 4 (n8n/src/fluxo-4-agenda-isadora.mjs). */
export type OperacaoAgenda =
  | "consultar"
  | "agendar"
  | "remarcar"
  | "cancelar"
  | "consultar_equipe"
  | "conferir_evento"
  | "abrir_consulta_horario";

export interface EntradaAgenda {
  operacao: OperacaoAgenda;
  conversa_id: string;
  modo?: "sugerir" | "conferir";
  id_opcao?: string;
  preferencia?: string;
  email?: string;
  email_parceiro?: string;
  motivo?: string;
  tipo?: "area" | "duvida" | "mesmo_dia" | "sem_horario";
  pergunta?: string;
  maximo?: number;
}

/** Saída: a mesma de montarRespostaAgenda (n8n/src/code/agenda-fluxo4.js). */
export interface RespostaAgenda {
  origem: "agenda_isadora";
  estado: string;
  texto?: string;
  dia_semana?: string;
  data?: string;
  hora?: string;
  link?: string;
  lembrete?: string;
  inicio?: string;
  consultada_em?: string;
  valida_ate?: string;
  erro?: string;
  opcoes?: unknown[];
  instrucao?: string;
}
