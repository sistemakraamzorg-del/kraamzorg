import type { Papel } from "@/lib/auth/papeis";
import { Constants } from "@/lib/db/types";
import type { EstagioP1, EstagioP2, NumeroPipeline } from "@/lib/dados/tipos";
import type { EstadoAcompanhamento } from "@/lib/dados/tipos-operacao";
import type {
  ClassificacaoNps,
  EstagioPosVenda,
} from "@/lib/dados/tipos-ocorrencia";
import { rotulo } from "@/lib/rotulos-a-confirmar";

/**
 * Estágios e transições dos pipelines 1 e 2 (P15, PRD 7.1 e 7.2). Espelha
 * `supabase/migrations/0006_maquinas_estado.sql` (tabela
 * `transicao_permitida`) e `src/lib/dados/demonstracao/transicoes.json`: se
 * uma migration nova mudar a tabela, este arquivo precisa acompanhar (fora
 * da pasta do módulo, então não dá para importar direto). [v4.8] A 0071b
 * acrescentou a espera do pré-natal e a ordem consulta realizada, bebê
 * nasceu, enfermeira designada; a única linha do banco que a tela deixou de
 * oferecer é "consulta_realizada → enfermeira_designada".
 *
 * A tela mostra em "Mover para" só o que está aqui: quem chama confere
 * `podeVerTransicao` para não oferecer um botão que o próprio papel não vai
 * conseguir confirmar, mas quem barra de verdade é sempre
 * `privado.transicionar` no banco (PRD 7, invariante 1).
 */

export const ORDEM_P1: readonly EstagioP1[] = [
  "novo",
  "em_conversa_ia",
  "qualificado",
  "sessao_venda_agendada",
  "sessao_venda_realizada",
  "nutricao",
  "nao_qualificado",
  "fora_de_cobertura",
  "perdido",
];

export const ORDEM_P2: readonly EstagioP2[] = [
  "proposta_enviada",
  "em_negociacao",
  "ganho",
  "contrato_gerado",
  "aguardando_assinatura",
  "assinado",
  "cobranca_gerada",
  "pagamento_confirmado",
  "nota_fiscal_emitida",
  // [v4.8] espera das 34 semanas, do fechamento até o agendamento do pré-natal
  "aguardando_consulta_prenatal",
  "consulta_prenatal_agendada",
  "consulta_realizada",
  "aguardando_nascimento",
  // [v4.8] a designação vem depois do nascimento (PRD 7.2, D-24 e D-25)
  "bebe_nasceu",
  "enfermeira_designada",
  "aguardando_alta",
  "atendimento_liberado",
  "intercorrencia",
  "perdido",
  "cancelado",
  "distrato",
];

export const ROTULO_ESTAGIO_P1: Record<EstagioP1, string> = {
  novo: "Novo",
  em_conversa_ia: "Em conversa",
  qualificado: "Qualificado",
  sessao_venda_agendada: "Sessão agendada",
  sessao_venda_realizada: "Sessão realizada",
  nutricao: "Nutrição",
  nao_qualificado: "Não qualificado",
  fora_de_cobertura: "Fora de cobertura",
  // "Não seguiu" à espera do Leonardo: "perda" já nomeia a perda
  // gestacional no mesmo sistema (voz.md, seção 7). O enum não muda.
  perdido: rotulo("estagioPerdido"),
};

export const ROTULO_ESTAGIO_P2: Record<EstagioP2, string> = {
  proposta_enviada: "Proposta enviada",
  em_negociacao: "Negociação",
  // ficha de pedido (0051): ganho é o pedido de venda; pagamento_confirmado
  // só chega com contrato assinado e pago, a venda realizada
  ganho: "Pedido de venda",
  contrato_gerado: "Contrato gerado",
  aguardando_assinatura: "Aguardando assinatura",
  assinado: "Assinado",
  cobranca_gerada: "Cobrança gerada",
  pagamento_confirmado: "Venda realizada",
  nota_fiscal_emitida: "Nota fiscal emitida",
  aguardando_consulta_prenatal: "Aguardando consulta pré-natal",
  consulta_prenatal_agendada: "Consulta pré-natal agendada",
  consulta_realizada: "Consulta realizada",
  enfermeira_designada: "Enfermeira designada",
  aguardando_nascimento: "Aguardando nascimento",
  bebe_nasceu: "Bebê nasceu",
  aguardando_alta: "Aguardando alta",
  atendimento_liberado: "Atendimento liberado",
  perdido: rotulo("estagioPerdido"),
  cancelado: "Cancelado",
  distrato: "Distrato",
  intercorrencia: "Intercorrência",
};

/**
 * Pipeline 3 (atendimento, PRD 7.3) e pipeline 4 (pós-venda, PRD 7.4):
 * colunas só de leitura. O estado muda por registros e automações, nunca por
 * arrastar, então aqui não há tabela de transições.
 */
export const ORDEM_P3: readonly EstadoAcompanhamento[] = [
  "aguardando",
  "ativo",
  "em_execucao",
  "ultima_visita_realizada",
  "pendencias",
  "encerrado",
  "suspenso",
  "interrompido_familia",
  "interrompido_clinico",
  "intercorrencia",
];

export const ROTULO_ESTADO_ACOMPANHAMENTO: Record<
  EstadoAcompanhamento,
  string
> = {
  aguardando: "Aguardando início",
  ativo: "Ativo",
  em_execucao: "Em execução",
  ultima_visita_realizada: "Última visita realizada",
  pendencias: "Pendências",
  encerrado: "Encerrado",
  suspenso: "Suspenso",
  interrompido_familia: "Interrompido pela família",
  interrompido_clinico: "Interrompido por decisão clínica",
  intercorrencia: "Intercorrência",
};

export const ORDEM_P4: readonly EstagioPosVenda[] = [
  "protocolo_ultimo_dia_concluido",
  "pesquisa_enviada",
  "pesquisa_respondida",
  "classificado",
  "acao_executada",
  "arquivado",
];

export const ROTULO_ESTAGIO_P4: Record<EstagioPosVenda, string> = {
  protocolo_ultimo_dia_concluido: "Último dia concluído",
  pesquisa_enviada: "Pesquisa enviada",
  pesquisa_respondida: "Pesquisa respondida",
  classificado: "Classificado",
  acao_executada: "Ação executada",
  arquivado: "Arquivado",
};

export const ROTULO_CLASSIFICACAO_NPS: Record<ClassificacaoNps, string> = {
  promotor: "Promotor",
  neutro: "Neutro",
  detrator: "Detrator",
};

export function rotuloEstagio(
  pipeline: NumeroPipeline,
  estagio: EstagioP1 | EstagioP2,
): string {
  return pipeline === 1
    ? ROTULO_ESTAGIO_P1[estagio as EstagioP1]
    : ROTULO_ESTAGIO_P2[estagio as EstagioP2];
}

interface Transicao {
  de: string;
  para: string;
  /** null: qualquer papel ativo (perfis comerciais) pode confirmar. */
  papelMinimo: Papel | null;
}

/** Cópia de `transicao_permitida` para as máquinas p1 e p2 (0006, seção 7.1 e 7.2). */
const TRANSICOES_P1: readonly Transicao[] = [
  { de: "novo", para: "em_conversa_ia", papelMinimo: "comercial" },
  { de: "novo", para: "nao_qualificado", papelMinimo: "comercial" },
  { de: "novo", para: "fora_de_cobertura", papelMinimo: "comercial" },
  { de: "novo", para: "nutricao", papelMinimo: "comercial" },
  { de: "novo", para: "perdido", papelMinimo: "comercial" },
  { de: "em_conversa_ia", para: "qualificado", papelMinimo: "comercial" },
  { de: "em_conversa_ia", para: "nao_qualificado", papelMinimo: "comercial" },
  { de: "em_conversa_ia", para: "fora_de_cobertura", papelMinimo: "comercial" },
  { de: "em_conversa_ia", para: "nutricao", papelMinimo: "comercial" },
  { de: "em_conversa_ia", para: "perdido", papelMinimo: "comercial" },
  {
    de: "qualificado",
    para: "sessao_venda_agendada",
    papelMinimo: "comercial",
  },
  { de: "qualificado", para: "nutricao", papelMinimo: "comercial" },
  { de: "qualificado", para: "perdido", papelMinimo: "comercial" },
  { de: "qualificado", para: "fora_de_cobertura", papelMinimo: "comercial" },
  {
    de: "sessao_venda_agendada",
    para: "sessao_venda_realizada",
    papelMinimo: "comercial",
  },
  {
    de: "sessao_venda_agendada",
    para: "qualificado",
    papelMinimo: "comercial",
  },
  { de: "nutricao", para: "em_conversa_ia", papelMinimo: "comercial" },
  { de: "nutricao", para: "qualificado", papelMinimo: "comercial" },
  {
    de: "nutricao",
    para: "sessao_venda_agendada",
    papelMinimo: "comercial",
  },
  // 0079 (D-23): quem estava em nutrição e conta que fechou com outra empresa
  { de: "nutricao", para: "perdido", papelMinimo: "comercial" },
  { de: "perdido", para: "em_conversa_ia", papelMinimo: "comercial" },
  { de: "nao_qualificado", para: "em_conversa_ia", papelMinimo: "comercial" },
  { de: "fora_de_cobertura", para: "em_conversa_ia", papelMinimo: "comercial" },
];

const TRANSICOES_P2: readonly Transicao[] = [
  // entrada vinda do P1
  {
    de: "sessao_venda_realizada",
    para: "proposta_enviada",
    papelMinimo: "comercial",
  },
  { de: "qualificado", para: "proposta_enviada", papelMinimo: "comercial" },
  { de: "nutricao", para: "proposta_enviada", papelMinimo: "comercial" },
  // pedido de venda direto do P1 (0051: cartão-presente e família que decide
  // sem sessão)
  { de: "novo", para: "ganho", papelMinimo: "comercial" },
  { de: "em_conversa_ia", para: "ganho", papelMinimo: "comercial" },
  { de: "qualificado", para: "ganho", papelMinimo: "comercial" },
  { de: "sessao_venda_agendada", para: "ganho", papelMinimo: "comercial" },
  { de: "sessao_venda_realizada", para: "ganho", papelMinimo: "comercial" },
  { de: "nutricao", para: "ganho", papelMinimo: "comercial" },
  // linha principal (0006: "automatica" só isenta o usuário quando a
  // chamada vem do sistema; com sessão, continua exigindo o papel_minimo,
  // então entra aqui também, ver docs/sessoes/p15-p17-pipeline.md item 1)
  { de: "proposta_enviada", para: "em_negociacao", papelMinimo: "comercial" },
  { de: "em_negociacao", para: "ganho", papelMinimo: "comercial" },
  { de: "ganho", para: "contrato_gerado", papelMinimo: "comercial" },
  {
    de: "contrato_gerado",
    para: "aguardando_assinatura",
    papelMinimo: "comercial",
  },
  { de: "aguardando_assinatura", para: "assinado", papelMinimo: "comercial" },
  { de: "assinado", para: "cobranca_gerada", papelMinimo: "financeiro" },
  {
    de: "cobranca_gerada",
    para: "pagamento_confirmado",
    papelMinimo: "financeiro",
  },
  {
    de: "pagamento_confirmado",
    para: "nota_fiscal_emitida",
    papelMinimo: "financeiro",
  },
  // [v4.8] quem fecha antes das 34 semanas espera aqui; a entrada é
  // movimentação da equipe (0071b). Vem antes da linha de baixo para o
  // botão "Próximo passo" sugerir a espera.
  {
    de: "nota_fiscal_emitida",
    para: "aguardando_consulta_prenatal",
    papelMinimo: "coordenacao",
  },
  {
    de: "aguardando_consulta_prenatal",
    para: "consulta_prenatal_agendada",
    papelMinimo: "coordenacao",
  },
  {
    de: "nota_fiscal_emitida",
    para: "consulta_prenatal_agendada",
    papelMinimo: "coordenacao",
  },
  {
    de: "consulta_prenatal_agendada",
    para: "consulta_realizada",
    papelMinimo: "coordenacao",
  },
  // [v4.8] ordem nova: consulta realizada, bebê nasceu, enfermeira designada.
  // "consulta_realizada → enfermeira_designada" continua no banco para as
  // famílias do caminho antigo, mas a tela não oferece mais: a designação
  // só entra depois do nascimento (PRD 7.2 e 6.5).
  {
    de: "consulta_realizada",
    para: "aguardando_nascimento",
    papelMinimo: "coordenacao",
  },
  {
    de: "aguardando_nascimento",
    para: "bebe_nasceu",
    papelMinimo: "coordenacao",
  },
  {
    de: "bebe_nasceu",
    para: "enfermeira_designada",
    papelMinimo: "coordenacao",
  },
  {
    de: "enfermeira_designada",
    para: "aguardando_alta",
    papelMinimo: "coordenacao",
  },
  // caminho antigo: designada antes do parto
  {
    de: "enfermeira_designada",
    para: "aguardando_nascimento",
    papelMinimo: "coordenacao",
  },
  { de: "bebe_nasceu", para: "aguardando_alta", papelMinimo: "coordenacao" },
  {
    de: "aguardando_alta",
    para: "atendimento_liberado",
    papelMinimo: "coordenacao",
  },
  // nota fiscal em paralelo
  {
    de: "pagamento_confirmado",
    para: "aguardando_consulta_prenatal",
    papelMinimo: "coordenacao",
  },
  {
    de: "pagamento_confirmado",
    para: "consulta_prenatal_agendada",
    papelMinimo: "coordenacao",
  },
  // bebe_nasceu a partir de qualquer estágio depois do pagamento (PRD 7.2:
  // "o nascimento pode chegar em qualquer estágio depois de
  // pagamento_confirmado"; protótipo comercial-pipeline.html, PODE.pagamento)
  {
    de: "pagamento_confirmado",
    para: "bebe_nasceu",
    papelMinimo: "coordenacao",
  },
  {
    de: "nota_fiscal_emitida",
    para: "bebe_nasceu",
    papelMinimo: "coordenacao",
  },
  {
    de: "aguardando_consulta_prenatal",
    para: "bebe_nasceu",
    papelMinimo: "coordenacao",
  },
  {
    de: "consulta_prenatal_agendada",
    para: "bebe_nasceu",
    papelMinimo: "coordenacao",
  },
  {
    de: "consulta_realizada",
    para: "bebe_nasceu",
    papelMinimo: "coordenacao",
  },
  {
    de: "enfermeira_designada",
    para: "bebe_nasceu",
    papelMinimo: "coordenacao",
  },
  // desvio perdido: venda perdida antes do ganho
  { de: "proposta_enviada", para: "perdido", papelMinimo: "comercial" },
  { de: "em_negociacao", para: "perdido", papelMinimo: "comercial" },
  // desvio cancelado: fechamento desfeito antes da assinatura
  { de: "ganho", para: "cancelado", papelMinimo: "comercial" },
  { de: "contrato_gerado", para: "cancelado", papelMinimo: "comercial" },
  { de: "aguardando_assinatura", para: "cancelado", papelMinimo: "comercial" },
  // desvio distrato: contrato assinado desfeito, decisão da diretoria
  { de: "assinado", para: "distrato", papelMinimo: "diretoria" },
  { de: "cobranca_gerada", para: "distrato", papelMinimo: "diretoria" },
  { de: "pagamento_confirmado", para: "distrato", papelMinimo: "diretoria" },
  { de: "nota_fiscal_emitida", para: "distrato", papelMinimo: "diretoria" },
  {
    de: "aguardando_consulta_prenatal",
    para: "distrato",
    papelMinimo: "diretoria",
  },
  {
    de: "consulta_prenatal_agendada",
    para: "distrato",
    papelMinimo: "diretoria",
  },
  { de: "consulta_realizada", para: "distrato", papelMinimo: "diretoria" },
  { de: "enfermeira_designada", para: "distrato", papelMinimo: "diretoria" },
  { de: "aguardando_nascimento", para: "distrato", papelMinimo: "diretoria" },
  { de: "bebe_nasceu", para: "distrato", papelMinimo: "diretoria" },
  { de: "aguardando_alta", para: "distrato", papelMinimo: "diretoria" },
  // desvio intercorrencia: entra de qualquer estágio ativo, qualquer papel
  // (0006: "qualquer pessoa com papel, ou o sistema"; papel_minimo nulo)
  {
    de: "proposta_enviada",
    para: "intercorrencia",
    papelMinimo: null,
  },
  { de: "em_negociacao", para: "intercorrencia", papelMinimo: null },
  { de: "ganho", para: "intercorrencia", papelMinimo: null },
  { de: "contrato_gerado", para: "intercorrencia", papelMinimo: null },
  {
    de: "aguardando_assinatura",
    para: "intercorrencia",
    papelMinimo: null,
  },
  { de: "assinado", para: "intercorrencia", papelMinimo: null },
  { de: "cobranca_gerada", para: "intercorrencia", papelMinimo: null },
  {
    de: "pagamento_confirmado",
    para: "intercorrencia",
    papelMinimo: null,
  },
  {
    de: "nota_fiscal_emitida",
    para: "intercorrencia",
    papelMinimo: null,
  },
  {
    de: "aguardando_consulta_prenatal",
    para: "intercorrencia",
    papelMinimo: null,
  },
  {
    de: "consulta_prenatal_agendada",
    para: "intercorrencia",
    papelMinimo: null,
  },
  {
    de: "consulta_realizada",
    para: "intercorrencia",
    papelMinimo: null,
  },
  {
    de: "enfermeira_designada",
    para: "intercorrencia",
    papelMinimo: null,
  },
  {
    de: "aguardando_nascimento",
    para: "intercorrencia",
    papelMinimo: null,
  },
  { de: "bebe_nasceu", para: "intercorrencia", papelMinimo: null },
  { de: "aguardando_alta", para: "intercorrencia", papelMinimo: null },
  // saída de intercorrencia: só de volta ao que existia antes, só coordenação
  {
    de: "intercorrencia",
    para: "proposta_enviada",
    papelMinimo: "coordenacao",
  },
  { de: "intercorrencia", para: "em_negociacao", papelMinimo: "coordenacao" },
  { de: "intercorrencia", para: "ganho", papelMinimo: "coordenacao" },
  { de: "intercorrencia", para: "contrato_gerado", papelMinimo: "coordenacao" },
  {
    de: "intercorrencia",
    para: "aguardando_assinatura",
    papelMinimo: "coordenacao",
  },
  { de: "intercorrencia", para: "assinado", papelMinimo: "coordenacao" },
  { de: "intercorrencia", para: "cobranca_gerada", papelMinimo: "coordenacao" },
  {
    de: "intercorrencia",
    para: "pagamento_confirmado",
    papelMinimo: "coordenacao",
  },
  {
    de: "intercorrencia",
    para: "nota_fiscal_emitida",
    papelMinimo: "coordenacao",
  },
  {
    de: "intercorrencia",
    para: "aguardando_consulta_prenatal",
    papelMinimo: "coordenacao",
  },
  {
    de: "intercorrencia",
    para: "consulta_prenatal_agendada",
    papelMinimo: "coordenacao",
  },
  {
    de: "intercorrencia",
    para: "consulta_realizada",
    papelMinimo: "coordenacao",
  },
  {
    de: "intercorrencia",
    para: "enfermeira_designada",
    papelMinimo: "coordenacao",
  },
  {
    de: "intercorrencia",
    para: "aguardando_nascimento",
    papelMinimo: "coordenacao",
  },
  { de: "intercorrencia", para: "bebe_nasceu", papelMinimo: "coordenacao" },
  {
    de: "intercorrencia",
    para: "aguardando_alta",
    papelMinimo: "coordenacao",
  },
];

/**
 * Estágios do P2 que o banco só deixa mudar junto com o contrato e o
 * pagamento de verdade (0019, api.transicionar: venda:estagio_so_pelo_fluxo).
 * Mover por clique dá erro 42501, que a tela lê como "sem permissão".
 */
export const ESTAGIOS_P2_SO_PELO_FLUXO: readonly string[] = [
  "contrato_gerado",
  "aguardando_assinatura",
  "assinado",
  "cobranca_gerada",
  "pagamento_confirmado",
];

export interface DestinoTransicao {
  estagio: EstagioP1 | EstagioP2;
  rotulo: string;
  /** true quando esta tela ainda não sabe se o papel confirma (cosmético). */
  papelMinimo: Papel | null;
}

/**
 * Destinos válidos a partir do estágio atual (para o menu "Mover para").
 * Não decide permissão: só evita oferecer um caminho que o banco vai
 * recusar de qualquer jeito (PRD 7, "o sistema recusa transição não
 * prevista").
 */
export function destinosPermitidos(
  pipeline: NumeroPipeline,
  de: EstagioP1 | EstagioP2 | null,
): DestinoTransicao[] {
  if (!de) return [];
  const tabela = pipeline === 1 ? TRANSICOES_P1 : TRANSICOES_P2;
  return tabela
    .filter(
      (t) =>
        t.de === de &&
        // volta de intercorrência fica como estava (o banco decide)
        !(
          pipeline === 2 &&
          de !== "intercorrencia" &&
          ESTAGIOS_P2_SO_PELO_FLUXO.includes(t.para)
        ),
    )
    .map((t) => ({
      estagio: t.para as EstagioP1 | EstagioP2,
      rotulo: rotuloEstagio(pipeline, t.para as EstagioP1 | EstagioP2),
      papelMinimo: t.papelMinimo,
    }));
}

/**
 * Cosmético: esconde uma opção que o papel logado quase certamente não vai
 * conseguir confirmar, para o menu não ficar cheio de botões que o banco
 * recusaria. Espelha frouxamente `privado.transicionar` (0006): diretoria
 * substitui qualquer papel, exceto saindo de `intercorrencia`; coordenação
 * substitui `enfermeira`. A defesa de verdade é sempre o banco.
 */
export function papelProvavelmenteConfirma(
  papeis: readonly Papel[],
  papelMinimo: Papel | null,
  de: EstagioP1 | EstagioP2 | null,
): boolean {
  if (papelMinimo === null) return true;
  if (papeis.includes(papelMinimo)) return true;
  if (de !== "intercorrencia" && papeis.includes("diretoria")) return true;
  if (papelMinimo === "enfermeira" && papeis.includes("coordenacao"))
    return true;
  return false;
}

export const MOTIVOS_PERDA = Constants.public.Enums.motivo_perda;

export const ROTULO_MOTIVO_PERDA: Record<
  (typeof MOTIVOS_PERDA)[number],
  string
> = {
  fora_de_cobertura: "Fora da área atendida",
  preco: "Preço",
  sem_disponibilidade: "Sem disponibilidade na data",
  achou_que_nao_precisaria: "Achou que não ia precisar",
  optou_outro_servico: "Optou por outro serviço",
  parceiro_nao_aprovou: "O parceiro não aprovou",
  sem_resposta: "Parou de responder",
  familia_assumiu: "A família decidiu assumir sozinha",
  perda_gestacional: "Perda gestacional",
  nao_contatar: "Pediu para não ser mais contatada",
  sem_interesse: "Sem interesse no serviço",
  outro: "Outro motivo",
};

export const ORIGENS_LEAD = Constants.public.Enums.origem_lead;
export type OrigemLead = (typeof ORIGENS_LEAD)[number];

export const ROTULO_ORIGEM_LEAD: Record<(typeof ORIGENS_LEAD)[number], string> =
  {
    instagram_organico: "Instagram (orgânico)",
    meta_ads: "Meta Ads",
    google: "Google",
    site: "Site",
    indicacao_medica: "Indicação médica",
    indicacao_obstetra: "Indicação do obstetra",
    indicacao_pediatra: "Indicação do pediatra",
    indicacao_cliente: "Indicação de cliente",
    indicacao_amigo: "Indicação de amigo ou família",
    presente: "Presente de padrinhos",
    evento: "Evento",
    outro: "Outro",
    desconhecida: "Não informada",
  };

/**
 * [v4.8] D-26: o que o cadastro oferece. "Indicação médica" sai da lista (no
 * lugar dela entram a do obstetra e a do pediatra) e continua no enum só
 * para as famílias já cadastradas.
 */
export const ORIGENS_LEAD_FORMULARIO: readonly OrigemLead[] =
  ORIGENS_LEAD.filter((origem) => origem !== "indicacao_medica");

/** Tamanho do texto livre de "Outro" (o mesmo limite da coluna, 0072b). */
export const ORIGEM_OUTRO_MAXIMO = 200;

/**
 * O que vai em `familia.origem_outro`: o texto livre, sem espaço nas pontas,
 * só quando a origem é "outro"; nas demais, e em branco, nulo. O texto
 * nunca vira valor de enum.
 */
export function origemOutroParaGravar(
  origem: OrigemLead,
  texto: string | null | undefined,
): string | null {
  if (origem !== "outro") return null;
  return texto?.trim() || null;
}

/** Rótulo da origem para a tela: "Outro: palestra na maternidade". */
export function rotuloOrigemLead(
  origem: OrigemLead,
  origemOutro?: string | null,
): string {
  const livre = origemOutroParaGravar(origem, origemOutro);
  return livre
    ? `${ROTULO_ORIGEM_LEAD[origem]}: ${livre}`
    : ROTULO_ORIGEM_LEAD[origem];
}

export const PAPEIS_PESSOA = Constants.public.Enums.papel_pessoa;

export const ROTULO_PAPEL_PESSOA: Record<
  (typeof PAPEIS_PESSOA)[number],
  string
> = {
  mae: "Mãe",
  parceiro: "Parceiro ou parceira",
  acompanhante: "Acompanhante",
  responsavel: "Responsável",
  presenteador: "Quem está presenteando",
};

/**
 * Próximo passo da linha principal de cada cartão, em frase de quem usa
 * (botão "Próximo passo" do painel de detalhes). Não decide permissão: quem
 * barra de verdade é `privado.transicionar`. Do estágio "Sessão realizada" o
 * passo é montar a proposta, que mora na ficha da família.
 */
export type ProximoPasso =
  | {
      tipo: "mover";
      estagio: EstagioP1 | EstagioP2;
      /** Texto do botão: "Marcar como qualificado". */
      rotuloBotao: string;
      /** Papel mínimo que confirma essa passagem. */
      papelMinimo: Papel | null;
    }
  | { tipo: "proposta"; rotuloBotao: string }
  | { tipo: "contrato"; rotuloBotao: string };

const BOTAO_P1: Partial<Record<EstagioP1, { para: EstagioP1; botao: string }>> =
  {
    novo: { para: "em_conversa_ia", botao: "Iniciar a conversa" },
    em_conversa_ia: { para: "qualificado", botao: "Marcar como qualificado" },
    qualificado: {
      para: "sessao_venda_agendada",
      botao: "Agendar a sessão de venda",
    },
    sessao_venda_agendada: {
      para: "sessao_venda_realizada",
      botao: "Registrar sessão realizada",
    },
    nutricao: { para: "em_conversa_ia", botao: "Retomar a conversa" },
  };

export function proximoPasso(
  pipeline: NumeroPipeline,
  de: EstagioP1 | EstagioP2 | null,
): ProximoPasso | null {
  if (!de) return null;
  if (pipeline === 1) {
    if (de === "sessao_venda_realizada") {
      return { tipo: "proposta", rotuloBotao: "Montar a proposta" };
    }
    const passo = BOTAO_P1[de as EstagioP1];
    if (!passo) return null;
    const regra = TRANSICOES_P1.find(
      (t) => t.de === de && t.para === passo.para,
    );
    return {
      tipo: "mover",
      estagio: passo.para,
      rotuloBotao: passo.botao,
      papelMinimo: regra?.papelMinimo ?? null,
    };
  }
  const regra = TRANSICOES_P2.find(
    (t) =>
      t.de === de &&
      t.para !== "perdido" &&
      t.para !== "cancelado" &&
      t.para !== "distrato" &&
      t.para !== "intercorrencia",
  );
  if (!regra) return null;
  if (ESTAGIOS_P2_SO_PELO_FLUXO.includes(regra.para)) {
    return { tipo: "contrato", rotuloBotao: "Abrir o contrato" };
  }
  return {
    tipo: "mover",
    estagio: regra.para as EstagioP2,
    rotuloBotao: `Avançar para ${rotuloEstagio(2, regra.para as EstagioP2)}`,
    papelMinimo: regra.papelMinimo ?? null,
  };
}
