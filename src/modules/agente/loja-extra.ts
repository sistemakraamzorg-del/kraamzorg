import { garantirDemonstracaoPermitida } from "@/lib/dados/modo";
import {
  CONVERSAS,
  ID_COMERCIAL,
  MENSAGENS,
  TRANSFERENCIAS,
} from "@/lib/dados/demonstracao/fixtures";
import type {
  ClassificacaoNaoLead,
  ItemBaseConhecimento,
  MencaoBruta,
  UltimaIngestao,
} from "./tipos";

/**
 * Loja em memória do modo demonstração, só para o que este módulo
 * acrescenta e a loja da fundação (`src/lib/dados/demonstracao/loja.ts`)
 * não guarda: base de conhecimento (schema `agente`, fora do que
 * `LojaDemonstracao` cobre) e o texto da pausa manual de uma conversa
 * (`conversa.agente_pausa_motivo`, que `ResumoConversa` não expõe).
 *
 * Mesmo padrão de `loja.ts`: nasce fictícia, vive em `globalThis` para
 * sobreviver à recarga de módulo do `next dev`, e só roda em desenvolvimento
 * (`garantirDemonstracaoPermitida`).
 */
export interface LojaAgenteExtra {
  criadaEm: number;
  baseConhecimento: ItemBaseConhecimento[];
  ultimaIngestao: UltimaIngestao | null;
  /** conversaId -> texto da pausa manual ("Assumida por Otávio Lemos às 15:26."). */
  pausaMotivo: Record<string, string>;
  /** transferenciaId -> desfecho escolhido em "Marcar como resolvida". */
  desfecho: Record<string, string>;
  /** transferenciaId -> false quando o aviso ao grupo falhou (faixa vermelha). */
  notificacaoOk: Record<string, boolean>;
  /**
   * [v4.8, D-29] conversaId -> quem atende (`conversa.atendente_perfil_id`).
   * `null` gravado de propósito: a conversa voltou à Isadora e a etiqueta
   * saiu, mesmo que uma transferência antiga ainda diga quem assumiu.
   */
  atendente: Record<string, string | null>;
  /** mensagemId -> quem escreveu (`mensagem.enviada_por_perfil_id`). */
  autorMensagem: Record<string, string>;
  /** Passagens entre colegas (`privado.conversa_mencao`). */
  mencoes: (MencaoBruta & { conversaId: string })[];
  /**
   * [0086] Intenções de envio da resposta manual
   * (`privado.conversa_resposta_intencao`). No banco só o HMAC do texto é
   * guardado; aqui o texto normalizado fica em memória, só na demonstração.
   */
  intencoes: {
    conversaId: string;
    perfilId: string;
    textoNormalizado: string;
    expiraEm: number;
    usada: boolean;
  }[];
}

const CHAVE_GLOBAL = "__kraamzorgLojaAgenteExtra";

function isoDaqui(agora: number, minutos: number): string {
  return new Date(agora + minutos * 60_000).toISOString();
}

function itensIniciais(agora: number): ItemBaseConhecimento[] {
  const base: Omit<ItemBaseConhecimento, "atualizadoEm">[] = [
    {
      id: "bc-institucional",
      tipo: "institucional",
      titulo: "O que é a Kraamzorg Brasil",
      texto:
        "Cuidado pós-parto em casa nos primeiros dias com o bebê, com enfermeira especializada, seguindo o método kraamzorg holandês adaptado para o Brasil.",
      fonte: "Apresentação 2026, p.2",
      status: "aprovado",
      aprovadoPor: "Leonardo (diretoria)",
      aprovadoEm: isoDaqui(agora, -30 * 24 * 60),
    },
    {
      id: "bc-faq-dias",
      tipo: "faq",
      titulo: "Diferença entre 6 e 12 dias",
      texto:
        "O Essencial acompanha 6 dias e o Imersão 12 dias corridos a partir do início efetivo, sempre com visitas diárias da mesma enfermeira de referência.",
      fonte: "FAQ homologada",
      status: "aprovado",
      aprovadoPor: "Leonardo (diretoria)",
      aprovadoEm: isoDaqui(agora, -30 * 24 * 60),
    },
    {
      id: "bc-objecao-doula",
      tipo: "objecao",
      titulo: "Substitui doula?",
      texto:
        "Não. A doula acompanha o parto e o preparo; a Kraamzorg cuida da rotina em casa depois que a família volta para casa com o bebê.",
      fonte: "Treinamento 24/09",
      status: "rascunho",
      aprovadoPor: null,
      aprovadoEm: null,
    },
    {
      id: "bc-cobertura-sp",
      tipo: "cobertura",
      titulo: "Área atendida",
      texto:
        "Hoje o atendimento cobre a cidade de São Paulo e Londrina. Fora dessas praças, a Isadora explica que ainda não há cobertura.",
      fonte: "Apresentação 2026, p.4",
      status: "rascunho",
      aprovadoPor: null,
      aprovadoEm: null,
    },
  ];
  return base.map((item) => ({
    ...item,
    atualizadoEm: isoDaqui(agora, -30 * 24 * 60),
  }));
}

function criarLojaExtra(agora = Date.now()): LojaAgenteExtra {
  return {
    criadaEm: agora,
    baseConhecimento: itensIniciais(agora),
    ultimaIngestao: {
      em: isoDaqui(agora, -2 * 24 * 60),
      ok: true,
      itens: 2,
      erro: null,
    },
    pausaMotivo: {},
    desfecho: {},
    // A conversa que já nasce com a equipe tem etiqueta e autor nas
    // respostas, para a demonstração mostrar os dois sem ninguém clicar.
    atendente: Object.fromEntries(
      CONVERSAS.filter((c) => c.encerradoMotivo).map((c) => [
        c.id,
        ID_COMERCIAL,
      ]),
    ),
    autorMensagem: Object.fromEntries(
      MENSAGENS.flatMap((m, i) =>
        m.enviadoPor === "humano" &&
        CONVERSAS.some((c) => c.id === m.conversaId && c.encerradoMotivo)
          ? [[`msg-${i + 1}`, ID_COMERCIAL]]
          : [],
      ),
    ),
    mencoes: [],
    intencoes: [],
    // Uma transferência nasce com o aviso ao grupo falhado (faixa vermelha,
    // protótipo `comercial-inicio.html`), para o estado ter exemplo na
    // demonstração. As demais seguem "notificacaoOk: true" (loja.ts).
    notificacaoOk: Object.fromEntries(
      TRANSFERENCIAS.filter((t) => t.motivo === "condicao_comercial").map(
        (t) => [t.id, false],
      ),
    ),
  };
}

/** A loja do processo. Lança erro fora de desenvolvimento (`modo.ts`). */
export function obterLojaExtra(): LojaAgenteExtra {
  garantirDemonstracaoPermitida();
  const global = globalThis as unknown as Record<
    string,
    LojaAgenteExtra | undefined
  >;
  global[CHAVE_GLOBAL] ??= criarLojaExtra();
  return global[CHAVE_GLOBAL];
}

/** Só para testes: volta a loja ao estado inicial. */
export function reiniciarLojaExtra(agora?: number): LojaAgenteExtra {
  const global = globalThis as unknown as Record<
    string,
    LojaAgenteExtra | undefined
  >;
  global[CHAVE_GLOBAL] = criarLojaExtra(agora);
  return global[CHAVE_GLOBAL];
}

export const CLASSIFICACOES_NAO_LEAD: readonly ClassificacaoNaoLead[] = [
  "candidata",
  "fornecedor",
  "consultorio",
];
