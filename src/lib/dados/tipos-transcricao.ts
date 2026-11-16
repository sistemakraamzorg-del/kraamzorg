/**
 * Transcrição das reuniões e extração de dados como sugestão (R6, ações 15 a
 * 17; PRD v4.8, D-30, 6.3 e 6.5; migration 0077).
 */

export type StatusSugestao =
  "pendente" | "confirmada" | "corrigida" | "descartada";
export type DecisaoSugestao = Exclude<StatusSugestao, "pendente">;

/** Campo do DOC 1 que a extração pode sugerir; rótulo, tipo e opções vêm do instrumento. */
export interface CampoExtracao {
  /** Endereço "bloco.campo", a chave de parametro.transcricao_extracao_campos. */
  campo: string;
  bloco: string;
  id: string;
  rotulo: string;
  tipo: "texto" | "texto_longo" | "data" | "opcao_unica";
  opcoes: { valor: string; rotulo: string }[];
  /**
   * [0087] Para onde, além do DOC 1, a sugestão confirmada pode ir na família
   * (parametro.transcricao_extracao_destinos). Hoje só "familia_dpp". Nulo: só
   * o DOC 1.
   */
  destino?: string | null;
}

/** O que a IA propôs. Nunca é a ficha: espera uma pessoa confirmar. */
export interface SugestaoExtracao {
  id: string;
  campo: string;
  valor: string;
  /** Frase da transcrição que sustenta o valor. */
  trecho: string | null;
  status: StatusSugestao;
  origem: "sessao" | "prenatal";
  criadoEm: string | null;
  decididoEm: string | null;
  /** A conversa de orientação de onde veio; nulo quando veio da consulta. */
  sessaoVendaId?: string | null;
  /** Quando a confirmada entrou no DOC 1; nulo: ainda espera a entrevista. */
  aplicadaEm?: string | null;
  /** Quando a DPP confirmada atualizou familia.dpp (0087). */
  familiaAtualizadaEm?: string | null;
}

/** Confirmada na conversa de orientação, esperando para preencher o DOC 1. */
export interface SugestaoConfirmada {
  id: string;
  /** Endereço "bloco.campo" do DOC 1. */
  campo: string;
  valor: string;
}

export interface QuadroExtracao {
  /** parametro.transcricao_extracao_ativa (L-06). Falso: nenhuma sugestão. */
  ativa: boolean;
  campos: CampoExtracao[];
  sugestoes: SugestaoExtracao[];
}

/** A reunião de onde a transcrição veio. */
export type OrigemExtracao =
  { sessaoVendaId: string } | { consultaPrenatalId: string };

export interface TranscricaoPrenatal {
  transcricao: string | null;
  origem: "colada" | "arquivo";
  atualizadoEm: string | null;
}

export interface SugestaoNova {
  campo: string;
  valor: string;
  trecho: string | null;
}

/**
 * Toda leitura confere a permissão da transcrição de origem (sessão: quem
 * conduziu e a diretoria; consulta pré-natal: coordenação e diretoria), em
 * AAL2, e fica no log. Nenhum método escreve na ficha.
 */
export interface TranscricaoRepositorio {
  obterTranscricaoPrenatal(
    consultaId: string,
  ): Promise<TranscricaoPrenatal | null>;
  /** Texto vazio apaga a transcrição e as sugestões dela. */
  registrarTranscricaoPrenatal(
    consultaId: string,
    transcricao: string | null,
    origem: "colada" | "arquivo",
  ): Promise<void>;
  /** De uma reunião (todas) ou as pendentes de uma família, para a entrevista. */
  sugestoes(
    alvo: OrigemExtracao | { familiaId: string },
  ): Promise<QuadroExtracao>;
  /** Troca as pendentes da reunião pelas novas; devolve quantas ficaram. */
  registrarSugestoes(
    origem: OrigemExtracao,
    sugestoes: SugestaoNova[],
    modelo: string | null,
  ): Promise<number>;
  decidirSugestao(sugestaoId: string, decisao: DecisaoSugestao): Promise<void>;
  /**
   * [0087] Tela da conversa de orientação: quem conduziu, a coordenação e a
   * diretoria confirmam. Com `atualizarDpp`, a DPP também grava em familia.dpp.
   * O resto fica confirmado e espera o DOC 1. Nunca grava endereço nem origem.
   */
  confirmarNaSessao(
    sugestaoId: string,
    atualizarDpp: boolean,
  ): Promise<{ mudou: boolean }>;
  /**
   * [0087] Entrevista: a coordenação escolheu também atualizar a DPP da
   * família, depois de confirmar a sugestão da DPP.
   */
  atualizarDppDaFamilia(sugestaoId: string): Promise<{ mudou: boolean }>;
  /** [0087] Confirmadas na conversa que ainda esperam o DOC 1 (sem o trecho). */
  confirmadasParaFicha(familiaId: string): Promise<SugestaoConfirmada[]>;
  /** [0087] A entrevista avisa que estas já entraram no DOC 1. */
  marcarAplicadas(familiaId: string, sugestaoIds: string[]): Promise<void>;
}
