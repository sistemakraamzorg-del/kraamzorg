/**
 * Caixa de solicitações do suporte (PRD 12 e T-21, migration 0089). Os
 * estados e as prioridades espelham os enums do banco; o resto é o que a tela
 * lê de `api.solicitacoes_suporte` e `api.solicitacao_suporte`.
 */
export const ESTADOS_SOLICITACAO = [
  "aberta",
  "aguardando",
  "resolvida",
] as const;
export type EstadoSolicitacao = (typeof ESTADOS_SOLICITACAO)[number];

export const PRIORIDADES_SOLICITACAO = ["baixa", "normal", "alta"] as const;
export type PrioridadeSolicitacao = (typeof PRIORIDADES_SOLICITACAO)[number];

/** Limites de tamanho: vêm de `parametro.solicitacoes_suporte`, nunca do código. */
export interface LimitesSolicitacao {
  tituloMax: number;
  descricaoMax: number;
  comentarioMax: number;
  telaMax: number;
}

export interface ResumoSolicitacao {
  id: string;
  titulo: string;
  estado: EstadoSolicitacao;
  prioridade: PrioridadeSolicitacao;
  telaOrigem: string | null;
  criadoEm: string;
  atualizadoEm: string;
  resolvidaEm: string | null;
  abertaPorNome: string;
  respondidaPorNome: string | null;
  /** Quantos comentários escritos (a mudança de estado não conta). */
  comentarios: number;
  /** Quem está logado foi quem abriu. */
  minha: boolean;
}

export interface ListaSolicitacoes {
  /** Diretoria e coordenação leem as de todos. */
  veTodas: boolean;
  podeMudarEstado: boolean;
  /** Contagem do que a pessoa pode ver, sem o filtro de estado. */
  contagem: Record<EstadoSolicitacao, number>;
  itens: ResumoSolicitacao[];
  /** O filtro tem mais solicitações do que a lista traz (as mais antigas ficam de fora). */
  truncada: boolean;
  limites: LimitesSolicitacao;
}

export interface ComentarioSolicitacao {
  id: string;
  autorNome: string;
  /** Nulo quando a linha só registra a mudança de estado. */
  texto: string | null;
  estadoPara: EstadoSolicitacao | null;
  criadoEm: string;
  meu: boolean;
}

export interface DetalheSolicitacao {
  solicitacao: ResumoSolicitacao & { descricao: string };
  comentarios: ComentarioSolicitacao[];
  podeComentar: boolean;
  podeMudarEstado: boolean;
  /** Quem abriu pode reabrir a resolvida; só ela. */
  podeReabrir: boolean;
  limites: Pick<LimitesSolicitacao, "comentarioMax">;
}

export interface EntradaNovaSolicitacao {
  titulo: string;
  descricao: string;
  telaOrigem: string | null;
  prioridade: PrioridadeSolicitacao;
}

/** Recusa de negócio, com o código que `api.*_solicitacao_suporte` manda ("solicitacao:<código>"). */
export class ErroSolicitacao extends Error {
  readonly codigo: string;
  constructor(codigo: string) {
    super(`solicitacao:${codigo}`);
    this.name = "ErroSolicitacao";
    this.codigo = codigo;
  }
}
