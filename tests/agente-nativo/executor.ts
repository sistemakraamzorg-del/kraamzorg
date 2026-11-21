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
import path from "node:path";
import { mascararDocumentos } from "../../n8n/src/code/mascarar-documentos.js";
import type {
  BancoAgente,
  EntradaAgenda,
  EnvioWhatsApp,
  RespostaAgenda,
} from "@/modules/isadora/contratos";
import { verificar } from "./asserts";
import { criarAmbiente, NUMERO_DA_FAMILIA } from "./ambiente";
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
  /** Número e jid da conversa de teste (fictícios). */
  numero: string;
  jid: string;
}

type Processar<E> = (entrada: E, deps: DepsDoPipeline) => Promise<unknown>;

export interface Pecas {
  processarConversa: Processar<{ conversaId: string }> | null;
  processarProativos: Processar<{ conversaId: string; rotina: string }> | null;
  /** A agenda do R7 aceita Google injetado (para provar o aviso à coordenadora). */
  agendaReal: boolean;
  /** Existe um Postgres real com o schema agente no roteiro. */
  bancoReal: boolean;
}

export function ambienteReal(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env["ANTHROPIC_API_KEY"]) && env["RODAR_ISADORA_REAL"] === "1";
}

async function importarSeExistir(arquivo: string): Promise<Record<string, unknown> | null> {
  try {
    // Especificador montado em tempo de execução: o arquivo pode não existir ainda.
    const alvo = path.join(process.cwd(), arquivo);
    return (await import(/* @vite-ignore */ alvo)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function carregarPecas(): Promise<Pecas> {
  const pipeline = await importarSeExistir("src/modules/isadora/pipeline.ts");
  const proativos = await importarSeExistir("src/modules/isadora/proativos/index.ts");
  const conversa = pipeline?.["processarConversa"];
  const proativo = proativos?.["processarProativos"];
  return {
    processarConversa: typeof conversa === "function" ? (conversa as Pecas["processarConversa"]) : null,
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

export async function executarCaso(caso: Caso, pecas: Pecas): Promise<Execucao> {
  const ambiente = criarAmbiente(caso);
  const deps: DepsDoPipeline = {
    banco: ambiente.banco,
    envio: ambiente.envio,
    executarAgenda: ambiente.executarAgenda,
    agora: ambiente.agora,
    esperar: async () => undefined,
    numero: NUMERO_DA_FAMILIA,
    jid: `${NUMERO_DA_FAMILIA}@s.whatsapp.net`,
  };
  let horaAnterior = caso.agora;
  for (const turno of caso.turnos) {
    const hora = turno.agora ?? horaAnterior;
    horaAnterior = hora;
    ambiente.abrirTurno(hora);
    if (turno.tipo === "familia") {
      // A rota do webhook mascara CPF e cartão antes de gravar; o roteiro faz o mesmo com a mesma função.
      const texto = mascararDocumentos(turno.texto) as string;
      await ambiente.banco.chamar("registrar_mensagem", [ambiente.conversaId, "entrada", texto]);
      ambiente.receberMensagem(texto);
      await pecas.processarConversa?.({ conversaId: ambiente.conversaId }, deps);
    } else {
      ambiente.definirRotina(turno.rotina);
      await pecas.processarProativos?.({ conversaId: ambiente.conversaId, rotina: turno.rotina }, deps);
      ambiente.definirRotina(null);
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
