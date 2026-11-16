import "server-only";
import {
  obterLojaOcorrencias,
  PARAMETROS_PESQUISA,
} from "@/lib/dados/demonstracao/ocorrencia";
import { obterLoja } from "@/lib/dados/demonstracao/loja";
import { modoDados } from "@/lib/dados/modo";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import {
  criarMensageiro,
  type CanalMensageria,
  type Mensageiro,
  type ModeloAprovado,
} from "@/lib/messaging";
import { modeloDoBanco } from "@/modules/mensageria/cloud-api/catalogo";

/**
 * [v4.8] Envio automático da pesquisa de satisfação (PRD 7.4, D-11 ajustada;
 * migration 0078). Quando o pós-venda abre, o banco pede o envio à rota
 * `/api/interno/automacao/pesquisa`, que chama `enviarPesquisaAutomatica`.
 *
 * A ordem não muda:
 *   1. `preparar`: parâmetro ligado, texto aprovado, `pode_executar` e
 *      `pode_enviar_mensagem`, e a reserva (uma tentativa por pós-venda);
 *   2. o adaptador de mensageria envia, e o verificador que ele recebe
 *      reconsulta o freio no banco naquele instante (`liberado`);
 *   3. `registrar`: enviado, anda o pipeline 4 e conclui a tarefa; não
 *      enviado, a tarefa humana `enviar_pesquisa` continua aberta.
 *
 * Nenhum texto mora aqui: o convite é o `pesquisa_convite` de
 * `mensagem_modelo`, e só sai se estiver aprovado.
 */

export type PreparoEnvio =
  | { enviar: false; motivo: string }
  | {
      enviar: true;
      execucaoId: string;
      familiaId: string;
      telefone: string;
      canal: CanalMensageria;
      mensagemChave: string;
      nome: string;
      /** Texto do convite com `@@LINK@@` no lugar do link. */
      texto: string;
      /** Só existe aqui, na memória do servidor: o banco guarda o sha256. */
      token: string;
      ultimaEntradaEm: string | null;
      janelaHoras: number | null;
      modelo: ModeloAprovado | null;
    };

export interface PortaEnvioPesquisa {
  preparar(posVendaId: string): Promise<PreparoEnvio>;
  liberado(execucaoId: string): Promise<{ pode: boolean; motivo: string }>;
  /** Falso quando o banco recusou o registro (a execução já não era a reservada). */
  registrar(
    execucaoId: string,
    enviado: boolean,
    motivo: string | null,
  ): Promise<boolean>;
}

export interface ResultadoEnvioAutomatico {
  enviado: boolean;
  /** Código curto do motivo quando não saiu; nunca texto de API externa. */
  motivo?: string;
}

export async function enviarPesquisaAutomatica(
  posVendaId: string,
  origemDoApp: string,
  opcoes: {
    porta?: PortaEnvioPesquisa;
    mensageiro?: (canal: CanalMensageria) => Mensageiro;
  } = {},
): Promise<ResultadoEnvioAutomatico> {
  const porta = opcoes.porta ?? obterPortaEnvioPesquisa();
  const preparo = await porta.preparar(posVendaId);
  if (!preparo.enviar) return { enviado: false, motivo: preparo.motivo };

  const link = `${origemDoApp.replace(/\/+$/, "")}/pesquisa/${preparo.token}`;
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
        categoria: "marketing",
        destinatario: "familia",
        telefoneOuJid: preparo.telefone,
        texto: preparo.texto.replaceAll("@@LINK@@", link),
        contexto: "pesquisa_envio_automatico",
        ultimaMensagemFamiliaEm: preparo.ultimaEntradaEm,
        modelo: {
          mensagemChave: preparo.mensagemChave,
          variaveis: { nome: preparo.nome, link },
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
    // Captura de homologação (cloud_api sem credencial) não é envio: a família
    // não recebeu nada, então a tarefa humana tem de continuar aberta.
    else if (resultado.capturado) motivo = "capturado";
    else enviado = true;
  } catch {
    motivo = "falha_no_envio";
  }
  const registrado = await porta.registrar(preparo.execucaoId, enviado, motivo);
  if (!enviado) return { enviado: false, motivo: motivo ?? undefined };
  // A mensagem saiu, mas o banco não aceitou o registro: o pós-venda não andou
  // e a tarefa segue aberta. Quem chamou precisa saber, para não contar como limpo.
  return registrado === false
    ? { enviado: true, motivo: "registro_recusado" }
    : { enviado: true };
}

export function obterPortaEnvioPesquisa(): PortaEnvioPesquisa {
  return modoDados() === "demonstracao" ? portaDemonstracao() : portaSupabase();
}

// --- Supabase: três funções só de service_role (0078) -------------------------

function portaSupabase(): PortaEnvioPesquisa {
  // As funções ainda não estão em types.ts (a migration é desta frente).
  const cliente = criarClienteServico("rotas_internas") as unknown as {
    rpc(
      nome: string,
      args: Record<string, unknown>,
    ): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  };
  async function chamar(
    nome: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const { data, error } = await cliente.rpc(nome, args);
    if (error) throw new Error(`${nome} falhou`);
    return data && typeof data === "object"
      ? (data as Record<string, unknown>)
      : {};
  }
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    async preparar(posVendaId) {
      const r = await chamar("pesquisa_envio_preparar", {
        p_pos_venda_id: posVendaId,
      });
      if (r.enviar !== true) {
        return { enviar: false, motivo: texto(r.motivo) || "desconhecido" };
      }
      return {
        enviar: true,
        execucaoId: texto(r.execucao_id),
        familiaId: texto(r.familia_id),
        telefone: texto(r.telefone),
        canal: r.canal === "uazapi" ? "uazapi" : "cloud_api",
        mensagemChave: texto(r.mensagem_chave),
        nome: texto(r.nome),
        texto: texto(r.texto),
        token: texto(r.token),
        ultimaEntradaEm: texto(r.ultima_entrada_em) || null,
        janelaHoras:
          typeof r.janela_horas === "number" && r.janela_horas > 0
            ? r.janela_horas
            : null,
        modelo: modeloDoBanco(r.modelo),
      };
    },
    async liberado(execucaoId) {
      const r = await chamar("pesquisa_envio_liberado", {
        p_execucao_id: execucaoId,
      });
      return { pode: r.pode === true, motivo: texto(r.motivo) };
    },
    async registrar(execucaoId, enviado, motivo) {
      const r = await chamar("pesquisa_envio_registrar", {
        p_execucao_id: execucaoId,
        p_enviado: enviado,
        p_motivo: motivo,
      });
      return r.ok === true;
    },
  };
}

// --- Demonstração: as mesmas regras sobre a loja em memória -------------------
//
// ponytail: só os testes passam por aqui. Na demonstração os pós-vendas são
// fixos (nenhum evento abre um), então nada chama o envio automático: a ação
// 47 só acontece com o banco real. Se a demonstração ganhar o encerramento do
// atendimento, é chamar `enviarPesquisaAutomatica` naquele ponto.

/** execucaoId -> pós-venda reservado. Uma tentativa automática por pós-venda. */
const reservasDemo = new Map<string, string>();

/** Só para testes: esquece as tentativas automáticas da demonstração. */
export function reiniciarEnviosDemoParaTestes(): void {
  reservasDemo.clear();
}

function freioDemo(familiaId: string): string | null {
  const familia = obterLoja().familias.find((f) => f.id === familiaId);
  if (!familia) return "familia_inexistente";
  // Categoria marketing (PRD 8.2): só família em normal, e nunca em não contatar.
  if (familia.estadoSensivel !== "normal")
    return `freio_${familia.estadoSensivel}`;
  return familia.naoContatar ? "nao_contatar" : null;
}

function portaDemonstracao(): PortaEnvioPesquisa {
  const achar = (id: string) =>
    obterLojaOcorrencias().posVendas.find((p) => p.id === id);
  return {
    async preparar(posVendaId) {
      const nao = (motivo: string): PreparoEnvio => ({ enviar: false, motivo });
      const p = achar(posVendaId);
      if (!p) return nao("inexistente");
      if (p.estagio !== "protocolo_ultimo_dia_concluido" || p.enviadaEm)
        return nao("fora_da_fase");
      if ([...reservasDemo.values()].includes(p.id)) return nao("ja_tentado");
      const loja = obterLoja();
      const modelo = loja.mensagensModelo.find(
        (m) => m.chave === "pesquisa_convite",
      );
      if (modelo?.status !== "aprovado") return nao("texto_nao_aprovado");
      const contato = loja.pessoas.find(
        (x) => x.familiaId === p.familiaId && x.contatoPrincipal,
      );
      if (!contato?.telefoneE164) return nao("sem_telefone");
      const execucaoId = crypto.randomUUID();
      reservasDemo.set(execucaoId, p.id);
      const freio = freioDemo(p.familiaId);
      if (freio) return nao(freio);
      p.token = `demo-${crypto.randomUUID().replaceAll("-", "")}`;
      p.expiraEm = new Date(
        Date.now() + PARAMETROS_PESQUISA.validadeDias * 24 * 3_600_000,
      ).toISOString();
      const nome = contato.nome.split(" ")[0] ?? "";
      return {
        enviar: true,
        execucaoId,
        familiaId: p.familiaId,
        telefone: contato.telefoneE164,
        // Sem credencial, fora de produção, o cloud_api só captura o envio.
        canal: "cloud_api",
        mensagemChave: modelo.chave,
        nome,
        texto: modelo.texto
          .replaceAll("{nome}", nome)
          .replaceAll("{link}", "@@LINK@@"),
        token: p.token,
        ultimaEntradaEm: new Date().toISOString(),
        janelaHoras: 24,
        modelo: null,
      };
    },
    async liberado(execucaoId) {
      const p = achar(reservasDemo.get(execucaoId) ?? "");
      if (!p) return { pode: false, motivo: "execucao_invalida" };
      const freio = freioDemo(p.familiaId);
      return { pode: freio === null, motivo: freio ?? "" };
    },
    async registrar(execucaoId, enviado) {
      const p = achar(reservasDemo.get(execucaoId) ?? "");
      if (!p) return false;
      if (enviado && p.estagio === "protocolo_ultimo_dia_concluido") {
        p.enviadaEm = new Date().toISOString();
        p.estagio = "pesquisa_enviada";
      } else if (!enviado) {
        // O link gerado nunca chegou a ninguém: deixa de valer.
        p.token = null;
        p.expiraEm = null;
      }
      return true;
    },
  };
}
