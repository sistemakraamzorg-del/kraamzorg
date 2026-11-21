import "server-only";
import { compararSessaoComEvento, separarSessoes } from "../../../../n8n/src/code/agenda-fluxo4.js";
import { acharAnexoTranscricao, lerTextoExportado, separarReunioes } from "../../../../n8n/src/code/transcricao-google.js";
import { chamarBanco, contextoDaAgenda, type DepsAgenda } from "./contexto";

/**
 * [v4.9] Rotinas da agenda que o servidor roda sozinho (a rota de proativos,
 * chamada pelo pg_cron, é do núcleo; aqui só o trabalho de cada uma), com as
 * mesmas regras das entradas B e D do fluxo 4 do n8n. Nenhuma escreve à
 * família.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = Record<string, any>;

export interface ResumoSincronizacao {
  total: number;
  atualizadas: number;
  canceladas: number;
  /** Eventos que o Google não deixou ler agora: a sessão não muda e volta na próxima rodada. */
  ilegiveis: number;
}

/**
 * Entrada B (a cada 30 minutos): compara as reuniões da Isadora dos próximos
 * dias com o calendário. Evento movido atualiza a sessão; evento apagado
 * cancela a sessão (e o banco cria a tarefa da coordenadora). O id do evento
 * vem do banco.
 */
export async function sincronizarSessoes(deps: DepsAgenda = {}): Promise<ResumoSincronizacao> {
  const c = contextoDaAgenda(deps);
  const { calendarioReuniao } = c.google.config;
  const lista = await chamarBanco(c.banco, "sessoes_para_sincronizar", []);
  const sessoes: Item[] = separarSessoes(lista);
  const resumo: ResumoSincronizacao = { total: sessoes.length, atualizadas: 0, canceladas: 0, ilegiveis: 0 };
  for (const sessao of sessoes) {
    const leitura = await c.google.cliente.obterEvento(calendarioReuniao, sessao.evento_id);
    const r: Item = compararSessaoComEvento(sessao, leitura);
    if (r.situacao === "indisponivel") resumo.ilegiveis += 1;
    if (r.gravar !== true) continue;
    const gravado = await chamarBanco(c.banco, "sincronizar_reuniao", [r.sessao_id, r.inicio, r.fim, r.status, r.link]);
    if ("error" in gravado) continue;
    if (r.status === "apagada") resumo.canceladas += 1;
    else resumo.atualizadas += 1;
  }
  return resumo;
}

export interface ResumoTranscricoes {
  total: number;
  gravadas: number;
  /** Sem anexo ainda, ou o Google ainda não liberou: a reunião volta à lista depois do intervalo do parâmetro. */
  aindaNao: number;
}

/**
 * Entrada D (R6d): para cada reunião passada sem transcrição que o banco lista
 * (desligado por parâmetro: a lista vem vazia), lê o evento pelo id do banco,
 * acha o Google Doc de transcrição anexado, exporta como texto pelo Drive e
 * entrega a `agente.gravar_transcricao_google`, que só escreve. Nenhum nome de
 * família passa por aqui. Em homologação simulada não há Drive: nunca chega
 * transcrição.
 */
export async function buscarTranscricoesGoogle(deps: DepsAgenda = {}): Promise<ResumoTranscricoes> {
  const c = contextoDaAgenda(deps);
  const { calendarioReuniao } = c.google.config;
  const lista = await chamarBanco(c.banco, "reunioes_sem_transcricao", []);
  const reunioes: Item[] = separarReunioes(lista);
  const resumo: ResumoTranscricoes = { total: reunioes.length, gravadas: 0, aindaNao: 0 };
  for (const reuniao of reunioes) {
    const evento = await c.google.cliente.obterEvento(calendarioReuniao, reuniao.evento_id);
    const anexo: Item = acharAnexoTranscricao(reuniao, evento);
    if (anexo.proximo !== "exportar") {
      resumo.aindaNao += 1;
      continue;
    }
    const texto: Item = lerTextoExportado(anexo, await c.google.cliente.exportarDoc(anexo.arquivo_id));
    if (texto.proximo !== "gravar") {
      resumo.aindaNao += 1;
      continue;
    }
    const r = await chamarBanco(c.banco, "gravar_transcricao_google", [texto.tipo, texto.reuniao_id, texto.evento_id, texto.transcricao]);
    if (!("error" in r) && (r.resultado as Item | null)?.gravada === true) resumo.gravadas += 1;
    else resumo.aindaNao += 1;
  }
  return resumo;
}
