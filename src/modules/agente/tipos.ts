import type { Papel } from "@/lib/auth/papeis";
import type {
  ClassificacaoContato,
  DestinoHandoff,
  EstadoSensivel,
  Mensagem,
  MotivoHandoff,
  Prioridade,
  ResumoConversa,
  StatusHandoff,
  Transferencia,
} from "@/lib/dados/tipos";

/**
 * Tipos do módulo do agente no CRM (P27, PRD 11.3, 11.4, 11.12 e 20.5).
 * Ficam aqui, e não em `src/lib/dados/tipos.ts`, porque esta sessão só
 * acrescenta dentro da própria pasta de módulo (ver retorno da sessão): a
 * interface `AgenteRepositorio` continua com os quatro métodos que a
 * fundação já construiu (listarConversas, mensagensDaConversa,
 * listarTransferencias, assumirTransferencia); o que falta mora em
 * `repositorio.ts`, com as mesmas regras de RLS/demonstração.
 */

/**
 * Em que mão está a conversa (protótipo `comercial-conversas.html`, C5).
 * `freio`: a família está em bloqueio total ou encerrada em estado
 * sensível, e a Isadora está desligada para ela (PRD 8.3).
 */
export type SituacaoConversa =
  | "isadora"
  | "equipe"
  | "pausada"
  | "nao_lead"
  | "freio"
  | "silencio"
  | "desligada"
  | "fora_da_lista";

/**
 * Por que a Isadora não responde a esta conversa, pela regra do banco
 * (`api.modo_agente_lista` e `api.modo_agente_conversa`, 0103): número da
 * equipe ou plantão, Isadora desligada, ou modo teste com número fora da
 * lista. Null: a regra do banco não diz nada disso (ou ela ainda não existe).
 */
export type SemRespostaIsadora = "silencio" | "desligada" | "fora_da_lista";

export interface PreviaMensagem {
  conteudo: string | null;
  enviadoPor: "cliente" | "ia" | "humano" | "sistema";
}

/** O que a lista mostra da transferência aberta de uma conversa. */
export interface ResumoTransferenciaAberta {
  motivo: MotivoHandoff;
  motivoRotulo: string;
  prioridade: Prioridade;
  status: StatusHandoff;
}

/**
 * Perda gestacional e estado sensível nunca em vermelho (DESIGN.md, seção
 * 8: "nunca vermelho para luto"). Usado onde a prioridade máxima decide
 * cor (fila de transferências, selo na lista de conversas).
 */
export const MOTIVOS_SENSIVEIS: readonly MotivoHandoff[] = [
  "perda",
  "estado_sensivel_escreveu",
];

/** Conversa com o texto de pausa (não exposto por `ResumoConversa`). */
export interface ConversaComPausa extends ResumoConversa {
  /** "Assumida por Otávio Lemos às 15:26." ou pausa manual; null sem pausa. */
  pausaMotivo: string | null;
  situacao: SituacaoConversa;
  ultimaMensagem: PreviaMensagem | null;
  /** Transferência aberta ou assumida desta conversa, se houver. */
  transferenciaAberta: ResumoTransferenciaAberta | null;
  /**
   * O freio da família dona da conversa (PRD 8.3). A lista de conversas
   * precisa saber disso para não convidar ninguém a "assumir" ou "pausar
   * a Isadora" numa família em bloqueio total (crítica do CRM, P0 item 3);
   * `"normal"` quando a conversa não tem família (contato solto).
   */
  estadoSensivel: EstadoSensivel;
  /**
   * [v4.8, D-29] Etiqueta de quem está atendendo (`conversa.atendente_perfil_id`).
   * Diz quem atende, não quem pode ler. `null` ou ausente: ninguém assumiu.
   */
  atendente?: AtendenteConversa | null;
}

// --- Um número, vários atendentes (PRD 6.4 [v4.8], D-29) --------------------

/** Quem está na etiqueta da conversa. */
export interface AtendenteConversa {
  id: string;
  nome: string;
  /** A pessoa que está vendo a tela é quem atende. */
  souEu: boolean;
}

/** Pessoa da equipe com papel que lê conversas (PRD 13). */
export interface PessoaAtendimento {
  id: string;
  nome: string;
  /** Perfil ativo: pode receber menção. */
  podeAtender: boolean;
}

/** Canal da resposta escrita na conversa (`parametro.conversa_resposta_canal`). */
export type CanalResposta = "manual" | "uazapi" | "cloud_api";

export interface ConfigAtendimento {
  /** `parametro.comercial_resposta_no_app`. */
  respostaNoApp: boolean;
  canal: CanalResposta;
  /** `parametro.conversa_mencao.nota_max`; null sem limite configurado. */
  notaMax: number | null;
}

/** Menção como o banco guarda (`privado.conversa_mencao`). */
export interface MencaoBruta {
  id: string;
  porPerfilId: string | null;
  dePerfilId: string | null;
  paraPerfilId: string;
  nota: string | null;
  criadoEm: string;
}

/** O que a lista e a conversa leem de uma vez (`api.atendimento_conversas`). */
export interface AtendimentoGeral {
  config: ConfigAtendimento;
  pessoas: PessoaAtendimento[];
  /** conversaId -> perfil de quem atende. */
  porConversa: Record<string, string>;
}

/** O que a conversa aberta lê (`api.atendimento_conversa`). */
export interface AtendimentoDaConversa {
  atendentePerfilId: string | null;
  /** mensagemId -> perfil de quem escreveu a resposta pelo sistema. */
  autores: Record<string, string>;
  mencoes: MencaoBruta[];
}

/** Uma linha do histórico da conversa: mensagem ou passagem entre colegas. */
export type ItemFio =
  | {
      tipo: "mensagem";
      chave: string;
      em: string;
      mensagem: Mensagem;
      /** Nome de quem da equipe escreveu; null vira "Equipe". */
      autorNome: string | null;
    }
  | {
      tipo: "mencao";
      chave: string;
      em: string;
      /** "Fulana passou a conversa para Beltrana." */
      texto: string;
      /** Recado interno, nunca enviado à família. */
      nota: string | null;
    };

/**
 * Desfecho de "Marcar como resolvida" (fluxos.md, fluxo E). O neutro
 * `atendida_pela_equipe` serve às transferências que não são do funil
 * comercial (falha da Isadora, saúde, perda): não grava desfecho comercial
 * falso (0103, item 14).
 */
export const DESFECHOS_TRANSFERENCIA = [
  "formulario_enviado",
  "sessao_marcada",
  "condicao_negociada",
  "sem_retorno",
  "atendida_pela_equipe",
] as const;

export type DesfechoTransferencia = (typeof DESFECHOS_TRANSFERENCIA)[number];

export const ROTULO_DESFECHO: Record<DesfechoTransferencia, string> = {
  formulario_enviado: "Formulário enviado",
  sessao_marcada: "Sessão marcada",
  condicao_negociada: "Condição negociada",
  sem_retorno: "Sem retorno",
  atendida_pela_equipe: "Atendida pela equipe",
};

/** Motivos do funil comercial: só para eles a lista de desfechos é comercial. */
const MOTIVOS_COMERCIAIS: readonly MotivoHandoff[] = [
  "contratar",
  "reuniao_realizada",
  "condicao_comercial",
  "cobertura_taxa",
  "reembolso_fiscal",
  "duvida_sem_resposta",
];

/**
 * Quais desfechos a faixa oferece para cada motivo. Comercial: os quatro
 * de sempre e o neutro. Falha da Isadora, saúde, perda e o resto: só o
 * neutro e "sem retorno" (item 14), para não gravar desfecho de venda.
 */
export function desfechosPara(
  motivo: MotivoHandoff,
): readonly DesfechoTransferencia[] {
  if (MOTIVOS_COMERCIAIS.includes(motivo)) return DESFECHOS_TRANSFERENCIA;
  return ["atendida_pela_equipe", "sem_retorno"];
}

/** Categorias de "não lead" com mensagem de encaminhamento pronta (seed.sql). */
export type ClassificacaoNaoLead = Extract<
  ClassificacaoContato,
  "candidata" | "fornecedor" | "consultorio"
>;

export const ROTULO_NAO_LEAD: Record<ClassificacaoNaoLead, string> = {
  candidata: "Candidata a vaga",
  fornecedor: "Fornecedor ou parceria",
  consultorio: "Consultório ou outro número",
};

export const CHAVE_MENSAGEM_NAO_LEAD: Record<ClassificacaoNaoLead, string> = {
  candidata: "nao_lead_candidata",
  fornecedor: "nao_lead_fornecedor",
  consultorio: "nao_lead_consultorio",
};

export const ROTULO_MOTIVO_HANDOFF: Record<MotivoHandoff, string> = {
  contratar: "Quer contratar",
  reuniao: "Quer a conversa com a coordenação",
  reuniao_realizada: "Reunião inicial realizada",
  condicao_comercial: "Pediu condição especial",
  cobertura_taxa: "Dúvida de área ou taxa",
  reembolso_fiscal: "Dúvida de reembolso ou nota",
  duvida_sem_resposta: "Pergunta sem resposta na base",
  pediu_humano: "Pediu para falar com uma pessoa",
  bebe_nasceu: "Bebê nasceu",
  pos_venda_operacao: "Dúvida de horário ou visita",
  saude: "Relato de saúde",
  perda: "Perda gestacional",
  reclamacao: "Reclamação",
  parceiro_medico: "Médico ou parceiro",
  estado_sensivel_escreveu: "Família em estado sensível escreveu",
  midia_recebida: "Mandou foto ou documento",
  validacao_resposta: "Resposta barrada pelo validador",
  audio_nao_transcrito: "Áudio não transcrito",
  outro: "Outra situação",
};

/** Com quem está a transferência, em frase ("com o comercial"). */
export const FRASE_DESTINO_HANDOFF: Record<DestinoHandoff, string> = {
  comercial: "com o comercial",
  coordenacao_clinica: "com a coordenação clínica",
  operacao: "com a operação",
};

/**
 * De qual destino é cada papel, para o cartão de transferência saber se
 * quem está vendo pode assumir ou só ligar para quem pode (crítica do
 * CRM, P0 item 4). Papel sem destino próprio (financeiro, marketing,
 * diretoria) não entra: `undefined` deixa o cartão sempre oferecer
 * "Assumir conversa", como hoje.
 */
export const DESTINO_DO_PAPEL: Partial<Record<Papel, DestinoHandoff>> = {
  comercial: "comercial",
  coordenacao: "coordenacao_clinica",
};

/** Transferência com a hora de abertura, para desenhar a régua de SLA. */
export interface TransferenciaTela extends Transferencia {
  motivoRotulo: string;
}

// --- Base de conhecimento (item 4) -----------------------------------------

export type TipoConteudoBase =
  | "institucional"
  | "faq"
  | "objecao"
  | "politica"
  | "depoimento"
  | "equipe"
  | "cobertura"
  | "plano";

export const ROTULO_TIPO_CONTEUDO: Record<TipoConteudoBase, string> = {
  institucional: "Institucional",
  faq: "Pergunta frequente",
  objecao: "Objeção",
  politica: "Política",
  depoimento: "Depoimento",
  equipe: "Equipe",
  cobertura: "Cobertura",
  plano: "Plano",
};

export type StatusConteudoBase = "rascunho" | "aprovado" | "arquivado";

export interface ItemBaseConhecimento {
  id: string;
  tipo: TipoConteudoBase;
  titulo: string;
  texto: string;
  fonte: string | null;
  status: StatusConteudoBase;
  aprovadoPor: string | null;
  aprovadoEm: string | null;
  atualizadoEm: string;
}

export interface PedidoItemBaseConhecimento {
  id?: string;
  tipo: TipoConteudoBase;
  titulo: string;
  texto: string;
  fonte?: string;
}

export interface UltimaIngestao {
  em: string;
  ok: boolean;
  itens: number;
  erro: string | null;
}

// --- Métricas (item 5, PRD 11.12) ------------------------------------------

export interface MetricasAgente {
  periodoDesde: string;
  periodoAte: string;
  tempoPrimeiraRespostaMinutos: number | null;
  leadsQueRespondemPct: number | null;
  qualificadosComValorEPdfPct: number | null;
  conversasComEdilaineRegistradasPct: number | null;
  followupAposPdfPct: number | null;
  conversaoLeadsPct: number | null;
  condicoesForaDaTabela: number;
  leadsTotal: number;
}
