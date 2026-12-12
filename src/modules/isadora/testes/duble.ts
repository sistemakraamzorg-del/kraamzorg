/* eslint-disable @typescript-eslint/no-explicit-any --
   Dublês de teste: o banco, a UAZAPI e o modelo falam em objetos de forma livre. */
import type { ConfigMotor } from "../config";
import type { BancoAgente, EntradaAgenda, FuncaoAgente, MidiaBaixada, RespostaAgenda } from "../contratos";
import { ESQUEMA_CLASSIFICAR_MENSAGEM, ESQUEMA_CLASSIFICAR_PEDIDO, ESQUEMA_REESCRITA } from "../esquemas";
import type {
  DepMotor,
  ModeloIA,
  PedidoConversa,
  PedidoEstruturado,
  ResultadoConversa,
  ResultadoEstruturado,
} from "../tipos";

/**
 * Dublês do motor nativo: banco em memória, UAZAPI que guarda o que "enviou" e
 * modelo roteirizado. Tudo numa lista só (`eventos`), na ordem em que aconteceu, para
 * os testes de ordem lerem como o teste de conexões do fluxo 3 do n8n lê o JSON.
 * Nenhum dado real: nomes, jids e textos são fictícios.
 */

export const CONVERSA = "33333333-3333-4333-8333-333333333333";
export const MENSAGEM = "44444444-4444-4444-8444-444444444444";
export const JID = "000000000001@s.whatsapp.net";
export const GRUPO = "000000000-teste-comercial@g.us";
export const PLANTAO = "5511900000003";

export const CONFIG: ConfigMotor = {
  motor: "nativo",
  agrupamentoSegundos: 20,
  execucaoExpiraSegundos: 420,
  varredura: { minutosSemResposta: 5, janelaHoras: 24, tentativasMax: 3, lote: 20 },
  envio: {
    maxBlocos: 4,
    tamanhoAlvo: 220,
    digitacaoMinMs: 1500,
    digitacaoMaxMs: 4500,
    pausaMinMs: 800,
    pausaMaxMs: 2200,
  },
  modelo: {
    maxIteracoes: 10,
    maxTokens: 4096,
    maxTokensClassificador: 2048,
    historicoMensagens: 30,
    historicoClassificador: 12,
    esforco: "medium",
    esforcoClassificador: "low",
    imagensMax: 0,
    imagemMaxBytes: 0,
  },
  textos: {
    resumoIaForaDoAr: "IA fora do ar, responder a família",
    linhaMidia: "[a família enviou {midia} com a legenda: {legenda}; a equipe já foi avisada]",
    nomesMidia: { imagem: "uma foto", video: "um vídeo", documento: "um documento", padrao: "um arquivo" },
    linhaFoto: "[a família enviou {midia} com a legenda: {legenda}. A imagem segue junto, só como contexto]",
    linhaFotoSemLegenda: "[a família enviou {midia}, sem legenda. A imagem segue junto, só como contexto]",
    prefixoEquipe: "[Mensagem enviada pela equipe humana da Kraamzorg] ",
    grupoReservaJid: "000000000-teste-reserva@g.us",
    grupoReservaTexto: '[NÃO REGISTRADO NO SISTEMA] Possível alerta de saúde · {telefone} · "{texto_familia}"',
    contextoTitulo: "Contexto desta conversa agora (informação do sistema, não é fala da família):",
    contextoRemissao: '({variavel}, no bloco "Contexto desta conversa")',
    historicoAnteriorTitulo: "Mensagens da Kraamzorg que vêm antes do histórico abaixo (a família está respondendo a elas):",
    instrucaoAposSaude: "A coordenação já foi acionada. Não faça mais nada nesta conversa e responda apenas [SILENCIO].",
    resumoTetoExecucoes: "Volume de mensagens fora do comum nesta conversa. A Isadora parou de responder por enquanto. Ler a conversa e assumir o atendimento",
  },
};

const PLANOS = [
  { nome: "Essencial", valor_centavos: 420000, parcelas: 3, parcela_centavos: 140000 },
  { nome: "Imersão", valor_centavos: 630000, parcelas: 3, parcela_centavos: 210000 },
  { nome: "Continuado", valor_centavos: 810000, parcelas: 3, parcela_centavos: 270000 },
];
const LISTAS = {
  palavras_evitadas: ["mãezinha", "mamãe", "papai", "amiga", "cura", "milagre", "garantimos"],
  promessas: ["vai dar tudo certo", "resultado garantido", "garantimos"],
  escassez: ["última vaga", "imperdível", "corre"],
  pedido_dado: ["cpf", "rg", "endereço", "cep", "data de nascimento", "e-mail", "documento", "documentos"],
  negar_assistente: ["sou humana", "não sou um robô", "não sou assistente virtual"],
  palavras_condicao: ["desconto", "pix", "à vista", "cupom", "parcela"],
};

export const FICHA = {
  ok: true,
  ficha: "Nome: Ana\nSemanas hoje: 30s0d",
  data_hora: "quinta-feira, 24/09/2026, 19:40",
  planos: "Essencial, 6 dias",
  valores_permitidos: "R$ 4.200",
  pdf_status: "ainda não enviado",
  valor: {
    essencial: "R$ 4.200",
    imersao: "R$ 6.300",
    continuado: "R$ 8.100",
    gemelar_essencial: "R$ 5.400",
    gemelar_continuado: "R$ 10.300",
    minimo: "R$ 4.200",
  },
  parcela: { continuado: "3x de R$ 2.700" },
  pagina: { filho_unico: "7", gemelar: "8" },
  validador: {
    planos: PLANOS,
    taxas_centavos: [],
    valor_minimo_centavos: 420000,
    listas: LISTAS,
    motivo_em_curso: null,
    quer_contratar: false,
  },
  pdf: {
    url: "https://exemplo-nao-real.kraamzorg.invalid/apresentacao.pdf",
    nome_arquivo: "Kraamzorg.pdf",
    reenvio_janela_horas: 0,
    enviado_em: null,
  },
};

export type MensagemDoLote = {
  id: string;
  wa_message_id: string | null;
  tipo: string;
  texto: string;
  transcricao: string | null;
  audio_nao_transcrito: boolean;
  carimbo: number;
};

export function mensagem(texto: string, extra: Partial<MensagemDoLote> = {}): MensagemDoLote {
  return {
    id: MENSAGEM,
    wa_message_id: "WA-1",
    tipo: "texto",
    texto,
    transcricao: null,
    audio_nao_transcrito: false,
    carimbo: 1000,
    ...extra,
  };
}

export interface OpcoesDoBanco {
  reivindicacao?: any;
  /** Campos a mais na reivindicação padrão (acima_do_teto, alerta_pendente...). */
  reivindicacaoExtra?: Record<string, unknown>;
  tentativa?: number;
  lote?: MensagemDoLote[];
  classificacao?: string | null;
  equipe?: boolean;
  podeResponder?: any;
  termos?: [string, string, string | null][];
  historico?: { de: string; texto: string; em?: string }[];
  ficha?: any;
  podeEnviar?: (tipo: string, handoffId: unknown) => any;
  base?: any;
  handoff?: any;
  liberacao?: any;
  falhas?: string[];
}

type Funcao = (...args: any[]) => unknown;

export function criarEventos() {
  return [] as string[];
}

export function criarBancoFalso(
  eventos: string[],
  opcoes: OpcoesDoBanco = {},
  sobrescritas: Partial<Record<FuncaoAgente, Funcao>> = {},
) {
  const chamadas: { funcao: string; args: any[] }[] = [];
  const falhas = new Set(opcoes.falhas ?? []);
  const padrao: Partial<Record<FuncaoAgente, Funcao>> = {
    reivindicar_execucao: () =>
      opcoes.reivindicacao ?? {
        ok: true,
        reivindicada: true,
        tentativa: opcoes.tentativa ?? 1,
        mensagens: opcoes.lote ?? [mensagem("Olá! Gostaria de receber mais informações")],
        conversa: {
          wa_jid: JID,
          lid: null,
          telefone: "+5500000000001",
          nome_whatsapp: "Ana",
          nome_contato_salvo: null,
          classificacao: opcoes.classificacao === undefined ? "lead" : opcoes.classificacao,
          numero_equipe: opcoes.equipe === true,
          numero_plantao: false,
        },
        agrupamento_segundos: 20,
        ...opcoes.reivindicacaoExtra,
      },
    liberar_execucao: () => opcoes.liberacao ?? { ok: true, liberada: true, pendente: false, mensagem_id: null },
    pode_responder: () =>
      opcoes.podeResponder ?? {
        ok: true,
        modo: "vendas",
        agente_modo: "producao",
        na_whitelist: false,
        alerta_internacao_ativo: false,
        alerta_emocional_ativo: false,
        alerta_saude_sensivel_ativo: false,
      },
    checar_termos_alerta: (texto: string) => {
      for (const [termo, acao, chave] of opcoes.termos ?? []) {
        if (String(texto).toLowerCase().includes(termo)) {
          return { ok: true, alerta: true, acao, termo, mensagem_chave: chave ?? null };
        }
      }
      return { ok: true, alerta: false };
    },
    contexto_conversa: () => ({
      ok: true,
      mensagens: opcoes.historico ?? [
        { de: "isadora", texto: "Oi!" },
        { de: "familia", texto: "oi" },
      ],
      iniciada_por: "cliente",
      classificacao: "lead",
      posicao_ultima_resposta: 0,
    }),
    mensagem_sistema: (_c: string, chave: string) => ({ ok: true, texto: `[texto ${chave}]` }),
    mensagem_alerta: (_c: string, _acao: string, chave: string) => ({ ok: true, texto: `[alerta ${chave}]`, chave }),
    marcar_nao_lead: (_c: string, tipo: string) => ({ ok: true, texto_encaminhamento: `[encaminhamento ${tipo}]` }),
    pode_enviar: (_c: string, tipo: string, handoffId: unknown) =>
      opcoes.podeEnviar?.(tipo, handoffId) ?? { pode: true, motivo: null },
    ficha_para_agente: () => opcoes.ficha ?? FICHA,
    base_conhecimento_completa: () =>
      opcoes.base ?? { ok: true, versao: "v1", itens: [{ tipo: "faq", titulo: "Como funciona", texto: "Texto aprovado.", pagina_pdf: null }] },
    registrar_handoff: () =>
      opcoes.handoff ?? {
        ok: true,
        handoff_id: "55555555-5555-4555-8555-555555555555",
        duplicado: false,
        mensagem_grupo: "[aviso ao grupo]",
        grupo_jid: GRUPO,
        plantao: [PLANTAO],
        instrucao_agente: "Siga a instrução.",
        pausa_horas: 48,
        humano_comercial: false,
      },
    registrar_notificacao_handoff: () => ({ ok: true }),
    registrar_mensagem: () => ({ ok: true, conversa_id: CONVERSA, mensagem_id: MENSAGEM }),
    registrar_marco: () => ({ ok: true }),
    sincronizar_memoria: () => ({ ok: true }),
    atualizar_lead: () => ({ ok: true }),
    planos_vigentes: () => ({ ok: true, planos: [] }),
  };
  const funcoes = { ...padrao, ...sobrescritas };

  const banco: BancoAgente = {
    async chamar(funcao, args) {
      chamadas.push({ funcao, args });
      eventos.push(`banco:${funcao}`);
      if (falhas.has("banco") || falhas.has(funcao)) throw new Error(`connect ECONNREFUSED (${funcao})`);
      const f = funcoes[funcao];
      return (f ? f(...args) : { ok: true }) as never;
    },
  };
  return { banco, chamadas };
}

export function criarWhatsappFalso(
  eventos: string[],
  opcoes: { falhar?: boolean; falharApos?: number; transcricao?: string | null; midia?: MidiaBaixada | null } = {},
) {
  // falharApos: quantos envios saem antes de a UAZAPI começar a falhar
  const falha = () => opcoes.falhar === true || (opcoes.falharApos !== undefined && enviados.length > opcoes.falharApos);
  const enviados: { tipo: "texto" | "documento"; numero: string; texto?: string; url?: string; nome?: string; digitandoMs?: number }[] = [];
  // quantos envios já tinham saído a cada pedido de voltar a offline
  const offline: number[] = [];
  const whatsapp = {
    async ficarOffline() {
      offline.push(enviados.length);
    },
    async texto(numero: string, texto: string, op?: { digitandoMs?: number }) {
      eventos.push("whatsapp:texto");
      enviados.push({ tipo: "texto", numero, texto, digitandoMs: op?.digitandoMs });
      return falha() ? { ok: false, erro: "uazapi_http_503" } : { ok: true, messageId: `wa-${enviados.length}` };
    },
    async documento(numero: string, url: string, nome: string) {
      eventos.push("whatsapp:documento");
      enviados.push({ tipo: "documento", numero, url, nome });
      return falha() ? { ok: false, erro: "uazapi_http_503" } : { ok: true, messageId: `wa-${enviados.length}` };
    },
    async transcreverAudio() {
      eventos.push("whatsapp:transcrever");
      return { texto: opcoes.transcricao ?? null };
    },
    async baixarMidia() {
      eventos.push("whatsapp:baixar");
      return opcoes.midia ?? null;
    },
  };
  return { whatsapp, enviados, offline };
}

export interface RoteiroDaIa {
  mensagem?: unknown;
  pedido?: unknown;
  reescrita?: unknown;
  /** Resposta do classificador de mensagem como resultado completo (recusa, falha). */
  mensagemResultado?: ResultadoEstruturado;
  reescritaResultado?: ResultadoEstruturado;
  conversa?: (pedido: PedidoConversa) => Promise<ResultadoConversa> | ResultadoConversa;
}

export const CLASSIFICACAO_NENHUM = {
  tipo_contato: "lead",
  saude: "nenhum",
  perda: false,
  perda_temporalidade: "nenhuma",
  internacao: false,
  saude_mental: false,
  porque: "x",
};

export function criarIaFalsa(eventos: string[], roteiro: RoteiroDaIa = {}) {
  const pedidos: PedidoEstruturado[] = [];
  const conversas: PedidoConversa[] = [];
  const ia: ModeloIA = {
    async estruturado(pedido) {
      pedidos.push(pedido);
      if (pedido.esquema === ESQUEMA_CLASSIFICAR_MENSAGEM) {
        eventos.push("ia:classificar_mensagem");
        return roteiro.mensagemResultado ?? { ok: true, texto: JSON.stringify(roteiro.mensagem ?? CLASSIFICACAO_NENHUM) };
      }
      if (pedido.esquema === ESQUEMA_CLASSIFICAR_PEDIDO) {
        eventos.push("ia:classificar_pedido");
        return { ok: true, texto: JSON.stringify(roteiro.pedido ?? { tipo: "outro", porque: "x" }) };
      }
      if (pedido.esquema === ESQUEMA_REESCRITA) {
        eventos.push("ia:reescrever");
        return roteiro.reescritaResultado ?? { ok: true, texto: JSON.stringify(roteiro.reescrita ?? { texto: "[SEGURANCA]", transferir: null }) };
      }
      return { ok: false, motivo: "falha", erro: "esquema_desconhecido" };
    },
    async conversar(pedido) {
      conversas.push(pedido);
      eventos.push("ia:conversar");
      if (!roteiro.conversa) return { falhou: false, motivo: null, texto: "Oi, Ana! Que bom falar com você." };
      return roteiro.conversa(pedido);
    },
  };
  return { ia, pedidos, conversas };
}

/** Chama uma ferramenta como o Tool Runner chama: valida a entrada e roda. */
export async function chamarFerramenta(pedido: PedidoConversa, nome: string, entrada: unknown): Promise<string> {
  const ferramenta = pedido.ferramentas.find((f: any) => f.name === nome) as any;
  if (!ferramenta) throw new Error(`ferramenta ${nome} não existe`);
  return (await ferramenta.run(ferramenta.parse(entrada))) as string;
}

export interface OpcoesDoCenario {
  banco?: OpcoesDoBanco;
  bancoFuncoes?: Partial<Record<FuncaoAgente, Funcao>>;
  ia?: RoteiroDaIa;
  whatsapp?: { falhar?: boolean; falharApos?: number; transcricao?: string | null; midia?: MidiaBaixada | null };
  agenda?: (entrada: EntradaAgenda) => Promise<RespostaAgenda>;
  config?: Partial<ConfigMotor>;
}

const PROMPTS: Record<string, string> = {
  "classificar-mensagem.md": "CLASSIFICAR {{historico}} | {{mensagem}} | {{modo}}",
  "classificar-pedido.md": "PEDIDO {{pedido_atual}} | {{contexto}} | {{motivo_agente}} | {{resumo_agente}} | {{iniciada_por}}",
  "reescrever-resposta.md": "REESCREVER {{resposta}} | {{violacoes}} | {{ultima_mensagem}}",
};

export function criarCenario(opcoes: OpcoesDoCenario = {}) {
  const eventos = criarEventos();
  const { banco, chamadas } = criarBancoFalso(eventos, opcoes.banco, opcoes.bancoFuncoes);
  const { whatsapp, enviados, offline } = criarWhatsappFalso(eventos, opcoes.whatsapp);
  const { ia, pedidos, conversas } = criarIaFalsa(eventos, opcoes.ia);
  const esperas: number[] = [];
  const logs: { evento: string; dados?: Record<string, unknown> }[] = [];
  const dep: DepMotor = {
    banco,
    whatsapp,
    ia,
    agenda: opcoes.agenda ?? (async (e) => ({ origem: "agenda_isadora", estado: "indisponivel", erro: `teste:${e.operacao}` })),
    config: { ...CONFIG, ...opcoes.config },
    esperar: async (ms) => {
      esperas.push(ms);
    },
    agora: () => new Date("2026-09-24T22:40:00Z"),
    log: (evento, dados) => {
      logs.push({ evento, dados });
    },
    prompt: (arquivo) => PROMPTS[arquivo] ?? "",
  };
  return { dep, eventos, chamadas, enviados, offline, pedidos, conversas, esperas, logs };
}

export function indice(eventos: string[], evento: string, desde = 0): number {
  return eventos.indexOf(evento, desde);
}

export function chamadasDe(chamadas: { funcao: string; args: any[] }[], funcao: string) {
  return chamadas.filter((c) => c.funcao === funcao);
}
