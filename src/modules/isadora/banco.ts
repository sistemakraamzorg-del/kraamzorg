import "server-only";
import { Pool } from "pg";
import type { BancoAgente, FuncaoAgente } from "./contratos";

/**
 * [v4.9] Conexão do servidor com o papel n8n_agente (AGENTE_DATABASE_URL, PRD
 * D-31 e 11.15). Só servidor, nunca `service_role`: o papel só executa as
 * funções do schema `agente`. SSL fica por conta da URL (`?sslmode=require`).
 *
 * Três travas contra erro de quem chama:
 * - só entra função da lista fechada abaixo (conferida em tempo de execução: o
 *   tipo `FuncaoAgente` some depois da compilação, e o nome vai para o SQL);
 * - os argumentos sempre vão posicionais ($1..$n), nunca dentro do texto SQL;
 * - objeto e lista viram texto JSON antes de ir (o driver trataria uma lista
 *   JavaScript como array do Postgres, e todo argumento que não é escalar nas
 *   funções do agente é jsonb).
 */

const FUNCOES = [
  "registrar_mensagem",
  "registrar_transcricao",
  "pode_responder",
  "pode_enviar",
  "mensagem_sistema",
  "sincronizar_memoria",
  "pausar",
  "contexto_conversa",
  "checar_termos_alerta",
  "mensagem_alerta",
  "planos_vigentes",
  "verificar_cobertura",
  "verificar_disponibilidade",
  "ficha_para_agente",
  "atualizar_lead",
  "registrar_marco",
  "registrar_handoff",
  "registrar_notificacao_handoff",
  "marcar_nao_lead",
  "followups_devidos",
  "registrar_followup",
  "janela_followup",
  "parametros_agenda",
  "registrar_opcoes_horario",
  "validar_opcao_horario",
  "registrar_conferencia_horario",
  "reuniao_da_conversa",
  "registrar_reuniao",
  "registrar_remarcacao",
  "registrar_cancelamento",
  "registrar_consulta_equipe",
  "proativos_agenda_devidos",
  "registrar_lembrete",
  "fechar_consulta",
  "sessoes_para_sincronizar",
  "sincronizar_reuniao",
  "aviso_coordenacao_reuniao",
  "reunioes_sem_transcricao",
  "gravar_transcricao_google",
  "reivindicar_execucao",
  "liberar_execucao",
  "encerrar_esgotada",
  "conversas_sem_resposta",
  "base_conhecimento_completa",
  "config_motor",
  "marcar_alerta_pendente",
  "marcar_envio_proativo",
  "registrar_parada",
  "leads_site_devidos",
  "fechar_lead_site",
  "reabrir_para_refresh",
  "conversas_para_leitura",
  "aplicar_leitura_etapa",
  "registrar_anuncio",
] as const satisfies readonly FuncaoAgente[];

// Se alguém acrescentar uma função em `FuncaoAgente` e esquecer a lista acima,
// a compilação falha aqui.
type FuncaoFaltando = Exclude<FuncaoAgente, (typeof FUNCOES)[number]>;
const listaCompleta: [FuncaoFaltando] extends [never] ? true : never = true;
void listaCompleta;

const FUNCOES_PERMITIDAS: ReadonlySet<string> = new Set<string>(FUNCOES);

export class ErroBancoAgente extends Error {
  constructor(
    readonly codigo: "nao_configurado" | "funcao_invalida" | "falha",
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ErroBancoAgente";
  }
}

/** Argumento no formato que o driver entende: escalar como está, resto em JSON. */
export function argumentoParaBanco(valor: unknown): unknown {
  if (valor === undefined || valor === null) return null;
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === "object") return JSON.stringify(valor);
  return valor;
}

/** `select agente.<funcao>($1, ..., $n) as resultado`, com o nome já conferido. */
export function sqlDaFuncao(funcao: string, quantidade: number): string {
  if (!FUNCOES_PERMITIDAS.has(funcao)) {
    throw new ErroBancoAgente(
      "funcao_invalida",
      `função fora da lista do agente: ${funcao}`,
    );
  }
  const marcas = Array.from({ length: quantidade }, (_, i) => `$${i + 1}`).join(
    ", ",
  );
  return `select agente.${funcao}(${marcas}) as resultado`;
}

type ConsultaPool = Pick<Pool, "query">;

export function bancoDoPool(pool: ConsultaPool): BancoAgente {
  return {
    async chamar<T = Record<string, unknown>>(
      funcao: FuncaoAgente,
      args: unknown[],
    ): Promise<T> {
      const sql = sqlDaFuncao(funcao, args.length);
      let resposta;
      try {
        resposta = await pool.query(sql, args.map(argumentoParaBanco));
      } catch (erro) {
        // A mensagem do driver pode citar valor de coluna; só o código sai.
        const codigo = (erro as { code?: string } | null)?.code ?? "sem_codigo";
        throw new ErroBancoAgente(
          "falha",
          `agente.${funcao} falhou (${codigo})`,
        );
      }
      return resposta.rows[0]?.resultado as T;
    },
  };
}

declare global {
  var __kzAgentePool: { url: string; pool: Pool } | undefined;
}

function inteiroDoAmbiente(nome: string, padrao: number): number {
  const valor = Number(process.env[nome]);
  return Number.isFinite(valor) && valor > 0 ? Math.round(valor) : padrao;
}

export function bancoAgenteConfigurado(): boolean {
  return Boolean(process.env.AGENTE_DATABASE_URL);
}

// ponytail: um pool por processo, guardado no globalThis (o hot reload e as
// invocações quentes da função reaproveitam a conexão). Sem limite de reconexão
// próprio: o pg já descarta a conexão que cai.
function poolDoAmbiente(): Pool {
  const url = process.env.AGENTE_DATABASE_URL;
  if (!url) {
    throw new ErroBancoAgente(
      "nao_configurado",
      "AGENTE_DATABASE_URL não está definida",
    );
  }
  const existente = globalThis.__kzAgentePool;
  if (existente && existente.url === url) return existente.pool;
  const pool = new Pool({
    connectionString: url,
    max: inteiroDoAmbiente("AGENTE_DATABASE_POOL_MAX", 5),
    statement_timeout: inteiroDoAmbiente(
      "AGENTE_DATABASE_STATEMENT_TIMEOUT_MS",
      15_000,
    ),
    idle_in_transaction_session_timeout: 30_000,
    idleTimeoutMillis: 30_000,
    application_name: "kraamzorg-isadora",
  });
  // Erro de uma conexão ociosa não derruba o processo.
  pool.on("error", () => undefined);
  globalThis.__kzAgentePool = { url, pool };
  return pool;
}

export function bancoAgente(): BancoAgente {
  return {
    async chamar(funcao, args) {
      return bancoDoPool(poolDoAmbiente()).chamar(funcao, args);
    },
  };
}
