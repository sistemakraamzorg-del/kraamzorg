/**
 * Tipos da evolução de enfermagem aos médicos (P41): a lista de
 * acompanhamentos com o prazo, a base para montar os documentos, o documento
 * salvo e o que o servidor precisa para enviar por e-mail. Vêm das funções
 * `api.evolucoes`, `api.base_evolucao`, `api.evolucao` e afins (migration
 * 0024). Nada aqui cria campo clínico: os campos da evolução são os de
 * `src/lib/pdf/tipos.ts` (PRD 9.5).
 */

import type { DefinicaoInstrumento } from "@/lib/instrumentos/schema";

export type TipoEvolucao = "puerperal" | "neonatal";

export type StatusEvolucao =
  "rascunho" | "em_revisao" | "aprovado" | "enviado" | "erro_envio";

/** Situação de um acompanhamento na lista, pelo prazo do PRD 9.5 (D+1 aviso, D+2 escalada). */
export type SituacaoEvolucao =
  "no_prazo" | "aviso" | "escalada" | "em_andamento" | "concluida";

export interface DocumentoDaLista {
  tipo: TipoEvolucao;
  bebeId: string | null;
  /** Ordem do bebê na família (1 e 2 em gemelares); 0 no puerperal. */
  bebeOrdem: number;
  bebeNome: string | null;
  /** Nulo enquanto o rascunho ainda não foi criado. */
  relatorioId: string | null;
  status: StatusEvolucao | null;
  enviadoEm: string | null;
  comErros: boolean;
}

export interface AcompanhamentoEvolucao {
  acompanhamentoId: string;
  familiaId: string;
  familiaNome: string;
  /** Data (aaaa-mm-dd) da visita do último dia contratado. */
  concluidoEm: string;
  prazoAviso: string;
  prazoEscala: string;
  situacao: SituacaoEvolucao;
  /** Nenhum médico da família com telefone ou e-mail (PRD 7.3): a evolução fica bloqueada. */
  bloqueadoContato: boolean;
  profissionalNome: string | null;
  documentos: DocumentoDaLista[];
}

export interface ListaEvolucoes {
  hoje: string;
  acompanhamentos: AcompanhamentoEvolucao[];
}

// --- Base para montar os documentos --------------------------------------------------------

export interface VisitaDaBase {
  visitaId: string;
  diaNumero: number;
  data: string;
  profissionalId: string;
  /** `registro_atendimento.dados`: um objeto por bloco do DOC 2, bloco do RN como lista. */
  dados: Record<string, unknown>;
  /** `registro_atendimento.resumo_descritivo`, a última linha da planilha de papel. */
  resumoDescritivo?: string | null;
  /** Hora em que a enfermeira assinou o registro do dia (timestamptz). */
  assinadoEm?: string | null;
}

export interface BebeDaBase {
  id: string;
  ordem: number;
  nome: string | null;
  sexo: "feminino" | "masculino" | "nao_informado" | null;
  tipoParto: "vaginal" | "cesarea" | "nao_informado" | null;
  dataNascimento: string | null;
  pesoNascimentoG: number | null;
  pesoAltaG: number | null;
}

export interface MedicoDaBase {
  id: string;
  especialidade: "obstetra" | "pediatra" | "outro";
  nome: string;
  temEmail: boolean;
  /** E-mail com a primeira letra e o domínio ("h***@exemplo.com"); o completo só chega no envio. */
  emailMascarado: string | null;
  temContato: boolean;
}

export interface ProfissionalDaBase {
  id: string;
  nome: string;
  funcao: string;
  conselho: string | null;
  conselhoUf: string | null;
  conselhoNumero: string | null;
}

export interface DocumentoExistente {
  id: string;
  tipo: TipoEvolucao;
  bebeId: string | null;
  status: StatusEvolucao;
  versao: number;
  enviadoEm: string | null;
}

/**
 * Um dia do atendimento como a planilha de papel mostra na coluna D1 a D12:
 * a data, o horário combinado e a entrada e a saída da casa (check-in e
 * check-out do portal da enfermeira, `visita.checkin_em` e `checkout_em`).
 * Vem de todas as visitas do acompanhamento, com ou sem registro.
 */
export interface DiaRotina {
  visitaId: string;
  diaNumero: number;
  /** `visita.data` (date). */
  data: string;
  /** `visita.hora_prevista`, "09:30", ou nulo. */
  horaPrevista: string | null;
  /** Instante da chegada (timestamptz), ou nulo se a enfermeira não marcou. */
  checkinEm: string | null;
  /** Instante da saída (timestamptz), ou nulo. */
  checkoutEm: string | null;
  /** `estado_visita`. */
  estado: string;
}

export interface BaseEvolucao {
  acompanhamento: {
    id: string;
    familiaId: string;
    estado: string;
    diasContratados: number;
    /** Horas por dia do plano (`acompanhamento.horas_por_visita`: 3, 4 ou 6). */
    horasPorVisita: number | null;
    inicio: string | null;
    fim: string | null;
    concluidoEm: string | null;
    dataAlta: string | null;
    dataNascimento: string | null;
  };
  hoje: string;
  /** [v4.8] D-27: ao lado de `familiaNome`, para a regra central trocar pelo nome da paciente. */
  familiaId: string;
  familiaNome: string;
  paciente: { nome: string; idade: number | null } | null;
  filiacao: string[];
  bebes: BebeDaBase[];
  medicos: MedicoDaBase[];
  profissional: ProfissionalDaBase | null;
  /** Função da profissional (`enfermeira_obstetrica`) para o texto da assinatura (`parametro.profissional_funcoes`). */
  funcoes: Record<string, string>;
  visitas: VisitaDaBase[];
  /** Todas as visitas do acompanhamento, por dia, para o dia a dia (data, entrada e saída). */
  rotina: DiaRotina[];
  /** DOC 2 vigente, para rotular as linhas do dia a dia com as palavras do instrumento aprovado. */
  definicaoChecklist: DefinicaoInstrumento | null;
  relatorios: DocumentoExistente[];
  /** Textos padrão `evo_*` de `mensagem_modelo` (destinatário médico). */
  textos: Record<string, string>;
  /** Rótulos dos campos de orientação (blocos 4 e 5 do DOC 2 vigente), por "bloco.campo". */
  orientacoesRotulos: Record<string, string>;
}

// --- Documento salvo -------------------------------------------------------------------------

export interface EvolucaoDetalhe {
  id: string;
  acompanhamentoId: string;
  familiaId: string;
  familiaNome: string;
  tipo: TipoEvolucao;
  bebeId: string | null;
  bebeOrdem: number | null;
  bebeNome: string | null;
  status: StatusEvolucao;
  versao: number;
  /** `{ dados, conteudo }`: a entrada validada do gerador e as seções montadas (nulas enquanto há erro). */
  conteudo: ConteudoSalvo;
  errosValidacao: string[];
  notaRevisao: string | null;
  profissionalId: string;
  profissionalNome: string | null;
  aprovadoEm: string | null;
  enviadoEm: string | null;
  erroEnvio: string | null;
  temPdf: boolean;
  podeEditar: boolean;
  podeEnviarRevisao: boolean;
  podeAprovar: boolean;
  podeReenviar: boolean;
}

export interface ConteudoSalvo {
  dados: Record<string, unknown>;
  conteudo: Record<string, unknown> | null;
}

export interface PedidoSalvarEvolucao {
  acompanhamentoId: string;
  tipo: TipoEvolucao;
  bebeId: string | null;
  conteudo: ConteudoSalvo;
  erros: string[];
  versaoBase?: number | null;
}

export interface ResultadoSalvarEvolucao {
  id: string;
  versao: number;
  status: StatusEvolucao;
  criado: boolean;
}

export interface DestinatarioEnvio {
  medicoId: string;
  especialidade: "obstetra" | "pediatra" | "outro";
  nome: string;
  email: string;
}

export interface DadosEnvioEvolucao {
  relatorioId: string;
  tipo: TipoEvolucao;
  status: StatusEvolucao;
  conteudo: ConteudoSalvo;
  destinatarios: DestinatarioEnvio[];
  /** Nomes que o assunto e o nome do anexo nunca podem ter. */
  nomesProibidos: string[];
  config: { tratamento?: string; coordenacao?: string; contato?: string };
  textos: { assunto: string | null; corpo: string | null };
}

export interface PedidoRegistroEnvio {
  relatorioId: string;
  pdfPath: string | null;
  enviados: { especialidade: string; medicoId: string; enviadoEm: string }[];
  erro?: string | null;
}

export interface EvolucaoRepositorio {
  listar(situacao: "abertas" | "todas"): Promise<ListaEvolucoes>;
  base(acompanhamentoId: string): Promise<BaseEvolucao>;
  obter(relatorioId: string): Promise<EvolucaoDetalhe>;
  salvar(pedido: PedidoSalvarEvolucao): Promise<ResultadoSalvarEvolucao>;
  /** Entrega para a coordenação e devolve o aviso a despachar (0074); nulo sem texto cadastrado. */
  enviarParaRevisao(
    relatorioId: string,
    versaoBase: number | null,
  ): Promise<AvisoEvolucao | null>;
  devolver(relatorioId: string, motivo: string): Promise<void>;
  /** Aprova e devolve o aviso de retorno à enfermeira (0074); nulo sem login ou sem texto. */
  aprovar(
    relatorioId: string,
    versaoBase: number | null,
  ): Promise<AvisoEvolucao | null>;
  /** Áudios gravados nas visitas do acompanhamento, com leitura auditada (0074). */
  audios(acompanhamentoId: string): Promise<AudiosDoAtendimento>;
  /**
   * Áudios de todos os acompanhamentos da família, inclusive o que está em
   * curso, para a ficha do cliente (0080). Só coordenação e diretoria.
   */
  audiosDaFamilia(familiaId: string): Promise<AudiosDoAtendimento>;
  /** Abre a transcrição: recusa com `transcricao_audio_ativa` desligado (L-04). */
  iniciarTranscricaoAudio(audioId: string): Promise<{ arquivoPath: string }>;
  /** Guarda a transcrição; texto nulo marca a falha do provedor. */
  gravarTranscricaoAudio(audioId: string, texto: string | null): Promise<void>;
  dadosEnvio(relatorioId: string): Promise<DadosEnvioEvolucao>;
  registrarEnvio(pedido: PedidoRegistroEnvio): Promise<void>;
  /** Caminho do PDF no storage privado (evolucoes/<id>.pdf). */
  caminhoPdf(relatorioId: string): Promise<string>;
  /**
   * [15/10] Gera o link curto do relatório aprovado, já gravado em
   * `pdfPath`, e devolve o texto de encaminhamento com @@LINK@@ no lugar
   * do link. O token volta uma vez só.
   */
  compartilhar(
    relatorioId: string,
    pdfPath: string,
  ): Promise<LinkCompartilhado>;
}

/**
 * Aviso interno que o banco gravou em `notificacao` e que o servidor do app
 * despacha pelos canais além do app (0074). O título vem de
 * `mensagem_modelo` e nunca leva nome de paciente.
 */
export interface AvisoEvolucao {
  titulo: string;
  link: string;
  canais: ("app" | "push" | "whatsapp_interno" | "email")[];
  /** Pessoa que recebe; nulo quando o aviso é para a coordenação inteira. */
  usuarioId: string | null;
}

export interface AudioDoAtendimento {
  id: string;
  visitaId: string;
  diaNumero: number;
  data: string;
  duracaoSeg: number | null;
  status: "pendente" | "transcrevendo" | "transcrito" | "erro";
  criadoEm: string;
  /** Atendimento ainda em curso; só a lista da ficha (0080) informa. */
  emCurso?: boolean;
  /** Só vem com `transcricao_audio_ativa` ligado (L-04). */
  transcricao: string | null;
}

export interface AudiosDoAtendimento {
  transcricaoAtiva: boolean;
  urlAssinadaSegundos: number;
  audios: AudioDoAtendimento[];
}

export interface LinkCompartilhado {
  token: string;
  expiraEm: string;
  /** Texto de encaminhamento ao médico com @@LINK@@; nulo sem texto cadastrado. */
  texto: string | null;
}

/** Abertura do link curto pelo médico, sem sessão (public.evolucao_por_link). */
export type AberturaLinkEvolucao =
  | { situacao: "valido"; pdfPath: string }
  | { situacao: "invalido" | "limite" };

export interface LinkEvolucaoRepositorio {
  abrir(token: string, origem: string | null): Promise<AberturaLinkEvolucao>;
}
