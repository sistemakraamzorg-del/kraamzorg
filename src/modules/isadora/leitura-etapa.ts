import "server-only";
import { bancoAgente, bancoAgenteConfigurado } from "./banco";
import { logDoMotor } from "./ambiente";
import type { BancoAgente } from "./contratos";
import { criarModeloIA } from "./modelo";
import { chamarNo } from "./no";
import { esquemaDeSaida, type EsquemaJson } from "./prompt";
import { lerPrompt, preencherPrompt } from "./prompts";
import type { Esforco, EventoDeLog, ModeloIA } from "./tipos";

/**
 * [0108, PRD D-39] Etapa por leitura da conversa: a Isadora lê a conversa (família,
 * Isadora e equipe) e propõe a etapa do funil; o banco decide se move
 * (`agente.aplicar_leitura_etapa`: lista do parâmetro, só para frente, etapa da equipe,
 * freio). Ler não é responder: nada aqui envia mensagem à família.
 *
 * O `conversa_id` vem da lista do banco (`agente.conversas_para_leitura`), nunca do
 * modelo. Recusa do modelo ou conversa sem texto: "manter" (a marca anda, para a
 * conversa não ocupar a rodada até a próxima mensagem). Falha da API ou saída fora do
 * esquema: nada se move, a marca não anda (volta na próxima rodada) e o log sai com
 * nivel erro.
 */

interface ConfigLeitura {
  ativo: boolean;
  modelo: string | null;
  esforco: Esforco;
  max_tokens: number;
  historico_mensagens: number;
  etapas_permitidas: Record<string, string[]>;
}

interface ItemLeitura {
  conversa_id: string;
  ate: string;
  maquina: string;
  etapa_atual: string;
}

export interface MovimentoLido {
  conversa_id: string;
  de: string | null;
  para: string | null;
  caminho: string[] | null;
  motivo: string | null;
  motivo_codigo: string | null;
  aplicado: boolean;
}

export interface ResultadoLeitura {
  ativo: boolean;
  lidas: number;
  movidas: number;
  falhas: number;
  /** Só ids e códigos (o dry run devolve isto para a equipe conferir). */
  movimentos: MovimentoLido[];
  /** Cursor do backfill: o último conversa_id lido nesta chamada. */
  proximo: string | null;
  motivo?: string;
}

export interface DepLeitura {
  banco: () => BancoAgente;
  bancoConfigurado: () => boolean;
  ia: (modelo: string) => ModeloIA;
  prompt: (arquivo: string) => string;
  esquema: () => EsquemaJson;
  log: EventoDeLog;
  orcamentoMs: number;
  relogio: () => number;
}

export const depDaLeitura: DepLeitura = {
  banco: bancoAgente,
  bancoConfigurado: bancoAgenteConfigurado,
  ia: (modelo) => criarModeloIA({ modelo }),
  prompt: lerPrompt,
  esquema: () => esquemaDeSaida("classificar-etapa"),
  log: logDoMotor,
  orcamentoMs: 60_000,
  relogio: () => Date.now(),
};

const ROTULOS: Record<string, string> = { familia: "Família", isadora: "Isadora", equipe: "Equipe", sistema: "Sistema" };

function conversaEmTexto(mensagens: unknown): string {
  if (!Array.isArray(mensagens)) return "";
  return mensagens
    .map((m) => m as { de?: string; texto?: string | null })
    .filter((m) => typeof m.texto === "string" && m.texto.trim() !== "")
    .map((m) => `${ROTULOS[m.de ?? ""] ?? "Sistema"}: ${m.texto!.trim()}`)
    .join("\n");
}

function lerSaida(texto: string): { etapa: string; motivo_codigo: string; confianca: string } | null {
  try {
    const j = JSON.parse(texto) as Record<string, unknown>;
    if (typeof j.etapa === "string" && typeof j.motivo_codigo === "string" && typeof j.confianca === "string") {
      return { etapa: j.etapa, motivo_codigo: j.motivo_codigo, confianca: j.confianca };
    }
  } catch {
    // saída fora do esquema: trata como falha
  }
  return null;
}

export async function lerEtapas(
  opcoes: { backfill: boolean; aplicar: boolean; limite?: number | null; apos?: string | null },
  dep: DepLeitura = depDaLeitura,
): Promise<ResultadoLeitura> {
  const vazio: ResultadoLeitura = { ativo: false, lidas: 0, movidas: 0, falhas: 0, movimentos: [], proximo: null };
  if (!dep.bancoConfigurado()) return { ...vazio, motivo: "banco_nao_configurado" };
  const banco = dep.banco();
  const inicio = dep.relogio();

  const lista = await chamarNo(banco, "conversas_para_leitura", [opcoes.limite ?? null, opcoes.backfill, opcoes.apos ?? null]);
  const bruto = "resultado" in lista ? (lista.resultado as { ok?: unknown; ativo?: unknown; config?: ConfigLeitura; itens?: unknown } | null) : null;
  if (bruto?.ok !== true || !Array.isArray(bruto.itens) || !bruto.config) {
    dep.log("leitura_lista_falhou", { nivel: "erro" });
    return { ...vazio, motivo: "lista_indisponivel" };
  }
  const config = bruto.config;
  const resultado: ResultadoLeitura = { ...vazio, ativo: bruto.ativo === true };
  if (opcoes.aplicar && !resultado.ativo) return { ...resultado, motivo: "leitura_desligada" };
  if (!config.modelo) return { ...resultado, motivo: "sem_modelo" };

  const ia = dep.ia(config.modelo);
  const base = dep.esquema();
  const texto = dep.prompt("classificar-etapa.md");

  for (const item of bruto.itens as ItemLeitura[]) {
    if (dep.relogio() - inicio > dep.orcamentoMs) break;
    resultado.proximo = item.conversa_id;
    const permitidas = config.etapas_permitidas[item.maquina] ?? [];
    if (permitidas.length === 0) continue;

    const ctx = await chamarNo(banco, "contexto_conversa", [item.conversa_id, config.historico_mensagens]);
    const mensagens = "resultado" in ctx ? (ctx.resultado as { ok?: unknown; mensagens?: unknown } | null) : null;
    if (mensagens?.ok !== true) {
      resultado.falhas += 1;
      dep.log("leitura_contexto_falhou", { nivel: "erro", conversa_id: item.conversa_id });
      continue;
    }
    const conversa = conversaEmTexto(mensagens.mensagens);
    if (!conversa) {
      // só mídia ou nada legível: lida, sem mudança
      await aplicar(item, { etapa: "manter", motivo_codigo: "conversa_insuficiente", confianca: "baixa" });
      continue;
    }

    // A lista que o modelo pode escolher é a efetiva do parâmetro, mais "manter".
    const esquema = {
      ...base,
      properties: { ...base.properties, etapa: { type: "string", enum: ["manter", ...permitidas] } },
    };
    const saida = await ia.estruturado({
      prompt: preencherPrompt(texto, {
        etapa_atual: item.etapa_atual,
        etapas_permitidas: permitidas.join(", "),
        conversa,
      }),
      esquema,
      esforco: config.esforco,
      maxTokens: config.max_tokens,
      // a chamada nunca passa do orçamento da leitura (o cliente tem 90 s e 2 novas tentativas)
      sinal: AbortSignal.timeout(Math.max(1_000, dep.orcamentoMs - (dep.relogio() - inicio))),
    });
    if (!saida.ok && saida.motivo === "recusa") {
      await aplicar(item, { etapa: "manter", motivo_codigo: "conversa_insuficiente", confianca: "baixa" });
      continue;
    }
    const lido = saida.ok ? lerSaida(saida.texto) : null;
    if (!lido) {
      resultado.falhas += 1;
      dep.log("leitura_modelo_falhou", {
        nivel: "erro",
        conversa_id: item.conversa_id,
        motivo: saida.ok ? "saida_invalida" : (saida.erro ?? saida.motivo),
      });
      continue;
    }
    await aplicar(item, lido);
  }
  return resultado;

  async function aplicar(item: ItemLeitura, lido: { etapa: string; motivo_codigo: string; confianca: string }) {
    const aplicado = await chamarNo(banco, "aplicar_leitura_etapa", [
      item.conversa_id,
      lido.etapa,
      lido.motivo_codigo,
      lido.confianca,
      item.ate,
      opcoes.aplicar,
    ]);
    const r = "resultado" in aplicado ? (aplicado.resultado as Record<string, unknown> | null) : null;
    if (r?.ok !== true) {
      resultado.falhas += 1;
      dep.log("leitura_aplicar_falhou", { nivel: "erro", conversa_id: item.conversa_id, erro: String(r?.erro ?? "erro") });
      return;
    }
    resultado.lidas += 1;
    const movimento: MovimentoLido = {
      conversa_id: item.conversa_id,
      de: (r.de as string | null) ?? null,
      para: (r.para as string | null) ?? null,
      caminho: (r.caminho as string[] | null) ?? null,
      motivo: (r.motivo as string | null) ?? null,
      motivo_codigo: lido.motivo_codigo,
      aplicado: r.aplicado === true,
    };
    if (movimento.aplicado) resultado.movidas += 1;
    if (movimento.para) resultado.movimentos.push(movimento);
    dep.log("leitura_etapa", {
      conversa_id: item.conversa_id,
      de: movimento.de,
      para: movimento.para,
      motivo: movimento.motivo,
      motivo_codigo: movimento.motivo_codigo,
      aplicado: movimento.aplicado,
    });
  }
}
