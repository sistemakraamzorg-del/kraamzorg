import type {
  CartaoOportunidade,
  ClassificacaoLead,
  EstagioP1,
  EstagioP2,
  MotivoPerda,
  NumeroPipeline,
  PapelPessoa,
} from "@/lib/dados/tipos";
import type { PendenciasVenda } from "./colunas";
import type { OrigemLead } from "./estagios";
import type { SituacaoSessaoNaoRealizada } from "./sessao-nao-realizada";

/** Filtros da tela de pipeline (P15 item 1): estende o filtro do repositório
 * com o que a tela resolve sozinha (semanas, "só as minhas"). */
export interface FiltroPipelineTela {
  pipeline: NumeroPipeline;
  estagio?: EstagioP1 | EstagioP2;
  regiaoId?: string;
  classificacao?: ClassificacaoLead;
  busca?: string;
  /** Só oportunidades do usuário logado. */
  minhas?: boolean;
  semanasMin?: number;
  semanasMax?: number;
  /** Só as da coluna "Sessão não realizada" com esta situação (P1). */
  situacaoSessao?: SituacaoSessaoNaoRealizada;
}

/** Cartão com o que a tela calcula por cima do repositório (P15 item 3). */
export interface CartaoPipelineTela extends CartaoOportunidade {
  idadeGestacional: string | null;
  tempoNoEstagio: string;
  /** Preenchido só para quem está na coluna "Sessão não realizada". */
  situacaoSessao: SituacaoSessaoNaoRealizada | null;
  /**
   * Assinatura e pagamento, lidos dos fatos (PRD 7.2 [v4.8]). Só nos estágios
   * da coluna "Aguardando assinatura e pagamento"; nulo nos outros e quando
   * o papel não recebe o estado (PRD 13 [v4.8, R6c]) ou está sem MFA: o cartão fica sem etiqueta.
   */
  pendencias: PendenciasVenda | null;
  /**
   * Só para quem está em intercorrência no pipeline 2: o estágio em que a
   * família estava antes da pausa, lido da linha do tempo. O banco só aceita
   * a volta para ele (0006). Ausente ou nulo: a tela não sabe e não chuta.
   */
  estagioAnterior?: EstagioP2 | null;
}

export interface ColunaPipeline {
  estagio: EstagioP1 | EstagioP2;
  rotulo: string;
  cartoes: CartaoPipelineTela[];
}

export interface PedidoLeadManual {
  nomeFamilia: string;
  bairro?: string;
  cidadeInformada?: string;
  dpp?: string;
  origem: OrigemLead;
  /** [v4.8] Texto livre de quando a origem é "outro" (D-26). */
  origemOutro?: string | null;
  nomeContato: string;
  papelContato: PapelPessoa;
  telefoneE164: string;
  /** Conversa sem família que vira lead (respostas Camila 18/12): fica ligada à família nova. */
  conversaId?: string;
}

export interface PedidoPerda {
  oportunidadeId: string;
  pipeline: NumeroPipeline;
  motivo: MotivoPerda;
  detalhe?: string;
}
