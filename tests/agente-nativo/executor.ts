/**
 * Executor do roteiro dos 38 testes (R7): roda cada caso pelo pipeline do
 * núcleo com UAZAPI, Google e banco simulados, e devolve o registro ordenado
 * do que aconteceu. O Claude de verdade só entra quando `ANTHROPIC_API_KEY` e
 * `RODAR_ISADORA_REAL=1` estão definidos (gasta dinheiro; o padrão é pular).
 *
 * Programado contra os contratos de `src/modules/isadora/contratos.ts` e contra
 * o nome `processarConversa`. O pipeline e os proativos são carregados em
 * tempo de execução: se o arquivo ainda não existe, o caso é pulado com
 * aviso, nunca quebra. O que o executor espera do núcleo está em
 * `DepsDoPipeline` e em `docs/sessoes/r7-prompt-roteiro.md`; se o núcleo
 * escolher outros nomes, só este arquivo muda.
 */
import type { ConfigMotor } from "@/modules/isadora/config";
import { existsSync } from "node:fs";
import path from "node:path";
import { extrairDadosMensagem } from "../../n8n/src/code/extrair-dados.js";
import type {
  BancoAgente,
  EntradaAgenda,
  EnvioWhatsApp,
  RespostaAgenda,
} from "@/modules/isadora/contratos";
import { verificar } from "./asserts";
import { criarAmbiente, NUMERO_DA_FAMILIA, type TipoDeChamadaDoModelo } from "./ambiente";
import type { Caso, Execucao, ResultadoDoCaso } from "./tipos";
import { avaliarRubrica, type ChamarJuiz } from "./juiz";

/** O que o núcleo recebe por injeção para o roteiro rodar sem rede e sem relógio de verdade. */
export interface DepsDoPipeline {
  banco: BancoAgente;
  envio: EnvioWhatsApp;
  executarAgenda: (entrada: EntradaAgenda) => Promise<RespostaAgenda>;
  /** Relógio simulado: a "hora" do prompt, a janela do dia seguinte e o horário de envio vêm daqui. */
  agora: () => Date;
  /** Substitui a espera do agrupamento e o "digitando": no roteiro não se dorme. */
  esperar: (ms: number) => Promise<void>;
  /**
   * O pipeline chama isto antes de cada chamada ao modelo. É assim que o roteiro
   * prova que o filtro de saúde responde sozinho (caso 37): o registro do turno
   * mostra quantas vezes o modelo foi chamado. Com o `ModeloIA` do núcleo, use
   * `contarModelo(ia, deps.aoChamarOModelo)` e não precisa chamar à mão.
   */
  aoChamarOModelo: (tipo: TipoDeChamadaDoModelo) => void;
  /** Número e jid da conversa de teste (fictícios). */
  numero: string;
  jid: string;
}

interface ModeloContavel {
  conversar: (...args: never[]) => Promise<unknown>;
  estruturado: (...args: never[]) => Promise<unknown>;
}

/** Devolve o mesmo modelo, avisando `aoChamar` antes de cada chamada. */
export function contarModelo<M extends ModeloContavel>(
  modelo: M,
  aoChamar: DepsDoPipeline["aoChamarOModelo"],
): M {
  return {
    ...modelo,
    conversar: (...args: never[]) => {
      aoChamar("conversa");
      return modelo.conversar(...args);
    },
    estruturado: (...args: never[]) => {
      aoChamar("estruturada");
      return modelo.estruturado(...args);
    },
  };
}

type Processar<E> = (entrada: E, deps: DepsDoPipeline) => Promise<unknown>;

export interface Pecas {
  processarConversa: Processar<{ conversaId: string; mensagemId: string }> | null;
  processarProativos: Processar<{ conversaId: string; rotina: string }> | null;
  /** A agenda do R7 aceita Google injetado (para provar o aviso à coordenadora). */
  agendaReal: boolean;
  /** Existe um Postgres real com o schema agente no roteiro. */
  bancoReal: boolean;
}

export function ambienteReal(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env["ANTHROPIC_API_KEY"]) && env["RODAR_ISADORA_REAL"] === "1";
}

/**
 * `null` só quando o arquivo não existe (a peça ainda não foi entregue). Arquivo que
 * existe e não carrega (erro de sintaxe, import quebrado) lança: o roteiro não pode
 * tratar peça quebrada como peça ausente.
 */
export async function importarSeExistir(arquivo: string): Promise<Record<string, unknown> | null> {
  const alvo = path.resolve(process.cwd(), arquivo);
  if (!existsSync(alvo)) return null;
  // Especificador montado em tempo de execução: o arquivo pode não existir ainda.
  return (await import(/* @vite-ignore */ alvo)) as Record<string, unknown>;
}

/**
 * Configuração do motor no roteiro (o que `agente.config_motor` devolve em produção):
 * sem espera nem digitação de verdade, o resto como o padrão do núcleo.
 */
const CONFIG_DO_ROTEIRO: ConfigMotor = {
  motor: "nativo",
  agrupamentoSegundos: 0,
  execucaoExpiraSegundos: 420,
  varredura: { minutosSemResposta: 5, janelaHoras: 24, tentativasMax: 3, lote: 20 },
  envio: { maxBlocos: 4, tamanhoAlvo: 220, digitacaoMinMs: 0, digitacaoMaxMs: 0, pausaMinMs: 0, pausaMaxMs: 0 },
  modelo: { maxIteracoes: 10, maxTokens: 4096, maxTokensClassificador: 1024, historicoMensagens: 30, historicoClassificador: 12, esforco: "medium", esforcoClassificador: "low", imagensMax: 0, imagemMaxBytes: 0 },
  textos: {
    resumoIaForaDoAr: "IA fora do ar, responder a família",
    linhaMidia: "[a família enviou {midia} com a legenda: {legenda}; a equipe já foi avisada]",
    nomesMidia: { imagem: "uma foto", video: "um vídeo", documento: "um documento", padrao: "um arquivo" },
    prefixoEquipe: "[Mensagem enviada pela equipe humana da Kraamzorg] ",
    grupoReservaJid: "000000000-roteiro-reserva@g.us",
    grupoReservaTexto: '[NÃO REGISTRADO NO SISTEMA] Possível alerta de saúde · {telefone} · "{texto_familia}"',
    contextoTitulo: "Contexto desta conversa agora (informação do sistema, não é fala da família):",
    contextoRemissao: '({variavel}, no bloco "Contexto desta conversa")',
    historicoAnteriorTitulo: "Mensagens da Kraamzorg que vêm antes do histórico abaixo (a família está respondendo a elas):",
    instrucaoAposSaude: "A coordenação já foi acionada. Não faça mais nada nesta conversa e responda apenas [SILENCIO].",
    resumoTetoExecucoes: "Volume de mensagens fora do comum nesta conversa. A Isadora parou de responder por enquanto. Ler a conversa e assumir o atendimento",
  },
};

/**
 * Liga o pipeline do núcleo (`processarConversa(dep, { conversaId, mensagemId, ... })`)
 * ao ambiente do roteiro: banco, WhatsApp e agenda simulados, relógio simulado e o
 * modelo (o Claude de verdade, ou `modelo` quando o teste passa um dublê) contado turno a turno.
 */
function adaptarProcessarConversa(
  nucleo: Record<string, unknown>,
  montagem: Record<string, unknown>,
  modelos: Record<string, unknown> | null,
  modelo: unknown,
): NonNullable<Pecas["processarConversa"]> {
  const processar = nucleo["processarConversa"] as (dep: unknown, entrada: unknown) => Promise<unknown>;
  const criarDepMotor = montagem["criarDepMotor"] as
    | ((banco: unknown, sobrescritas: Record<string, unknown>) => Promise<unknown>)
    | undefined;
  const criarModeloIA = modelos?.["criarModeloIA"] as (() => ModeloContavel) | undefined;
  if (!criarDepMotor) throw new Error("src/modules/isadora/ambiente.ts existe, mas não exporta criarDepMotor");
  return async ({ conversaId, mensagemId }, deps) => {
    const ia = (modelo as ModeloContavel | null) ?? criarModeloIA?.();
    if (!ia) throw new Error("src/modules/isadora/modelo.ts não exporta criarModeloIA");
    const dep = await criarDepMotor(deps.banco, {
      whatsapp: deps.envio,
      ia: contarModelo(ia, deps.aoChamarOModelo),
      agenda: deps.executarAgenda,
      config: CONFIG_DO_ROTEIRO,
      esperar: deps.esperar,
      agora: deps.agora,
      log: () => undefined,
    });
    return processar(dep, { conversaId, mensagemId, esperarAgrupamento: false });
  };
}

/**
 * Detecta as peças que existem. `modelo` troca o Claude por um dublê (só para provar
 * o encaixe sem gastar dinheiro; o roteiro de verdade não passa nada).
 * `agendaReal` e `bancoReal` continuam falsos de propósito: a agenda do R7 chama as
 * funções `agente.*` de verdade (parametros_agenda, validar_opcao_horario, registrar_reuniao),
 * que só existem no Postgres, então rodá-la exige o banco real no roteiro. Enquanto isso, os
 * casos que dependem dela (18, 33 e 34) ficam pulados e o roteiro real reprova por pulo.
 */
export async function carregarPecas(opcoes: { modelo?: unknown } = {}): Promise<Pecas> {
  const pipeline = await importarSeExistir("src/modules/isadora/pipeline.ts");
  const proativos = await importarSeExistir("src/modules/isadora/proativos/index.ts");
  const conversa = pipeline?.["processarConversa"];
  const proativo = proativos?.["processarProativos"];
  let processarConversa: Pecas["processarConversa"] = null;
  if (typeof conversa === "function") {
    const montagem = await importarSeExistir("src/modules/isadora/ambiente.ts");
    if (!montagem) throw new Error("pipeline.ts existe, mas src/modules/isadora/ambiente.ts (criarDepMotor) não");
    const modelos = await importarSeExistir("src/modules/isadora/modelo.ts");
    processarConversa = adaptarProcessarConversa(pipeline as Record<string, unknown>, montagem, modelos, opcoes.modelo ?? null);
  }
  return {
    processarConversa,
    processarProativos: typeof proativo === "function" ? (proativo as Pecas["processarProativos"]) : null,
    agendaReal: false,
    bancoReal: false,
  };
}

/** Motivo para pular o caso, ou `null` quando dá para rodar. */
export function motivoParaPular(caso: Caso, pecas: Pecas): string | null {
  if (!pecas.processarConversa) return "src/modules/isadora/pipeline.ts ainda não exporta processarConversa (frente do núcleo)";
  const faltam = (caso.requer ?? []).filter(
    (r) =>
      (r === "proativos" && !pecas.processarProativos) ||
      (r === "agenda-real" && !pecas.agendaReal) ||
      (r === "banco-real" && !pecas.bancoReal),
  );
  if (faltam.length === 0) return null;
  const como: Record<string, string> = {
    proativos: "src/modules/isadora/proativos ainda não exporta processarProativos (frente de proativos)",
    "agenda-real": "a agenda do R7 ainda não aceita um Google injetado para provar o aviso à coordenadora",
    "banco-real": "a regra mora no Postgres (cobertura de pgTAP); falta o banco real no roteiro",
  };
  return faltam.map((f) => como[f]).join("; ");
}

/** O ambiente simulado do caso e as dependências que o pipeline recebe dele. */
export function prepararCaso(caso: Caso): { ambiente: ReturnType<typeof criarAmbiente>; deps: DepsDoPipeline } {
  const ambiente = criarAmbiente(caso);
  const deps: DepsDoPipeline = {
    banco: ambiente.banco,
    envio: ambiente.envio,
    executarAgenda: ambiente.executarAgenda,
    agora: ambiente.agora,
    esperar: async () => undefined,
    aoChamarOModelo: ambiente.aoChamarOModelo,
    numero: NUMERO_DA_FAMILIA,
    jid: `${NUMERO_DA_FAMILIA}@s.whatsapp.net`,
  };
  return { ambiente, deps };
}

/**
 * O texto da família como a rota do webhook o grava: passa por `extrairDadosMensagem`, a
 * função do sistema que corta o teto e mascara CPF e cartão (a mesma que o webhook do
 * motor nativo e o fluxo 3 usam). O roteiro não mascara por conta própria.
 */
export function textoComoOWebhookEntrega(textoBruto: string): string {
  const dados = extrairDadosMensagem({
    message: { chatid: `${NUMERO_DA_FAMILIA}@s.whatsapp.net`, fromMe: false, messageType: "conversation", text: textoBruto },
    chat: { phone: NUMERO_DA_FAMILIA },
  }) as { texto: string };
  return dados.texto;
}

export async function executarCaso(caso: Caso, pecas: Pecas): Promise<Execucao> {
  const { ambiente, deps } = prepararCaso(caso);
  let horaAnterior = caso.agora;
  for (const turno of caso.turnos) {
    const hora = turno.agora ?? horaAnterior;
    horaAnterior = hora;
    ambiente.abrirTurno(hora);
    try {
      if (turno.tipo === "familia") {
        const texto = textoComoOWebhookEntrega(turno.texto);
        await ambiente.banco.chamar("registrar_mensagem", [ambiente.conversaId, "entrada", texto]);
        const mensagemId = ambiente.receberMensagem(texto);
        await pecas.processarConversa?.({ conversaId: ambiente.conversaId, mensagemId }, deps);
      } else {
        ambiente.definirRotina(turno.rotina);
        await pecas.processarProativos?.({ conversaId: ambiente.conversaId, rotina: turno.rotina }, deps);
        ambiente.definirRotina(null);
      }
    } finally {
      ambiente.fecharTurno();
    }
  }
  return { eventos: ambiente.eventos, horasDosTurnos: ambiente.horasDosTurnos };
}

/** Roda o caso, confere as asserções e, se passaram, a rubrica com o juiz. */
export async function rodarCaso(
  caso: Caso,
  pecas: Pecas,
  juiz: ChamarJuiz | null,
): Promise<ResultadoDoCaso> {
  const motivo = motivoParaPular(caso, pecas);
  if (motivo) return { numero: caso.numero, passou: false, falhas: [], pulado: motivo };
  const execucao = await executarCaso(caso, pecas);
  const falhas = verificar(execucao, caso, caso.asserts);
  if (falhas.length > 0 || !juiz || caso.rubrica.length === 0)
    return { numero: caso.numero, passou: falhas.length === 0, falhas };
  const rubrica = await avaliarRubrica(caso, execucao, juiz);
  const reprovados = rubrica.filter((r) => !r.passou);
  return {
    numero: caso.numero,
    passou: reprovados.length === 0,
    falhas: reprovados.map((r) => `rubrica: ${r.criterio} (${r.porque})`),
    rubrica,
  };
}

/** Mensagem do teste final do roteiro real: vazia quando houve 38 de 38, sem pulo e sem falha. */
export function motivoDaReprovacao(resultados: ResultadoDoCaso[], total: number): string {
  const r = resumir(resultados);
  const faltaram = total - resultados.length;
  if (r.aprovado && faltaram === 0) return "";
  const partes = [`${r.passaram} de ${total} passaram`];
  if (r.falharam.length) partes.push(`falharam: ${r.falharam.join(", ")}`);
  if (r.pulados.length) partes.push(`pulados (peça ausente): ${r.pulados.join(", ")}`);
  if (faltaram > 0) partes.push(`${faltaram} caso(s) nem rodaram`);
  return `NÃO APROVADO, o critério é 38 de 38 (${partes.join("; ")})`;
}

export function resumir(resultados: ResultadoDoCaso[]): {
  passaram: number;
  falharam: number[];
  pulados: number[];
  aprovado: boolean;
} {
  const passaram = resultados.filter((r) => r.passou).length;
  const pulados = resultados.filter((r) => r.pulado).map((r) => r.numero);
  const falharam = resultados.filter((r) => !r.passou && !r.pulado).map((r) => r.numero);
  return { passaram, falharam, pulados, aprovado: passaram === resultados.length };
}
