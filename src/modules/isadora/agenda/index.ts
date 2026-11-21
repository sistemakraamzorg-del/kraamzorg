import "server-only";
import type { EntradaAgenda, RespostaAgenda } from "../contratos";
import {
  comMarca,
  resultadoDoBanco,
  textoLimpo,
} from "../../../../n8n/src/code/resultado-no.js";
import {
  calcularConsulta,
  compararEventoDoLembrete,
  concluirAgenda,
  conferirOrigemDoEvento,
  decidirRota,
  lerApagamentoDoEvento,
  lerAvisoCoordenacao,
  lerAvisoEnviado,
  lerCancelamentoRegistrado,
  lerCompensacao,
  lerConferencia,
  lerConsultaAberta,
  lerConsultaNotificada,
  lerCriacaoDoEvento,
  lerMovimentoDoEvento,
  lerOpcaoValidada,
  lerOpcoesRegistradas,
  lerParametrosAgenda,
  lerRemarcacaoRegistrada,
  lerReuniaoRegistrada,
  lerSincronizacao,
  montarRespostaAgenda,
  normalizarEntradaAgenda,
  prepararConsulta,
  prepararEvento,
  prepararMovimento,
} from "../../../../n8n/src/code/agenda-fluxo4.js";
import { dataCurta, lerPreferencia } from "../../../../n8n/src/code/agenda.js";
import {
  chamarBanco,
  contextoDaAgenda,
  enviarAvisoInterno,
  type ContextoAgenda,
  type DepsAgenda,
} from "./contexto";

export type { DepsAgenda } from "./contexto";
export { executarAgendaEquipe } from "./equipe";
export { buscarTranscricoesGoogle, sincronizarSessoes } from "./proativos";

/**
 * [v4.9] Agenda da Isadora no servidor do app (PRD D-32, 11.14, 11.15): a
 * mesma máquina do fluxo 4 do n8n (`n8n/src/fluxo-4-agenda-isadora.mjs`),
 * andando o mesmo grafo com as mesmas funções puras de
 * `n8n/src/code/agenda-fluxo4.js` e `agenda.js` (importadas, não copiadas). O
 * que muda é só quem fala com o mundo: o banco (`bancoAgente`), o Google
 * (`./google`) e a UAZAPI (`envioWhatsApp`).
 *
 * Regras que esta camada mantém (PRD 11.14, treinamento v4 cap. 5): só do dia
 * seguinte em diante e nunca antes das 09h (parâmetros do banco, aplicados em
 * `agenda.js` e em `agente.validar_opcao_horario`); bloco do parâmetro; duas
 * opções; opção só vale no dia em que foi sugerida (o banco recusa a vencida);
 * tripla consulta; nunca confirma sem o evento criado e gravado; o id do
 * evento vem sempre do banco e só se mexe em evento com a marca da Isadora; o
 * título do evento é o do parâmetro, sem nome da família (C-47); o parceiro só
 * entra no convite se a família o deu. Falha do Google ou do banco nunca vira
 * exceção para o modelo: vira `indisponivel` ou `falhou`, com a consulta à
 * equipe aberta.
 *
 * [treinamento v4, 5.1] Pedido para conversar no MESMO DIA: a Isadora não
 * marca. Abre a consulta `mesmo_dia`, a coordenadora é avisada na hora no
 * WhatsApp dela e a resposta à família diz que vai ver com ela.
 */

// As funções de n8n/src/code são JavaScript sem tipos: o estado é um objeto livre.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Estado = Record<string, any>;

/** Teto de voltas do laço de fechamento e da condução (o grafo real tem menos de dez passos). */
const LIMITE_PASSOS = 20;

export async function executarAgenda(entrada: EntradaAgenda, deps: DepsAgenda = {}): Promise<RespostaAgenda> {
  const c = contextoDaAgenda(deps);
  try {
    return (await rodar(entrada, c)) as RespostaAgenda;
  } catch {
    // Nada lança para o modelo: o estado é "falhou", sem detalhe interno.
    return { origem: "agenda_isadora", estado: "falhou", erro: "falha_interna" };
  }
}

async function rodar(entrada: EntradaAgenda, c: ContextoAgenda): Promise<Estado> {
  const agora = c.agora().toISOString();
  // `consultar_equipe` com tipo `sem_horario` é a consulta de horário da
  // coordenadora (a mesma `abrir_consulta_horario`), com as palavras da família.
  const pedido: Estado =
    entrada.operacao === "consultar_equipe" && entrada.tipo === "sem_horario"
      ? { ...entrada, operacao: "abrir_consulta_horario", preferencia: entrada.pergunta || entrada.preferencia }
      : { ...entrada };
  let e: Estado = normalizarEntradaAgenda(pedido, { agora });
  if (!e.resultado) {
    const params = await chamarBanco(c.banco, "parametros_agenda", []);
    e = lerParametrosAgenda(e, params);
  }
  const textos = textosDosParametros(e);
  if (!e.resultado) {
    if (pedidoMesmoDia(e)) {
      e = abrirMesmoDia(e, textos);
    } else {
      const reuniao = await chamarBanco(c.banco, "reuniao_da_conversa", [e.conversa_id]);
      e = decidirRota(e, reuniao);
    }
  }
  e = await conduzir(e, c);
  return fechar(e, c, textos);
}

// ---------------------------------------------------------------------------
// Mesmo dia
// ---------------------------------------------------------------------------

function textosDosParametros(e: Estado): Estado {
  const t = e.parametros?.textos ?? {};
  return {
    perguntaHorario: t.pergunta_horario,
    perguntaReuniaoDaEquipe: t.pergunta_reuniao_equipe,
    perguntaMesmoDia: t.pergunta_mesmo_dia,
  };
}

/**
 * `consultar_equipe` com tipo `mesmo_dia`, ou uma consulta de horário cuja
 * preferência é SÓ "hoje" (talvez com período: "hoje à tarde"). Outro critério
 * junto (dia da semana, "a partir de", outra data) ou negação ("hoje não posso")
 * não é pedido de mesmo dia: segue a consulta normal e, se for o caso, o modelo
 * abre `consultar_equipe` com tipo `mesmo_dia` (treinamento v4, 5.1).
 */
function pedidoMesmoDia(e: Estado): boolean {
  if (e.operacao === "consultar_equipe") return e.tipo === "mesmo_dia";
  if (e.operacao !== "consultar") return false;
  const agoraMs = Date.parse(e.agora);
  const preferencia = lerPreferencia(e.preferencia, agoraMs);
  const hoje = dataCurta(agoraMs);
  const soHoje =
    preferencia.datas.length > 0 &&
    preferencia.datas.every((d: string) => d === hoje) &&
    preferencia.dias_semana.length === 0 &&
    preferencia.a_partir_de === null;
  // `texto` já vem sem acento e em minúsculas (normalizarTexto).
  return soHoje && !/\b(nao|nem|sem|jamais|nunca)\b/.test(preferencia.texto);
}

function abrirMesmoDia(e: Estado, textos: Estado): Estado {
  return comMarca({
    ...e,
    rota: "concluir",
    resultado: { estado: "aberta" },
    abrir_consulta: {
      tipo: "mesmo_dia",
      pergunta: e.pergunta || e.preferencia || textos.perguntaMesmoDia || "",
      pergunta_chave: "mesmo_dia",
      motivo: null,
      prioridade: "alta",
    },
  });
}

// ---------------------------------------------------------------------------
// Condução: do estado de entrada até `rota = concluir`
// ---------------------------------------------------------------------------

async function conduzir(inicial: Estado, c: ContextoAgenda): Promise<Estado> {
  let e = inicial;
  for (let passo = 0; passo < LIMITE_PASSOS; passo += 1) {
    switch (e.rota) {
      case "concluir":
        return e;
      case "consultar":
      case "consultar_slot":
        e = await etapaConsultar(e, c);
        break;
      case "validar_opcao":
        e = lerOpcaoValidada(e, await chamarBanco(c.banco, "validar_opcao_horario", [e.conversa_id, e.id_opcao]));
        break;
      case "ler_evento":
        e = await etapaLerEvento(e, c);
        break;
      case "preparar_evento":
        e = await etapaCriarEvento(e, c);
        break;
      case "preparar_movimento":
        e = await etapaMoverEvento(e, c);
        break;
      default:
        return comMarca({ ...e, rota: "concluir", resultado: { estado: "falhou", erro: "rota_invalida" }, abrir_consulta: null });
    }
  }
  return comMarca({ ...e, rota: "concluir", resultado: { estado: "falhou", erro: "passos_demais" }, abrir_consulta: null });
}

// Consulta ao Google (sugerir ou conferir um horário) e o que vem depois.
async function etapaConsultar(e: Estado, c: ContextoAgenda): Promise<Estado> {
  const { calendariosOcupacao } = c.google.config;
  const itens: Estado[] = calendariosOcupacao.length > 0 ? prepararConsulta(e, { calendarios: calendariosOcupacao }) : [];
  const primeiro = itens[0];
  const ocupados = primeiro
    ? await c.google.cliente.ocupado(calendariosOcupacao, primeiro.time_min, primeiro.time_max)
    : [{ error: "google_nao_configurado" }];
  const calculado: Estado = calcularConsulta(primeiro?.estado ?? e, ocupados);

  switch (calculado.proximo) {
    case "gravar_opcoes": {
      const opcoes: { inicio: string }[] = calculado.consulta.opcoes;
      const r = await chamarBanco(c.banco, "registrar_opcoes_horario", [
        calculado.conversa_id,
        JSON.stringify(opcoes.map((o) => o.inicio)),
        calculado.agora,
      ]);
      return lerOpcoesRegistradas(calculado, r);
    }
    case "livre":
    case "ocupado": {
      const livre = calculado.proximo === "livre";
      const r = await chamarBanco(c.banco, "registrar_conferencia_horario", [calculado.conversa_id, calculado.opcao.id_opcao, livre]);
      return lerConferencia(calculado, r, { livre });
    }
    default:
      return calculado;
  }
}

// Remarcar, cancelar e conferir_evento começam lendo o evento da conversa.
async function etapaLerEvento(e: Estado, c: ContextoAgenda): Promise<Estado> {
  const { calendarioReuniao } = c.google.config;
  const leitura = await c.google.cliente.obterEvento(calendarioReuniao, textoLimpo(e.reuniao?.evento_id));
  const o: Estado = conferirOrigemDoEvento(e, leitura);
  switch (o.proximo) {
    case "validar_opcao":
      return { ...o, rota: "validar_opcao" };
    case "apagar": {
      const apagado = await c.google.cliente.apagarEvento(calendarioReuniao, textoLimpo(e.reuniao?.evento_id));
      const x: Estado = lerApagamentoDoEvento(o, apagado);
      return x.proximo === "registrar_cancelamento" ? registrarCancelamento(x, c) : x;
    }
    case "registrar_cancelamento":
      return registrarCancelamento(o, c);
    case "comparar": {
      const comparado: Estado = compararEventoDoLembrete(o);
      if (comparado.sincronizar === null || comparado.sincronizar === undefined) return comparado;
      const s = comparado.sincronizar;
      const r = await chamarBanco(c.banco, "sincronizar_reuniao", [s.sessao_id, s.inicio, s.fim, s.status, s.link]);
      return lerSincronizacao(comparado, r);
    }
    default:
      return o;
  }
}

async function registrarCancelamento(e: Estado, c: ContextoAgenda): Promise<Estado> {
  const r = await chamarBanco(c.banco, "registrar_cancelamento", [e.conversa_id, JSON.stringify({ motivo: e.motivo })]);
  return lerCancelamentoRegistrado(e, r);
}

// Agendar: o horário já foi conferido (tripla consulta, terceira vez); cria o
// evento, confere o que o Google devolveu, grava a reunião e, se o banco
// falhar, apaga o evento criado (compensação).
async function etapaCriarEvento(e: Estado, c: ContextoAgenda): Promise<Estado> {
  const { calendarioReuniao } = c.google.config;
  const preparado: Estado = prepararEvento(e);
  if (preparado.rota === "concluir") return preparado;

  let s: Estado = lerCriacaoDoEvento(preparado, await c.google.cliente.criarEvento(calendarioReuniao, preparado.evento));
  if (s.proximo === "recuperar") {
    // O Meet nasce de forma assíncrona e o pedido pode ter criado o evento e
    // falhado na resposta: uma leitura pelo id antes de desistir.
    const lido = await c.google.cliente.obterEvento(calendarioReuniao, preparado.evento.evento_id);
    s = lerCriacaoDoEvento(s, lido, { recuperando: true });
  }
  if (s.proximo === "registrar") {
    const r = await chamarBanco(c.banco, "registrar_reuniao", [
      s.conversa_id,
      s.opcao.id_opcao,
      s.evento_confirmado.evento_id,
      s.evento_confirmado.link,
      s.email,
      s.email_parceiro || null,
    ]);
    s = lerReuniaoRegistrada(s, r);
  }
  if (s.proximo === "compensar" && (await eventoJaRegistrado(c, e.conversa_id, preparado.evento.evento_id))) {
    // O evento é de outro pedido da mesma opção (409 e recuperação) e esse
    // pedido já o gravou: apagar derrubaria a reunião que a família recebeu.
    s = { ...s, proximo: "concluir" };
  }
  if (s.proximo === "compensar") {
    s = lerCompensacao(s, await c.google.cliente.apagarEvento(calendarioReuniao, preparado.evento.evento_id));
  }
  return { ...s, rota: "concluir" };
}

async function eventoJaRegistrado(c: ContextoAgenda, conversaId: string, eventoId: string): Promise<boolean> {
  try {
    const r = resultadoDoBanco(await chamarBanco(c.banco, "reuniao_da_conversa", [conversaId])) as Estado | null;
    return r?.ok === true && r.existe === true && r.evento_id === eventoId;
  } catch {
    return false;
  }
}

// Remarcar: move o evento da própria conversa, confere e grava.
async function etapaMoverEvento(e: Estado, c: ContextoAgenda): Promise<Estado> {
  const m: Estado = prepararMovimento(e);
  const movido = await c.google.cliente.moverEvento(c.google.config.calendarioReuniao, m.evento.evento_id, m.evento.inicio_local, m.evento.fim_local);
  let s: Estado = lerMovimentoDoEvento(m, movido);
  if (s.proximo === "registrar") {
    const r = await chamarBanco(c.banco, "registrar_remarcacao", [
      s.conversa_id,
      JSON.stringify({ id_opcao: s.opcao.id_opcao, evento_id: s.evento_confirmado.evento_id, link: s.evento_confirmado.link }),
    ]);
    s = lerRemarcacaoRegistrada(s, r);
  }
  return { ...s, rota: "concluir" };
}

// ---------------------------------------------------------------------------
// Fechamento: consulta à equipe, avisos internos e resposta
// ---------------------------------------------------------------------------

async function fechar(inicial: Estado, c: ContextoAgenda, textos: Estado): Promise<Estado | RespostaAgenda> {
  let e = inicial;
  for (let passo = 0; passo < LIMITE_PASSOS; passo += 1) {
    e = concluirAgenda(e, { textos });
    switch (e.saida) {
      case "consulta": {
        const p = e.consulta_params;
        const r = await chamarBanco(c.banco, "registrar_consulta_equipe", [e.conversa_id, p.tipo, p.pergunta, JSON.stringify(p.preferencia)]);
        e = lerConsultaAberta(e, r);
        await avisarCoordenadoraDoMesmoDia(e, r, c);
        break;
      }
      case "aviso": {
        const vez = e.aviso_da_vez;
        e = lerAvisoEnviado(e, await enviarAvisoInterno(c.envio, vez.jid, vez.texto));
        break;
      }
      case "coordenacao":
        e = lerAvisoCoordenacao(e, await chamarBanco(c.banco, "aviso_coordenacao_reuniao", [e.conversa_id]));
        break;
      case "notificada":
        await chamarBanco(c.banco, "fechar_consulta", [e.consulta_id, "notificada", null]);
        e = lerConsultaNotificada(e);
        break;
      default:
        return montarRespostaAgenda(e);
    }
  }
  return montarRespostaAgenda(e);
}

// Pedido de mesmo dia: o banco devolve o telefone da coordenadora e o texto
// pronto (mensagem_modelo.coordenacao_mesmo_dia). Aviso interno, direto, na
// hora, sem janela de horário. Sem telefone ou sem texto, nada sai e a consulta
// segue aberta na tela e no grupo.
async function avisarCoordenadoraDoMesmoDia(e: Estado, resposta: unknown, c: ContextoAgenda): Promise<void> {
  if (e.abrir_consulta?.tipo !== "mesmo_dia" || e.consulta_duplicada) return;
  const aviso = (resultadoDoBanco(resposta) as Estado | null)?.aviso_coordenacao;
  const numero = String(aviso?.telefone ?? "").replace(/\D/g, "");
  const texto = textoLimpo(aviso?.mensagem);
  if (!numero || !texto) return;
  // Uma segunda tentativa: se o WhatsApp falhou, a coordenadora ainda fica
  // sabendo pela tarefa de prioridade alta e pelo grupo. O banco não reenvia o
  // aviso quando a família insiste no mesmo dia (uma consulta por dia).
  const saiu = await enviarAvisoInterno(c.envio, numero, texto);
  if ("error" in saiu) await enviarAvisoInterno(c.envio, numero, texto);
}

// -----------------------------------------------------------------------------
// [R7 proativos] Pontos de encaixe que os proativos chamam. A frente de agenda
// do R7 substitui os dois pelas implementações com o Google (PRD 11.15):
//   sincronizarSessoes: uma rodada da sincronização das reuniões dos próximos
//     dias com o calendário (fluxo 4, entrada C); evento movido atualiza a
//     sessão, evento apagado cancela a sessão e abre a consulta à equipe.
//   buscarTranscricoesGoogle: uma rodada da busca da transcrição do Meet das
//     reuniões já passadas (fluxo 4, entrada D, agente.reunioes_sem_transcricao
//     e agente.gravar_transcricao_google).
// Nenhuma das duas levanta erro para o chamador; falha vem em `ok: false`.
// -----------------------------------------------------------------------------

export interface ResumoRodadaAgenda {
  ok: boolean;
  /** Quantas sessões ou reuniões a rodada tocou (para o log da rota). */
  processadas?: number;
  erro?: string;
}

export async function sincronizarSessoes(): Promise<ResumoRodadaAgenda> {
  return { ok: false, erro: "nao_implementado:sincronizarSessoes" };
}

export async function buscarTranscricoesGoogle(): Promise<ResumoRodadaAgenda> {
  return { ok: false, erro: "nao_implementado:buscarTranscricoesGoogle" };
}
