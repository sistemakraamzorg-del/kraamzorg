// Nós Code do fluxo 5 "Agenda da Equipe" (agenda-edilaine.md). É a mesma
// agenda da Isadora, chamada pelo servidor do app para a tela "Agenda da
// Edilaine" em Sessões de venda: a equipe vê os horários livres da Edilaine e
// marca a reunião inicial à mão, com Google Meet, mesmo com a Isadora
// desligada. As regras de horário são as de `agenda.js` (faixas, bloco, hora
// mínima, intervalo e ocupado do Google), com os parâmetros de
// `agente.parametros_agenda()`; nada de horário mora aqui. [v4.8, D-22] A
// antecedência em dias é só da Isadora: a equipe vê e marca também os horários
// de hoje que ainda não passaram, porque o mesmo dia é exceção feita à mão.
//
// Três operações (corpo do webhook):
//   horarios  { de, ate } (AAAA-MM-DD, no máximo 14 dias): os blocos livres;
//   marcar    { pedido_id, inicio, email }: confere o horário de novo no
//             Google e cria o evento com Meet e convite. O id do evento sai do
//             `pedido_id` (gerado no servidor do app), com o prefixo da
//             equipe, nunca o da Isadora: ela nunca move nem apaga esse evento;
//   desfazer  { evento_id }: apaga um evento da equipe (o app chama quando o
//             banco recusa gravar a sessão logo depois de criar o evento).
//
// Quem grava a sessão de venda é o app, por `api.agendar_sessao_venda` (papel
// e AAL do usuário conferidos no banco). Este fluxo não lê nem grava família:
// não recebe nome, telefone nem id de família.

import {
  conferirEvento,
  descreverHorario,
  emailValido,
  horariosLivres,
  intervalosOcupados,
  isoLocal,
  instanteLocal,
  janelaDoHorario,
  montarConvidados,
  situacaoDoEvento,
} from './agenda.js';
import { comMarca, descreverErro, falhouChamada, resultadoDoBanco, textoLimpo } from './resultado-no.js';

export const OPERACOES_EQUIPE = ['horarios', 'marcar', 'desfazer'];
// Prefixo dos eventos marcados pela equipe. Letras de a a v e dígitos, como
// o Google exige, e diferente de `kraam` (o da Isadora).
export const PREFIXO_EVENTO_EQUIPE = 'equipe';
export const MAXIMO_DIAS_CONSULTA = 14;

const UM_DIA_MS = 86400000;
const UM_MINUTO_MS = 60000;
const PADRAO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const PADRAO_UUID_PEDIDO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PADRAO_EVENTO_EQUIPE = /^equipe[0-9a-f]{32}$/;

function inicioDaData(texto) {
  const m = PADRAO_DATA.exec(String(texto ?? ''));
  if (!m) return null;
  const ms = instanteLocal(Number(m[1]), Number(m[2]), Number(m[3]));
  return Number.isFinite(ms) ? ms : null;
}

export function idEventoEquipe(pedidoId) {
  const texto = String(pedidoId ?? '');
  return PADRAO_UUID_PEDIDO.test(texto) ? `${PREFIXO_EVENTO_EQUIPE}${texto.replace(/-/g, '').toLowerCase()}` : null;
}

function recusa(estado, erro) {
  return comMarca({ ...estado, rota: 'responder', resposta: { ok: false, erro } });
}

// Nó "Normalizar Pedido": só os campos conhecidos do corpo (os cabeçalhos,
// com o segredo, ficam para trás).
export function normalizarPedidoEquipe(entrada, { agora }) {
  const corpo = entrada?.body && typeof entrada.body === 'object' ? entrada.body : {};
  const operacao = textoLimpo(corpo.operacao);
  const estado = { operacao, agora };
  if (!OPERACOES_EQUIPE.includes(operacao)) return recusa(estado, 'operacao_invalida');

  if (operacao === 'horarios') {
    const de = inicioDaData(corpo.de);
    const ate = inicioDaData(corpo.ate);
    if (de === null || ate === null || ate < de) return recusa(estado, 'periodo_invalido');
    if ((ate - de) / UM_DIA_MS > MAXIMO_DIAS_CONSULTA) return recusa(estado, 'periodo_longo');
    return comMarca({ ...estado, rota: 'parametros', de_ms: de, ate_ms: ate + UM_DIA_MS });
  }
  if (operacao === 'marcar') {
    const inicio = Date.parse(textoLimpo(corpo.inicio));
    const email = textoLimpo(corpo.email).toLowerCase();
    const eventoId = idEventoEquipe(corpo.pedido_id);
    if (!Number.isFinite(inicio)) return recusa(estado, 'horario_invalido');
    if (!emailValido(email)) return recusa(estado, 'email_invalido');
    if (!eventoId) return recusa(estado, 'pedido_invalido');
    return comMarca({ ...estado, rota: 'parametros', inicio_ms: inicio, email, evento_id: eventoId });
  }
  const eventoId = textoLimpo(corpo.evento_id);
  if (!PADRAO_EVENTO_EQUIPE.test(eventoId)) return recusa(estado, 'evento_invalido');
  return comMarca({ ...estado, rota: 'desfazer', evento_id: eventoId });
}

// Depois de `agente.parametros_agenda()`.
export function lerParametrosEquipe(estado, resposta) {
  const parametros = resultadoDoBanco(resposta);
  if (!parametros || parametros.ok !== true) return recusa(estado, 'banco_indisponivel');
  if (parametros.configurada !== true) return recusa(estado, 'agenda_nao_configurada');
  const bloco = Number(parametros.bloco_minutos);
  const proximo = { ...estado, parametros, rota: 'consultar' };
  if (estado.operacao === 'marcar') proximo.fim_ms = estado.inicio_ms + bloco * UM_MINUTO_MS;
  return comMarca(proximo);
}

// Um item por calendário (o da reunião e os de ocupação).
export function prepararConsultaEquipe(estado, { calendarios }) {
  let janela;
  if (estado.operacao === 'marcar') {
    janela = janelaDoHorario(new Date(estado.inicio_ms).toISOString(), new Date(estado.fim_ms).toISOString(), estado.parametros?.intervalo_minutos);
  } else {
    const agoraMs = Date.parse(estado.agora);
    const primeiro = Math.max(estado.de_ms, agoraMs);
    janela = { time_min: isoLocal(Math.floor(primeiro / UM_MINUTO_MS) * UM_MINUTO_MS), time_max: isoLocal(estado.ate_ms) };
  }
  const lista = [...new Set((calendarios ?? []).filter((id) => typeof id === 'string' && id.trim()))];
  const proximoEstado = comMarca({ ...estado, janela });
  return lista.map((calendarId) => ({ calendar_id: calendarId, ...janela, estado: proximoEstado }));
}

// Blocos livres de agora até `ateMs`: a regra da Isadora, sem a antecedência
// em dias.
function livresAte(parametros, agoraMs, ateMs, ocupados) {
  return horariosLivres({
    faixas: parametros?.faixas,
    blocoMinutos: parametros?.bloco_minutos,
    antecedenciaDias: 0,
    horaMinima: parametros?.hora_minima,
    intervaloMinutos: parametros?.intervalo_minutos,
    janelaDias: Math.max(0, Math.ceil((ateMs - agoraMs) / UM_DIA_MS)),
    agoraMs,
    ocupados,
  });
}

// Nó "Calcular Horários": itens do Google (ocupados, ou erro).
//   horarios: responde a lista;
//   marcar: o horário pedido tem de ser um bloco da faixa, ainda no futuro
//   e livre agora; senão, recusa sem criar nada.
export function calcularEquipe(estado, itens) {
  const lista = Array.isArray(itens) ? itens : [];
  const falha = lista.find((item) => item && (item.error !== undefined || item.calendar_id !== undefined));
  if (falha || lista.length === 0) return recusa(estado, 'agenda_indisponivel');
  const ocupados = intervalosOcupados(lista.filter((item) => item && item.start && item.end));
  const agoraMs = Date.parse(estado.agora);
  const bloco = Number(estado.parametros?.bloco_minutos);

  if (estado.operacao === 'horarios') {
    const livres = livresAte(estado.parametros, agoraMs, estado.ate_ms, ocupados).filter((ms) => ms >= estado.de_ms && ms < estado.ate_ms);
    return comMarca({
      ...estado,
      rota: 'responder',
      resposta: { ok: true, estado: 'horarios', bloco_minutos: bloco, horarios: livres.map((ms) => descreverHorario(ms, bloco)) },
    });
  }

  const livres = livresAte(estado.parametros, agoraMs, estado.fim_ms + UM_DIA_MS, ocupados);
  if (!livres.includes(estado.inicio_ms)) return recusa(estado, 'horario_ocupado');
  return comMarca({
    ...estado,
    rota: 'criar',
    evento: {
      evento_id: estado.evento_id,
      inicio_local: isoLocal(estado.inicio_ms),
      fim_local: isoLocal(estado.fim_ms),
      inicio: new Date(estado.inicio_ms).toISOString(),
      fim: new Date(estado.fim_ms).toISOString(),
      titulo: textoLimpo(estado.parametros?.titulo_evento),
      descricao: textoLimpo(estado.parametros?.descricao_evento),
      convidados: montarConvidados({ email: estado.email, email_parceiro: '' }, estado.parametros),
    },
  });
}

// Depois de "Criar Evento" (e de "Recuperar Evento"). Como no fluxo 4: só é
// reunião marcada se o evento voltou com id, Meet e o horário pedido. O Meet
// pode chegar atrasado: uma leitura pelo id antes de desistir. Evento criado
// e sem Meet sai do calendário (compensar).
export function lerCriacaoEquipe(estado, resposta, { recuperando = false } = {}) {
  const pedido = { evento_id: estado.evento.evento_id, inicio: estado.evento.inicio, fim: estado.evento.fim };
  if (falhouChamada(resposta)) {
    // 409: o mesmo pedido já criou o evento (repetição); lê de novo.
    if (!recuperando) return comMarca({ ...estado, rota: 'recuperar', erro_google: descreverErro(resposta) });
    return recusa(estado, 'agenda_indisponivel');
  }
  const conferido = conferirEvento(resposta, pedido);
  if (conferido.ok) {
    return comMarca({
      ...estado,
      rota: 'responder',
      resposta: { ok: true, estado: 'marcada', evento_id: conferido.evento_id, link: conferido.link, inicio: pedido.inicio, fim: pedido.fim },
    });
  }
  const criado = typeof resposta?.id === 'string' && resposta.id === pedido.evento_id && resposta.status !== 'cancelled';
  if (criado && !recuperando && conferido.motivo === 'sem_link_meet') return comMarca({ ...estado, rota: 'recuperar' });
  if (criado) return comMarca({ ...estado, rota: 'compensar', resposta: { ok: false, erro: conferido.motivo } });
  return recusa(estado, conferido.motivo);
}

// Depois de "Apagar Evento" (desfazer ou compensar). Evento que já não existe
// conta como apagado.
export function lerExclusaoEquipe(estado, resposta) {
  if (estado.rota === 'compensar') return comMarca({ ...estado, rota: 'responder' });
  const ok = !falhouChamada(resposta) || situacaoDoEvento(resposta, {}).estado === 'apagado';
  return comMarca({ ...estado, rota: 'responder', resposta: ok ? { ok: true, estado: 'desfeita' } : { ok: false, erro: 'agenda_indisponivel' } });
}

// Última saída do fluxo: é o corpo da resposta do webhook. Só o resultado,
// nunca os parâmetros nem o id do calendário.
export function montarRespostaEquipe(estado) {
  return estado?.resposta && typeof estado.resposta === 'object' ? estado.resposta : { ok: false, erro: 'falha_interna' };
}
