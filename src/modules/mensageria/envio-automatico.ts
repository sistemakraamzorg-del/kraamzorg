import "server-only";
import { modoDados } from "@/lib/dados/modo";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import {
  criarMensageiro,
  type CanalMensageria,
  type CategoriaAutomacao,
  type Mensageiro,
  type ModeloAprovado,
} from "@/lib/messaging";
import { modeloDoBanco } from "@/modules/mensageria/cloud-api/catalogo";

/**
 * [R8, D-35] Mensagem de tarefa que sai sozinha pelo número oficial: o link
 * de pagamento (assim que é gravado) e o link do formulário do contrato (no
 * toque de "Gerar e enviar"). Mesmo desenho da pesquisa (0078):
 *   1. `preparar`: chave em `parametro.envio_automatico_tarefas`, texto
 *      aprovado, `pode_executar`, `pode_enviar_mensagem` e a reserva (uma
 *      tentativa por tarefa);
 *   2. o adaptador envia, e o verificador reconsulta o freio no banco
 *      naquele instante (`liberado`);
 *   3. `registrar`: enviado, grava a mensagem como sistema e conclui a
 *      tarefa; não enviado, a tarefa humana com o wa.me continua aberta.
 *
 * Nunca lança: quem chama (webhook da Autentique, tela da cobrança, proposta)
 * segue o caminho de sempre se nada sair.
 */

export type PreparoEnvioTarefa =
  | { enviar: false; motivo: string }
  | {
      enviar: true;
      execucaoId: string;
      familiaId: string;
      telefone: string;
      canal: CanalMensageria;
      categoria: CategoriaAutomacao;
      mensagemChave: string;
      nome: string;
      /** Demais variáveis do texto, calculadas pelo banco na hora (`semanas`). */
      variaveis?: Record<string, string>;
      /** Com `@@LINK@@` quando o link só existe na memória do servidor. */
      texto: string;
      ultimaEntradaEm: string | null;
      janelaHoras: number | null;
      modelo: ModeloAprovado | null;
    };

export interface PortaEnvioTarefa {
  preparar(tarefaId: string): Promise<PreparoEnvioTarefa>;
  liberado(execucaoId: string): Promise<{ pode: boolean; motivo: string }>;
  registrar(
    execucaoId: string,
    enviado: boolean,
    motivo: string | null,
  ): Promise<boolean>;
  /** Tarefas abertas do link de pagamento de um contrato ou de uma cobrança. */
  tarefasLinkPagamento(alvo: {
    contratoId?: string;
    cobrancaId?: string;
  }): Promise<string[]>;
  /** Tarefas abertas do aviso de pagamento confirmado (0118). */
  tarefasPagamentoConfirmado(alvo: {
    contratoId?: string;
    cobrancaId?: string;
  }): Promise<string[]>;
}

export interface ResultadoEnvioTarefa {
  enviado: boolean;
  /** Código curto quando não saiu; nunca texto de API externa. */
  motivo?: string;
}

export const MARCA_LINK = "@@LINK@@";

export async function enviarTarefaAutomatica(
  tarefaId: string,
  opcoes: {
    /** Link que só existe agora (formulário): troca a marca do texto. */
    link?: string;
    porta?: PortaEnvioTarefa;
    mensageiro?: (canal: CanalMensageria) => Mensageiro;
  } = {},
): Promise<ResultadoEnvioTarefa> {
  try {
    const porta = opcoes.porta ?? obterPortaEnvioTarefa();
    const preparo = await porta.preparar(tarefaId);
    if (!preparo.enviar) return { enviado: false, motivo: preparo.motivo };
    if (preparo.texto.includes(MARCA_LINK) && !opcoes.link) {
      await porta.registrar(preparo.execucaoId, false, "sem_link");
      return { enviado: false, motivo: "sem_link" };
    }
    const link = opcoes.link ?? "";
    const texto = preparo.texto.replaceAll(MARCA_LINK, link);

    let enviado = false;
    let motivo: string | null = null;
    try {
      const mensageiro = opcoes.mensageiro
        ? opcoes.mensageiro(preparo.canal)
        : criarMensageiro(preparo.canal, {
            cloudApi: {
              janelaHoras: preparo.janelaHoras,
              catalogo: {
                async buscarAprovado(chave) {
                  return preparo.modelo?.mensagemChave === chave
                    ? preparo.modelo
                    : null;
                },
              },
            },
          });
      const resultado = await mensageiro.enviar(
        {
          familiaId: preparo.familiaId,
          categoria: preparo.categoria,
          destinatario: "familia",
          telefoneOuJid: preparo.telefone,
          texto,
          contexto: "envio_automatico_tarefa",
          ultimaMensagemFamiliaEm: preparo.ultimaEntradaEm,
          modelo: {
            mensagemChave: preparo.mensagemChave,
            variaveis: {
              ...preparo.variaveis,
              nome: preparo.nome,
              ...(link ? { link } : {}),
            },
          },
        },
        // O freio de novo, no instante de sair (invariante 3).
        async () => {
          const liberacao = await porta.liberado(preparo.execucaoId);
          if (!liberacao.pode) motivo = liberacao.motivo || "freio";
          return {
            pode: liberacao.pode,
            motivo: liberacao.motivo,
            codigo: liberacao.motivo,
          };
        },
      );
      if (!resultado.ok) motivo ??= resultado.codigo ?? "falha_no_envio";
      // Captura de homologação não é envio: a tarefa humana continua aberta.
      else if (resultado.capturado) motivo = "capturado";
      else enviado = true;
    } catch {
      motivo = "falha_no_envio";
    }
    const registrado = await porta.registrar(
      preparo.execucaoId,
      enviado,
      motivo,
    );
    if (!enviado) return { enviado: false, motivo: motivo ?? undefined };
    return registrado === false
      ? { enviado: true, motivo: "registro_recusado" }
      : { enviado: true };
  } catch {
    return { enviado: false, motivo: "erro_interno" };
  }
}

/**
 * Links de pagamento de um contrato (webhook da assinatura) ou de uma
 * cobrança (link refeito na tela). O banco só deixa sair com o contrato
 * assinado, porque o texto agradece a assinatura.
 */
export async function enviarLinksPagamentoAutomaticos(
  alvo: { contratoId?: string; cobrancaId?: string },
  porta: PortaEnvioTarefa = obterPortaEnvioTarefa(),
): Promise<ResultadoEnvioTarefa[]> {
  return enviarTarefas(() => porta.tarefasLinkPagamento(alvo), porta);
}

/**
 * [R12, 0118] Aviso de pagamento confirmado de uma cobrança (webhook da
 * InfinitePay) ou de um contrato (webhook da assinatura, quando a família
 * pagou antes de assinar). O banco calcula `{semanas}` na hora do envio.
 */
export async function enviarPagamentoConfirmadoAutomatico(
  alvo: { contratoId?: string; cobrancaId?: string },
  porta: PortaEnvioTarefa = obterPortaEnvioTarefa(),
): Promise<ResultadoEnvioTarefa[]> {
  return enviarTarefas(() => porta.tarefasPagamentoConfirmado(alvo), porta);
}

async function enviarTarefas(
  buscar: () => Promise<string[]>,
  porta: PortaEnvioTarefa,
): Promise<ResultadoEnvioTarefa[]> {
  let tarefas: string[];
  try {
    tarefas = await buscar();
  } catch {
    return [{ enviado: false, motivo: "erro_interno" }];
  }
  const resultados: ResultadoEnvioTarefa[] = [];
  for (const tarefaId of tarefas) {
    resultados.push(await enviarTarefaAutomatica(tarefaId, { porta }));
  }
  return resultados;
}

export function obterPortaEnvioTarefa(): PortaEnvioTarefa {
  return modoDados() === "demonstracao" ? portaDemonstracao() : portaSupabase();
}

// --- Supabase: quatro funções só de service_role (0095) ----------------------

function portaSupabase(): PortaEnvioTarefa {
  // As funções ainda não estão em types.ts (a migration é desta frente).
  const cliente = criarClienteServico("envio_automatico") as unknown as {
    rpc(
      nome: string,
      args: Record<string, unknown>,
    ): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  };
  async function chamar(
    nome: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const { data, error } = await cliente.rpc(nome, args);
    if (error) throw new Error(`${nome} falhou`);
    return data;
  }
  const obj = (v: unknown) =>
    v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  const lista = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    async preparar(tarefaId) {
      const r = obj(
        await chamar("envio_tarefa_preparar", { p_tarefa_id: tarefaId }),
      );
      if (r.enviar !== true) {
        return { enviar: false, motivo: texto(r.motivo) || "desconhecido" };
      }
      return {
        enviar: true,
        execucaoId: texto(r.execucao_id),
        familiaId: texto(r.familia_id),
        telefone: texto(r.telefone),
        canal: r.canal === "uazapi" ? "uazapi" : "cloud_api",
        categoria: (texto(r.categoria) || "operacional") as CategoriaAutomacao,
        mensagemChave: texto(r.mensagem_chave),
        nome: texto(r.nome),
        variaveis: Object.fromEntries(
          Object.entries(obj(r.variaveis)).filter(
            (par): par is [string, string] => typeof par[1] === "string",
          ),
        ),
        texto: texto(r.texto),
        ultimaEntradaEm: texto(r.ultima_entrada_em) || null,
        janelaHoras:
          typeof r.janela_horas === "number" && r.janela_horas > 0
            ? r.janela_horas
            : null,
        modelo: modeloDoBanco(r.modelo),
      };
    },
    async liberado(execucaoId) {
      const r = obj(
        await chamar("envio_tarefa_liberado", { p_execucao_id: execucaoId }),
      );
      return { pode: r.pode === true, motivo: texto(r.motivo) };
    },
    async registrar(execucaoId, enviado, motivo) {
      const r = obj(
        await chamar("envio_tarefa_registrar", {
          p_execucao_id: execucaoId,
          p_enviado: enviado,
          p_motivo: motivo,
        }),
      );
      return r.ok === true;
    },
    async tarefasLinkPagamento({ contratoId, cobrancaId }) {
      return lista(
        await chamar("envio_tarefas_link_pagamento", {
          p_contrato_id: contratoId ?? null,
          p_cobranca_id: cobrancaId ?? null,
        }),
      );
    },
    async tarefasPagamentoConfirmado({ contratoId, cobrancaId }) {
      return lista(
        await chamar("envio_tarefas_pagamento_confirmado", {
          p_contrato_id: contratoId ?? null,
          p_cobranca_id: cobrancaId ?? null,
        }),
      );
    },
  };
}

// ponytail: a demonstração não tem WhatsApp nem banco; nada sai sozinho e a
// tarefa humana com o wa.me continua como sempre.
function portaDemonstracao(): PortaEnvioTarefa {
  return {
    async preparar() {
      return { enviar: false, motivo: "demonstracao" };
    },
    async liberado() {
      return { pode: false, motivo: "demonstracao" };
    },
    async registrar() {
      return false;
    },
    async tarefasLinkPagamento() {
      return [];
    },
    async tarefasPagamentoConfirmado() {
      return [];
    },
  };
}
