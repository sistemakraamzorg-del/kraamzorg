// Fluxo 4, entrada C: Agenda da Equipe (docs/sessoes/agenda-edilaine.md).
// A tela "Agenda da Edilaine" do app (Sessões de venda) vê os horários livres
// da reunião inicial e marca à mão, com Google Meet, mesmo com a Isadora
// desligada. Fica dentro do fluxo 4 porque a credencial do Google mora só
// nele (T-11, CLAUDE.md); este arquivo só separa os nós para não misturar com
// as entradas A e B. Mesmas regras de horário da Isadora (`agenda.js` e
// `agente.parametros_agenda()`) e mesmo calendário.
//
// Entrada: webhook POST chamado só pelo servidor do app, com o segredo
// compartilhado no cabeçalho (credencial Header Auth do n8n; o mesmo valor
// fica na variável de ambiente do app, nunca no repositório). Responde com a
// saída do último nó ("Equipe · Resposta"). Nenhum nome, telefone ou id de
// família passa por aqui: quem grava a sessão de venda é o app, pela
// `api.agendar_sessao_venda`.

import { idEstavel } from './lib/id-estavel.mjs';
import { credencialDoConfig } from './lib/construtor.mjs';

export const NOS_EQUIPE = {
  webhook: 'Equipe · Webhook do App',
  normalizar: 'Equipe · Normalizar Pedido',
  rotear: 'Equipe · Rotear Pedido',
  buscarParametros: 'Equipe · Parâmetros da Agenda',
  lerParametros: 'Equipe · Ler Parâmetros',
  depoisDosParametros: 'Equipe · Depois dos Parâmetros',
  prepararConsulta: 'Equipe · Preparar Consulta',
  consultarOcupacao: 'Equipe · Consultar Ocupação',
  calcular: 'Equipe · Calcular Horários',
  depoisDoCalculo: 'Equipe · Depois do Cálculo',
  criarEvento: 'Equipe · Criar Evento',
  lerCriacao: 'Equipe · Ler Criação do Evento',
  depoisDaCriacao: 'Equipe · Depois da Criação',
  recuperarEvento: 'Equipe · Recuperar Evento',
  lerRecuperacao: 'Equipe · Ler Recuperação do Evento',
  prepararExclusao: 'Equipe · Preparar Exclusão',
  apagarEvento: 'Equipe · Apagar Evento',
  lerExclusao: 'Equipe · Ler Exclusão do Evento',
  resposta: 'Equipe · Resposta',
};

export const ROTAS_DO_PEDIDO = ['parametros', 'desfazer', 'responder'];
export const ROTAS_DOS_PARAMETROS = ['consultar', 'responder'];
export const ROTAS_DO_CALCULO = ['criar', 'responder'];
export const ROTAS_DA_CRIACAO = ['responder', 'recuperar', 'compensar'];

function localizadorDoCalendario(valor) {
  return { __rl: true, mode: 'id', value: valor };
}

// `c` é o construtor do fluxo 4 e `noCalendario` o helper de lá (nó do
// Google ou, com agendaSimulada, a rota de captura).
export function montarEntradaEquipe({ c, config, fluxoChave, noCalendario, calendarios, calendarioDaReuniao }) {
  const { ligar, escolha, postgres, code } = c;
  const N = NOS_EQUIPE;
  const caminho = config.webhooks?.agendaEquipe;
  if (typeof caminho !== 'string' || !/^[A-Za-z0-9_-]{8,}$/.test(caminho)) {
    throw new Error('config.webhooks.agendaEquipe é obrigatório para o fluxo 4 (letras, dígitos, - e _)');
  }
  if (!config.credenciais?.agendaEquipe) throw new Error('config.credenciais.agendaEquipe é obrigatório para o fluxo 4');
  const y = 2400;

  c.no(
    'webhook',
    N.webhook,
    { httpMethod: 'POST', path: caminho, authentication: 'headerAuth', responseMode: 'lastNode', responseData: 'firstEntryJson', options: {} },
    [-2000, y],
    { webhookId: idEstavel(`${fluxoChave}:webhookId:${N.webhook}`), credentials: { httpHeaderAuth: credencialDoConfig(config, 'agendaEquipe') } },
  );
  code(N.normalizar, 'agenda-equipe.js', 'return { json: normalizarPedidoEquipe($json, { agora: new Date().toISOString() }) };', [-1780, y]);
  escolha(N.rotear, '$json.rota', ROTAS_DO_PEDIDO, [-1560, y]);
  postgres(N.buscarParametros, 'select agente.parametros_agenda() as resultado', [], [-1340, y - 200]);
  code(
    N.lerParametros,
    'agenda-equipe.js',
    `return { json: lerParametrosEquipe($(${JSON.stringify(N.normalizar)}).item.json, $json) };`,
    [-1120, y - 200],
  );
  escolha(N.depoisDosParametros, '$json.rota', ROTAS_DOS_PARAMETROS, [-900, y - 200]);
  code(
    N.prepararConsulta,
    'agenda-equipe.js',
    `return prepararConsultaEquipe($input.first().json, { calendarios: ${JSON.stringify(calendarios)} }).map((json) => ({ json }));`,
    [-680, y - 300],
    { modo: 'runOnceForAllItems' },
  );
  noCalendario(
    N.consultarOcupacao,
    'livre-ocupado',
    {
      resource: 'calendar',
      operation: 'availability',
      calendar: localizadorDoCalendario('={{ $json.calendar_id }}'),
      timeMin: '={{ $json.time_min }}',
      timeMax: '={{ $json.time_max }}',
      options: { outputFormat: 'bookedSlots' },
    },
    '{ calendar_id: $json.calendar_id, time_min: $json.time_min, time_max: $json.time_max }',
    [-460, y - 300],
  );
  code(
    N.calcular,
    'agenda-equipe.js',
    `return [{ json: calcularEquipe($(${JSON.stringify(N.prepararConsulta)}).first().json.estado, $input.all().map((item) => item.json)) }];`,
    [-240, y - 300],
    { modo: 'runOnceForAllItems' },
  );
  escolha(N.depoisDoCalculo, '$json.rota', ROTAS_DO_CALCULO, [-20, y - 300]);
  noCalendario(
    N.criarEvento,
    'eventos',
    {
      resource: 'event',
      operation: 'create',
      calendar: localizadorDoCalendario(calendarioDaReuniao),
      start: '={{ $json.evento.inicio_local }}',
      end: '={{ $json.evento.fim_local }}',
      useDefaultReminders: true,
      additionalFields: {
        id: '={{ $json.evento.evento_id }}',
        summary: '={{ $json.evento.titulo }}',
        description: '={{ $json.evento.descricao }}',
        attendees: '={{ $json.evento.convidados }}',
        sendUpdates: 'all',
        conferenceDataUi: { conferenceDataValues: { conferenceSolution: 'hangoutsMeet' } },
      },
    },
    '{ calendar_id: ' +
      JSON.stringify(calendarioDaReuniao) +
      ', id: $json.evento.evento_id, summary: $json.evento.titulo, description: $json.evento.descricao, start: $json.evento.inicio_local, end: $json.evento.fim_local, attendees: $json.evento.convidados }',
    [200, y - 400],
  );
  code(
    N.lerCriacao,
    'agenda-equipe.js',
    `return { json: lerCriacaoEquipe($(${JSON.stringify(N.depoisDoCalculo)}).item.json, $json) };`,
    [420, y - 400],
  );
  escolha(N.depoisDaCriacao, '$json.rota', ROTAS_DA_CRIACAO, [640, y - 400]);
  noCalendario(
    N.recuperarEvento,
    'eventos/obter',
    { resource: 'event', operation: 'get', calendar: localizadorDoCalendario(calendarioDaReuniao), eventId: '={{ $json.evento.evento_id }}', options: {} },
    '{ calendar_id: ' + JSON.stringify(calendarioDaReuniao) + ', evento_id: $json.evento.evento_id }',
    [860, y - 600],
  );
  code(
    N.lerRecuperacao,
    'agenda-equipe.js',
    `return { json: lerCriacaoEquipe($(${JSON.stringify(N.depoisDaCriacao)}).item.json, $json, { recuperando: true }) };`,
    [1080, y - 600],
  );
  // Desfazer (id conferido no "Normalizar Pedido": só evento da equipe) e
  // compensar (o evento que este mesmo pedido acabou de criar). O nó de
  // exclusão troca o item pela resposta do Google: "Preparar Exclusão" guarda
  // o estado.
  code(N.prepararExclusao, null, 'return { json: $json };', [640, y + 200]);
  noCalendario(
    N.apagarEvento,
    'eventos/excluir',
    {
      resource: 'event',
      operation: 'delete',
      calendar: localizadorDoCalendario(calendarioDaReuniao),
      eventId: '={{ $json.evento?.evento_id ?? $json.evento_id }}',
      options: { sendUpdates: 'all' },
    },
    '{ calendar_id: ' + JSON.stringify(calendarioDaReuniao) + ', evento_id: $json.evento?.evento_id ?? $json.evento_id }',
    [860, y + 200],
  );
  code(
    N.lerExclusao,
    'agenda-equipe.js',
    `return { json: lerExclusaoEquipe($(${JSON.stringify(N.prepararExclusao)}).item.json, $json) };`,
    [1080, y + 200],
  );
  code(N.resposta, 'agenda-equipe.js', 'return { json: montarRespostaEquipe($json) };', [1300, y]);

  ligar(N.webhook, N.normalizar);
  ligar(N.normalizar, N.rotear);
  ligar(N.rotear, N.buscarParametros, 0);
  ligar(N.rotear, N.prepararExclusao, 1);
  ligar(N.rotear, N.resposta, 2);
  ligar(N.buscarParametros, N.lerParametros);
  ligar(N.lerParametros, N.depoisDosParametros);
  ligar(N.depoisDosParametros, N.prepararConsulta, 0);
  ligar(N.depoisDosParametros, N.resposta, 1);
  ligar(N.prepararConsulta, N.consultarOcupacao);
  ligar(N.consultarOcupacao, N.calcular);
  ligar(N.calcular, N.depoisDoCalculo);
  ligar(N.depoisDoCalculo, N.criarEvento, 0);
  ligar(N.depoisDoCalculo, N.resposta, 1);
  ligar(N.criarEvento, N.lerCriacao);
  ligar(N.lerCriacao, N.depoisDaCriacao);
  ligar(N.depoisDaCriacao, N.resposta, 0);
  ligar(N.depoisDaCriacao, N.recuperarEvento, 1);
  ligar(N.depoisDaCriacao, N.prepararExclusao, 2);
  ligar(N.recuperarEvento, N.lerRecuperacao);
  ligar(N.lerRecuperacao, N.depoisDaCriacao);
  ligar(N.prepararExclusao, N.apagarEvento);
  ligar(N.apagarEvento, N.lerExclusao);
  ligar(N.lerExclusao, N.resposta);
}
