import "server-only";
import { bancoAgente } from "../banco";
import type { BancoAgente, EnvioWhatsApp, FuncaoAgente } from "../contratos";
import { envioWhatsApp } from "../uazapi";
import { agendaDoAmbiente, type AgendaDoAmbiente } from "./google";

/**
 * Dependências da agenda, trocáveis nos testes. O padrão é o do ambiente:
 * banco pelo papel n8n_agente, UAZAPI do servidor e Google pelas GOOGLE_*.
 */
export interface DepsAgenda {
  banco?: BancoAgente;
  envio?: EnvioWhatsApp;
  google?: AgendaDoAmbiente;
  agora?: () => Date;
}

export interface ContextoAgenda {
  banco: BancoAgente;
  envio: EnvioWhatsApp;
  google: AgendaDoAmbiente;
  agora: () => Date;
}

export function contextoDaAgenda(deps: DepsAgenda = {}): ContextoAgenda {
  return {
    banco: deps.banco ?? bancoAgente(),
    envio: deps.envio ?? envioWhatsApp(),
    google: deps.google ?? agendaDoAmbiente(),
    agora: deps.agora ?? (() => new Date()),
  };
}

/**
 * Uma chamada ao banco no formato que os leitores de `n8n/src/code/*.js`
 * esperam do nó Postgres: `{ resultado }` no sucesso e `{ error }` na falha.
 * Os argumentos jsonb vão como texto (`JSON.stringify`), como o n8n mandava:
 * um array JS viraria literal de array do Postgres, que não é jsonb.
 */
export async function chamarBanco(
  banco: BancoAgente,
  funcao: FuncaoAgente,
  args: unknown[],
): Promise<{ resultado: unknown } | { error: string }> {
  try {
    return { resultado: await banco.chamar(funcao, args) };
  } catch (erro) {
    return { error: erro instanceof Error ? erro.message : "falha no banco" };
  }
}

/**
 * Aviso interno (grupo ou coordenadora) pela UAZAPI, no formato que
 * `lerAvisoEnviado` lê: `{ error }` quando não saiu. Aviso interno não passa
 * por `agente.pode_enviar` (CLAUDE.md, mensagens e automações). `destino` é o
 * JID do grupo ou o telefone só com dígitos.
 */
export async function enviarAvisoInterno(
  envio: EnvioWhatsApp,
  destino: string,
  texto: string,
): Promise<{ ok: true } | { error: string }> {
  try {
    const r = await envio.texto(destino, texto);
    return r.ok ? { ok: true } : { error: r.erro ?? "envio_falhou" };
  } catch (erro) {
    return { error: erro instanceof Error ? erro.message : "envio_falhou" };
  }
}
