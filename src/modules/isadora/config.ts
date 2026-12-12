import "server-only";
import { z } from "zod";
import type { BancoAgente } from "./contratos";

/**
 * [v4.9] O que o motor nativo lê de `parametro`, por `agente.config_motor()` (o
 * papel n8n_agente não lê a tabela). Nenhum limite, ritmo ou texto mora no
 * código: faltando valor, a leitura falha e a execução cai no caminho "IA fora
 * do ar" (transferência), nunca em silêncio.
 */

const inteiroPositivo = z.number().int().positive();
const esforco = z.enum(["low", "medium", "high", "xhigh", "max"]);

const esquema = z.object({
  ok: z.literal(true),
  motor: z.enum(["n8n", "nativo"]),
  agrupamento_segundos: z.number().nonnegative().nullable(),
  execucao_expira_segundos: inteiroPositivo,
  varredura: z.object({
    minutos_sem_resposta: inteiroPositivo,
    janela_horas: inteiroPositivo,
    tentativas_max: inteiroPositivo,
    lote: inteiroPositivo,
  }),
  envio: z.object({
    max_blocos: inteiroPositivo,
    tamanho_alvo: inteiroPositivo,
    digitacao_min_ms: z.number().int().nonnegative(),
    digitacao_max_ms: z.number().int().nonnegative(),
    pausa_min_ms: z.number().int().nonnegative(),
    pausa_max_ms: z.number().int().nonnegative(),
  }),
  modelo: z.object({
    max_iteracoes: inteiroPositivo,
    max_tokens: inteiroPositivo,
    max_tokens_classificador: inteiroPositivo,
    historico_mensagens: inteiroPositivo,
    historico_classificador: inteiroPositivo,
    esforco,
    esforco_classificador: esforco,
    // [R9, 0097] Fotos que a Isadora lê como contexto. Sem a chave: nenhuma.
    imagens_max: z.number().int().nonnegative().default(0),
    imagem_max_bytes: z.number().int().nonnegative().default(0),
  }),
  textos: z.object({
    resumo_ia_fora_do_ar: z.string().min(1),
    linha_midia: z.string().min(1),
    nomes_midia: z.record(z.string(), z.string()),
    // [D-39, 0110] Linha da foto que vai à Isadora como contexto (com e sem
    // legenda). Sem a chave, a foto segue o caminho de antes (midia_recebida).
    linha_foto: z.string().min(1).optional(),
    linha_foto_sem_legenda: z.string().min(1).optional(),
    prefixo_equipe: z.string().min(1),
    grupo_reserva_jid: z.string(),
    grupo_reserva_texto: z.string().min(1),
    contexto_titulo: z.string().min(1),
    contexto_remissao: z.string().min(1),
    historico_anterior_titulo: z.string().min(1),
    instrucao_apos_saude: z.string().min(1),
    resumo_teto_execucoes: z.string().min(1),
  }),
});

export interface ConfigMotor {
  motor: "n8n" | "nativo";
  agrupamentoSegundos: number;
  execucaoExpiraSegundos: number;
  varredura: {
    minutosSemResposta: number;
    janelaHoras: number;
    tentativasMax: number;
    lote: number;
  };
  envio: {
    maxBlocos: number;
    tamanhoAlvo: number;
    digitacaoMinMs: number;
    digitacaoMaxMs: number;
    pausaMinMs: number;
    pausaMaxMs: number;
  };
  modelo: {
    maxIteracoes: number;
    maxTokens: number;
    maxTokensClassificador: number;
    imagensMax: number;
    imagemMaxBytes: number;
    historicoMensagens: number;
    historicoClassificador: number;
    esforco: z.infer<typeof esforco>;
    esforcoClassificador: z.infer<typeof esforco>;
  };
  textos: {
    resumoIaForaDoAr: string;
    linhaMidia: string;
    nomesMidia: Record<string, string>;
    linhaFoto?: string;
    linhaFotoSemLegenda?: string;
    prefixoEquipe: string;
    grupoReservaJid: string;
    grupoReservaTexto: string;
    contextoTitulo: string;
    contextoRemissao: string;
    historicoAnteriorTitulo: string;
    instrucaoAposSaude: string;
    /** Resumo da transferência única quando a conversa passa de `agente_teto_execucoes`. */
    resumoTetoExecucoes: string;
  };
}

export class ErroConfigMotor extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroConfigMotor";
  }
}

/** Motivo de uma falha ao montar a config, para o log: nomes de campos, código do banco ou o tipo do erro, nunca dados. */
export function motivoDaConfig(erro: unknown): string {
  // As duas mensagens só têm nomes de campo ou de função e o código do erro.
  if (erro instanceof ErroConfigMotor || (erro instanceof Error && erro.name === "ErroBancoAgente")) {
    return erro.message;
  }
  return erro instanceof Error ? erro.name : "erro";
}

export function lerConfigDoResultado(bruto: unknown): ConfigMotor {
  const lido = esquema.safeParse(bruto);
  if (!lido.success) {
    const campos = [...new Set(lido.error.issues.map((i) => i.path.join(".") || "(raiz)"))];
    throw new ErroConfigMotor(`config_motor incompleta ou inválida: ${campos.join(", ")}`);
  }
  const c = lido.data;
  return {
    motor: c.motor,
    agrupamentoSegundos: c.agrupamento_segundos ?? 0,
    execucaoExpiraSegundos: c.execucao_expira_segundos,
    varredura: {
      minutosSemResposta: c.varredura.minutos_sem_resposta,
      janelaHoras: c.varredura.janela_horas,
      tentativasMax: c.varredura.tentativas_max,
      lote: c.varredura.lote,
    },
    envio: {
      maxBlocos: c.envio.max_blocos,
      tamanhoAlvo: c.envio.tamanho_alvo,
      digitacaoMinMs: c.envio.digitacao_min_ms,
      digitacaoMaxMs: c.envio.digitacao_max_ms,
      pausaMinMs: c.envio.pausa_min_ms,
      pausaMaxMs: c.envio.pausa_max_ms,
    },
    modelo: {
      maxIteracoes: c.modelo.max_iteracoes,
      maxTokens: c.modelo.max_tokens,
      maxTokensClassificador: c.modelo.max_tokens_classificador,
      imagensMax: c.modelo.imagens_max,
      imagemMaxBytes: c.modelo.imagem_max_bytes,
      historicoMensagens: c.modelo.historico_mensagens,
      historicoClassificador: c.modelo.historico_classificador,
      esforco: c.modelo.esforco,
      esforcoClassificador: c.modelo.esforco_classificador,
    },
    textos: {
      resumoIaForaDoAr: c.textos.resumo_ia_fora_do_ar,
      linhaMidia: c.textos.linha_midia,
      nomesMidia: c.textos.nomes_midia,
      linhaFoto: c.textos.linha_foto,
      linhaFotoSemLegenda: c.textos.linha_foto_sem_legenda,
      prefixoEquipe: c.textos.prefixo_equipe,
      grupoReservaJid: c.textos.grupo_reserva_jid,
      grupoReservaTexto: c.textos.grupo_reserva_texto,
      contextoTitulo: c.textos.contexto_titulo,
      contextoRemissao: c.textos.contexto_remissao,
      historicoAnteriorTitulo: c.textos.historico_anterior_titulo,
      instrucaoAposSaude: c.textos.instrucao_apos_saude,
      resumoTetoExecucoes: c.textos.resumo_teto_execucoes,
    },
  };
}

export async function lerConfigMotor(banco: BancoAgente): Promise<ConfigMotor> {
  return lerConfigDoResultado(await banco.chamar("config_motor", []));
}

/** Só o motor escolhido: o webhook precisa dele antes de registrar qualquer coisa. */
export async function motorDoBanco(banco: BancoAgente): Promise<"n8n" | "nativo"> {
  const bruto = (await banco.chamar<{ ok?: boolean; motor?: string }>("config_motor", [])) ?? {};
  // Erro do banco (`ok: false`) não é "motor n8n": lança, e o webhook responde 503
  // (a UAZAPI reenvia) em vez de ignorar a mensagem em silêncio.
  if (bruto.ok !== true) throw new Error("config_motor");
  return bruto.motor === "nativo" ? "nativo" : "n8n";
}
