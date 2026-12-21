import type { ContaProposta, EnderecoFormulario } from "./tipos-venda";
import type { EstadoSensivel, EstagioP2 } from "./tipos";

/**
 * Tipos do contrato e da cobrança (P31 e P32), no mesmo padrão de
 * tipos-venda.ts: camelCase na tela, datas em texto ISO, dinheiro em
 * centavos. As funções do banco estão em 0019_contrato_cobranca.sql.
 */

// --- Contrato (P31) ---------------------------------------------------------------

export type EtapaContrato =
  | "sem_proposta"
  | "sem_formulario"
  | "aguardando_dados"
  | "formulario_vencido"
  | "aguardando_aprovacao"
  | "pronto_para_gerar"
  | "gerado"
  | "envio_em_andamento"
  | "aguardando_assinatura"
  | "assinado"
  | "cancelado"
  | "distrato";

export type VarianteContrato = "completa" | "presente";

export type PapelAssinante = "gestante" | "kraamzorg" | "testemunha";

export interface Assinante {
  papel: PapelAssinante;
  nome: string | null;
  /** E-mail já mascarado pelo banco ("m***@exemplo.com"). */
  email: string | null;
  temContato: boolean;
}

/** Cobrança como o comercial vê (PRD 13, parcial: só o status). */
export interface CobrancaDoContrato {
  id: string | null;
  parcela: number;
  vencimento: string;
  status: "aberta" | "paga" | "vencida" | "cancelada" | "estornada";
  pagoEm: string | null;
  /** Só financeiro e diretoria. */
  valorCentavos: number | null;
  temLink: boolean | null;
}

export interface SituacaoContrato {
  familia: {
    id: string;
    nome: string;
    estadoSensivel: EstadoSensivel;
    naoContatar: boolean;
  };
  oportunidade: {
    id: string;
    estagioP2: EstagioP2 | null;
    paraQuem: string | null;
  } | null;
  contrato: {
    id: string;
    status: string;
    etapa: EtapaContrato;
    templateVersao: string;
    variante: VarianteContrato;
    conta: ContaProposta | null;
    pdfGerado: boolean;
    formularioRecebidoEm: string | null;
    enviadoEm: string | null;
    assinadoEm: string | null;
    /** Venda antiga assinada fora do sistema (0161): não gera cobrança (0173). */
    assinadoForaDoSistema: boolean;
  } | null;
  assinantes: Assinante[];
  modelo: { versao: string | null; aprovado: boolean };
  cobrancas: CobrancaDoContrato[];
  podeGerar: boolean;
  podeEnviar: boolean;
  podeVerCobranca: boolean;
  sensivel: boolean;
}

/** Qual dos modelos da Kraamzorg o contrato usa (contrato.modelo). */
export type TipoModeloContrato = "padrao" | "gemelar" | "extensao";

/** Forma de pagamento escolhida na ficha de pedido (contrato.forma_pagamento). */
export type FormaPagamento = "pix" | "cartao";

export type EstadoCivil =
  "solteira" | "casada" | "uniao_estavel" | "divorciada" | "separada" | "viuva";

/** Rótulos do estado civil: microcopy de campo, como ROTULOS do contrato. */
export const ROTULO_ESTADO_CIVIL: Record<EstadoCivil, string> = {
  solteira: "Solteira",
  casada: "Casada",
  uniao_estavel: "União estável",
  divorciada: "Divorciada",
  separada: "Separada judicialmente",
  viuva: "Viúva",
};

/**
 * Parágrafo ou item do modelo. "modelos" restringe a padrao, gemelar ou
 * extensao (nulo = todos); "condicoesEspeciais" só entra quando o contrato
 * tem condição especial.
 */
export interface TrechoModelo {
  texto: string;
  modelos: TipoModeloContrato[] | null;
  condicoesEspeciais: boolean;
}

export interface GrupoModelo {
  titulo: string;
  itens: string[];
}

/** Cláusula do modelo de contrato (parametro.contrato_modelo). */
export interface ClausulaModelo {
  titulo: string;
  texto: string;
  paragrafos?: TrechoModelo[];
  itens?: TrechoModelo[];
  paragrafosFinais?: TrechoModelo[];
  grupos?: GrupoModelo[];
  comFrentes?: boolean;
  valores?: boolean;
  somentePresente?: boolean;
}

export interface ModeloContrato {
  versao: string;
  aprovado: boolean;
  titulo: string;
  avisoRascunho: string | null;
  preambulo: string | null;
  profissional: string;
  partes: {
    contratada: string;
    contratante: string;
    pagador: string;
    testemunha: string;
  };
  frentes: string[];
  valores: {
    pacote: string;
    desconto: string;
    taxa: string;
    total: string;
    forma: string;
    formaUmaVez: string;
    formaParcelada: string;
    formaPix: string;
    formaCartao: string;
  };
  clausulas: ClausulaModelo[];
  assinaturas: string;
}

export interface DadosKraamzorgContrato {
  signatarioNome: string;
  signatarioEmail: string;
  razaoSocial: string;
  documento: string;
  endereco: string;
  /** Preenchidos à mão em homologação; CPF e RG nunca no repositório. */
  representanteNome: string;
  representanteDocumento: string;
}

export interface PessoaDoContrato {
  nome: string;
  email: string | null;
  cpf: string;
  endereco: EnderecoFormulario;
  dataNascimento?: string | null;
}

/** Tudo o que o PDF imprime (api.dados_para_contrato). Contém CPF: só no servidor. */
export interface DadosParaContrato {
  contrato: {
    id: string;
    variante: VarianteContrato;
    conta: ContaProposta;
    parcelasMaxSemJuros: number;
    modelo?: TipoModeloContrato;
    formaPagamento?: FormaPagamento | null;
    condicoesEspeciais?: string | null;
    /** [0065] Texto que substitui o corpo de uma cláusula, pelo título, só neste contrato. */
    clausulasAlteradas?: Record<string, string>;
  };
  pacote: {
    nome: string;
    linha: string | null;
    dias: number;
    gemelar: boolean;
    horasPorVisita: number;
  };
  familia: { id: string; enderecoAtendimento: EnderecoFormulario | null };
  contratante: PessoaDoContrato & {
    dataNascimento: string;
    estadoCivil?: EstadoCivil | null;
    profissao?: string | null;
  };
  pagador: PessoaDoContrato | null;
  testemunha: { nome: string; email: string | null } | null;
  modelo: ModeloContrato;
  kraamzorg: DadosKraamzorgContrato;
}

export interface ReservaEnvioContrato {
  contratoId: string;
  pdfPath: string;
  nomeDocumento: string;
  modeloVersao: string | null;
  modeloAprovado: boolean;
  gestante: { nome: string; email: string | null; telefone: string | null };
  testemunha: {
    nome: string;
    email: string | null;
    telefone: string | null;
  } | null;
  kraamzorg: { nome: string; email: string };
}

// --- Cobrança (P32) -----------------------------------------------------------------

export type SituacaoCobranca =
  "aberta" | "vencida" | "paga" | "cancelada" | "estornada";

export interface LinhaCobranca {
  id: string;
  contratoId: string;
  familiaId: string;
  familiaNome: string;
  parcela: number;
  valorCentavos: number;
  vencimento: string;
  situacao: SituacaoCobranca;
  pagoEm: string | null;
  valorPagoCentavos: number | null;
  metodo: string | null;
  parcelasCartao: number | null;
  temLink: boolean;
  notaStatus: string | null;
}

export interface ResumoCobrancas {
  abertas: number;
  vencidas: number;
  pagas: number;
  aReceberCentavos: number;
  recebidoCentavos: number;
}

export interface ListaCobrancas {
  resumo: ResumoCobrancas;
  cobrancas: LinhaCobranca[];
}

export interface CobrancaDetalhe {
  id: string;
  contratoId: string;
  contratoStatus: string;
  familiaId: string;
  familiaNome: string;
  pagadorNome: string | null;
  parcela: number;
  valorCentavos: number;
  vencimento: string;
  situacao: SituacaoCobranca;
  pagoEm: string | null;
  valorPagoCentavos: number | null;
  metodo: string | null;
  parcelasCartao: number | null;
  parcelasContrato: number;
  parcelasMax: number | null;
  acimaDoLimite: boolean;
  linkPagamento: string | null;
  /** "arquivo" (baixa manual, no storage), "recibo" (InfinitePay) ou nulo. */
  comprovante: "arquivo" | "recibo" | null;
  reciboUrl: string | null;
  /** Caminho do comprovante da baixa manual no armazenamento privado. */
  comprovantePath: string | null;
  nota: { status: string; numero: string | null } | null;
  podeGerarLink: boolean;
  podeBaixarManual: boolean;
  /** Tamanho máximo do comprovante da baixa manual (parametro.cobranca). */
  comprovanteMaxBytes: number | null;
}

/** O que o servidor precisa para pedir o link à InfinitePay. Sem CPF. */
export interface DadosLinkPagamento {
  cobrancaId: string;
  contratoId: string;
  familiaId: string;
  valorCentavos: number;
  parcelas: number;
  parcelasMax: number;
  acimaDoLimite: boolean;
  descricao: string;
  cliente: { nome: string; email: string | null; telefone: string | null };
}

export interface PedidoBaixaManual {
  cobrancaId: string;
  valorPagoCentavos: number;
  comprovantePath: string;
  motivo: string;
}

// --- Pedido de venda (ficha, 0051) ----------------------------------------------------

export interface PedidoVenda {
  familia: {
    id: string;
    nome: string;
    dpp: string | null;
    gemelar: boolean;
    estadoSensivel: EstadoSensivel;
    naoContatar: boolean;
    cidade: { nome: string; uf: string; taxaCentavos: number } | null;
  };
  oportunidade: {
    id: string;
    estagioP1: string | null;
    estagioP2: EstagioP2 | null;
    paraQuem: string | null;
  } | null;
  pessoas: { id: string; nome: string; papel: string }[];
  contrato: {
    id: string;
    status: string;
    etapa: EtapaContrato;
    ficha: boolean;
    modelo: TipoModeloContrato | null;
    formaPagamento: FormaPagamento | null;
    condicoesEspeciais: string | null;
    pacoteVersaoId: string;
    conta: ContaProposta;
    aprovadoEm: string | null;
    aprovadoPorNome: string | null;
    formulario: { situacao: string; expiraEm: string | null };
    pdfGerado: boolean;
    enviadoEm: string | null;
    assinadoEm: string | null;
  } | null;
  /** A ficha recebida, com CPF e e-mail mascarados pelo banco. */
  ficha: {
    recebidaEm: string | null;
    contratante: {
      nome: string;
      email: string | null;
      cpf: string | null;
      estadoCivil: EstadoCivil | null;
      profissao: string | null;
      cidade: string | null;
      uf: string | null;
    };
    pagador: { nome: string; email: string | null } | null;
  } | null;
  cobranca: {
    id: string;
    status: string;
    valorCentavos: number;
    temLink: boolean;
    pagoEm: string | null;
    metodo: string | null;
  } | null;
  pacotes: {
    pacoteVersaoId: string;
    nome: string;
    dias: number;
    gemelar: boolean;
    horasPorVisita: number;
    valorCentavos: number;
    parcelasMaxSemJuros: number;
    taxaCentavos: number;
  }[];
  pixDescontoPct: number;
  sensivel: boolean;
}

export interface PedidoLinkFicha {
  oportunidadeId: string;
  paraQuem: "propria" | "presente";
  pagadorPessoaId: string | null;
  pagadorNome: string | null;
  gestanteNome: string | null;
}

export interface RevisaoPedido {
  contratoId: string;
  pacoteVersaoId: string;
  formaPagamento: FormaPagamento;
  modelo: TipoModeloContrato;
  taxaCentavos: number;
  /** Nulo: o desconto da regra (Pix). */
  descontoCentavos: number | null;
  condicoesEspeciais: string | null;
  motivo: string;
}

/** Uma cláusula do modelo na tela do pedido (0065): o texto do modelo e o trocado, se houver. */
export interface ClausulaDoPedido {
  titulo: string;
  /** Corpo da cláusula no modelo, com as variáveis ({total}...) e parágrafos separados por linha em branco. */
  textoModelo: string;
  textoAlterado: string | null;
  /** Bloco de valores (pacote, taxa, total): calculado, fica fora do texto editável. */
  comValores: boolean;
}

/** api.clausulas_do_pedido: cláusulas do contrato e se a diretoria pode trocar o texto agora. */
export interface ClausulasDoPedido {
  contratoId: string;
  versaoModelo: string;
  /** Ficha recebida, antes do contrato e da cobrança. */
  editavel: boolean;
  /** Só a diretoria troca texto de cláusula. */
  podeAlterar: boolean;
  maxCaracteres: number;
  clausulas: ClausulaDoPedido[];
}

export interface AlteracaoClausula {
  contratoId: string;
  titulo: string;
  /** Nulo ou vazio: volta ao texto do modelo. */
  texto: string | null;
  motivo: string;
}

/** Cobrança do pedido (api.pedido_cobranca): dados do link e se ele já existe. */
export interface CobrancaPedido extends DadosLinkPagamento {
  status: string;
  temLink: boolean;
}
