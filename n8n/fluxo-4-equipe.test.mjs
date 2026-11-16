// Testes do fluxo 4, entrada C "Agenda da Equipe" (docs/sessoes/agenda-edilaine.md):
// o JSON gerado pelo build rodando no simulador, a partir do webhook, com o
// Google Calendar de mentira e um banco de mentira que só devolve
// `agente.parametros_agenda()`. Dados fictícios.

import { test, describe, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { gerarFluxos } from './build.mjs';
import { carregarConfig } from './src/lib/config.mjs';
import { simularFluxo } from './src/lib/simulador.mjs';
import { criarCalendarioSimulado } from './src/lib/calendario-simulado.mjs';
import { NOS_EQUIPE } from './src/fluxo-4-entrada-equipe.mjs';
import { idEventoEquipe, normalizarPedidoEquipe } from './src/code/agenda-equipe.js';
import { eventoEhDaIsadora } from './src/code/agenda.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const CALENDARIO = 'EXEMPLO-calendario-reuniao-inicial@group.calendar.google.invalid';
const PEDIDO = '11111111-2222-4333-8444-555555555555';
// Quinta-feira 01/10/2026, 15h em São Paulo.
const AGORA = Date.parse('2026-10-01T15:00:00-03:00');

const PARAMETROS = {
  ok: true,
  configurada: true,
  bloco_minutos: 30,
  faixas: {
    seg: [['09:00', '12:00'], ['14:00', '18:00']],
    ter: [['09:00', '12:00'], ['14:00', '18:00']],
    qua: [['09:00', '12:00'], ['14:00', '18:00']],
    qui: [['09:00', '12:00'], ['14:00', '18:00']],
    sex: [['09:00', '12:00'], ['14:00', '18:00']],
  },
  periodos: {},
  antecedencia_dias: 1,
  hora_minima: '09:00',
  intervalo_minutos: 0,
  janela_dias: 14,
  titulo_evento: 'Reunião inicial Kraamzorg',
  descricao_evento: 'Conversa de 30 minutos com a Edilaine.',
  convidar_leonardo: false,
};

async function fluxo4() {
  const { config } = await carregarConfig('hml', AQUI, { log: () => {} });
  return gerarFluxos(config, 'hml').fluxo4;
}

function ambiente(fluxo, { parametros = PARAMETROS, semMeet = false } = {}) {
  const calendario = criarCalendarioSimulado();
  const servicos = {};
  for (const no of fluxo.nodes) {
    if (no.type === 'n8n-nodes-base.postgres') servicos[no.name] = () => [{ resultado: parametros }];
    if (no.type === 'n8n-nodes-base.googleCalendar') {
      servicos[no.name] = (p) => {
        const resposta = calendario.executarNoGoogle(p);
        if (semMeet && (p.operation === 'create' || p.operation === 'get')) {
          const { hangoutLink, conferenceData, ...resto } = resposta;
          return resto;
        }
        return resposta;
      };
    }
  }
  const chamar = (body) => simularFluxo(fluxo, { entrada: { headers: { 'x-kraamzorg-agenda': 'nao-deve-sair' }, body }, servicos, gatilho: NOS_EQUIPE.webhook }).saida[0];
  return { calendario, chamar };
}

describe('fluxo 4 · entrada C, agenda da equipe', () => {
  beforeEach(() => mock.timers.enable({ apis: ['Date'], now: AGORA }));
  afterEach(() => mock.timers.reset());

  test('horarios: só blocos da faixa, depois da antecedência e fora do ocupado', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo);
    calendario.ocupar(CALENDARIO, '2026-10-02T16:00:00-03:00', '2026-10-02T17:00:00-03:00');
    const resposta = chamar({ operacao: 'horarios', de: '2026-10-01', ate: '2026-10-02' });
    assert.equal(resposta.ok, true);
    const textos = resposta.horarios.map((h) => h.texto);
    // [v4.8, D-22] a antecedência em dias é só da Isadora: a equipe vê os horários de hoje que ainda não passaram
    assert.equal(textos[0], 'quinta, 01/10, às 15h30', 'hoje, depois de agora (15h)');
    assert.ok(textos.includes('sexta, 02/10, às 9h'), 'o dia seguinte inteiro, a partir da hora mínima');
    assert.ok(!textos.includes('sexta, 02/10, às 16h') && !textos.includes('sexta, 02/10, às 16h30'), 'ocupado não aparece');
    assert.ok(textos.includes('sexta, 02/10, às 17h30'));
    assert.ok(!JSON.stringify(resposta).includes(CALENDARIO), 'o id do calendário não sai');
    assert.ok(!JSON.stringify(resposta).includes('nao-deve-sair'), 'o segredo do cabeçalho não sai');
  });

  test('horarios: período maior que 14 dias é recusado sem consultar o Google', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo);
    assert.deepEqual(chamar({ operacao: 'horarios', de: '2026-10-01', ate: '2026-10-30' }), { ok: false, erro: 'periodo_longo' });
    assert.equal(calendario.chamadas.length, 0);
  });

  test('agenda sem faixa configurada: recusa, nada é consultado', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo, { parametros: { ...PARAMETROS, configurada: false } });
    assert.deepEqual(chamar({ operacao: 'horarios', de: '2026-10-05', ate: '2026-10-09' }), { ok: false, erro: 'agenda_nao_configurada' });
    assert.equal(calendario.chamadas.length, 0);
  });

  test('marcar: confere de novo e cria o evento com Meet, convite e título sem nome', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo);
    const resposta = chamar({ operacao: 'marcar', pedido_id: PEDIDO, inicio: '2026-10-05T10:00:00-03:00', email: 'familia@exemplo.invalid' });
    assert.equal(resposta.ok, true, JSON.stringify(resposta));
    assert.match(resposta.link, /^https:\/\/meet\.google\.com\//);
    assert.equal(resposta.evento_id, idEventoEquipe(PEDIDO));
    assert.equal(eventoEhDaIsadora({ id: resposta.evento_id }), false, 'a Isadora nunca move nem apaga o evento da equipe');
    const [evento] = calendario.eventosAtivos(CALENDARIO);
    assert.equal(evento.summary, 'Reunião inicial Kraamzorg');
    assert.deepEqual(evento.attendees, [{ email: 'familia@exemplo.invalid' }]);
    const ops = calendario.chamadas.map((c) => c.operacao);
    assert.ok(ops.indexOf('livre-ocupado') < ops.indexOf('criar'), 'consulta antes de criar');
  });

  test('marcar: horário ocupado, fora da faixa ou que já passou não cria nada', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo);
    calendario.ocupar(CALENDARIO, '2026-10-05T10:00:00-03:00', '2026-10-05T10:30:00-03:00');
    const pedir = (inicio) => chamar({ operacao: 'marcar', pedido_id: PEDIDO, inicio, email: 'familia@exemplo.invalid' });
    assert.deepEqual(pedir('2026-10-05T10:00:00-03:00'), { ok: false, erro: 'horario_ocupado' });
    assert.deepEqual(pedir('2026-10-05T12:30:00-03:00'), { ok: false, erro: 'horario_ocupado' }, 'fora da faixa');
    assert.deepEqual(pedir('2026-10-05T10:10:00-03:00'), { ok: false, erro: 'horario_ocupado' }, 'fora do bloco');
    assert.deepEqual(pedir('2026-10-01T14:30:00-03:00'), { ok: false, erro: 'horario_ocupado' }, 'horário de hoje que já passou');
    assert.equal(calendario.chamadasDe('criar').length, 0);
  });

  test('[v4.8, D-22] marcar para o mesmo dia é da equipe: horário de hoje ainda livre cria o evento', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo);
    const resposta = chamar({ operacao: 'marcar', pedido_id: PEDIDO, inicio: '2026-10-01T16:00:00-03:00', email: 'familia@exemplo.invalid' });
    assert.equal(resposta.ok, true, JSON.stringify(resposta));
    assert.equal(calendario.chamadasDe('criar').length, 1);
  });

  test('marcar: o mesmo pedido duas vezes não cria dois eventos', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo);
    const corpo = { operacao: 'marcar', pedido_id: PEDIDO, inicio: '2026-10-05T10:00:00-03:00', email: 'familia@exemplo.invalid' };
    assert.equal(chamar(corpo).ok, true);
    assert.equal(chamar(corpo).ok, false, 'o horário já está ocupado pelo próprio evento');
    assert.equal(calendario.eventosAtivos(CALENDARIO).length, 1);
  });

  test('marcar: evento sem Meet sai do calendário e a resposta é erro', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo, { semMeet: true });
    const resposta = chamar({ operacao: 'marcar', pedido_id: PEDIDO, inicio: '2026-10-05T10:00:00-03:00', email: 'familia@exemplo.invalid' });
    assert.deepEqual(resposta, { ok: false, erro: 'sem_link_meet' });
    assert.equal(calendario.eventosAtivos(CALENDARIO).length, 0);
  });

  test('desfazer: apaga só evento da equipe; evento da Isadora é recusado na entrada', async () => {
    const fluxo = await fluxo4();
    const { calendario, chamar } = ambiente(fluxo);
    const marcada = chamar({ operacao: 'marcar', pedido_id: PEDIDO, inicio: '2026-10-05T10:00:00-03:00', email: 'familia@exemplo.invalid' });
    assert.deepEqual(chamar({ operacao: 'desfazer', evento_id: marcada.evento_id }), { ok: true, estado: 'desfeita' });
    assert.equal(calendario.eventosAtivos(CALENDARIO).length, 0);
    assert.deepEqual(chamar({ operacao: 'desfazer', evento_id: 'kraam' + 'a'.repeat(32) }), { ok: false, erro: 'evento_invalido' });
  });

  test('entrada: e-mail, pedido e operação inválidos são recusados', () => {
    const agora = new Date(AGORA).toISOString();
    assert.equal(normalizarPedidoEquipe({ body: { operacao: 'marcar', pedido_id: PEDIDO, inicio: '2026-10-05T10:00:00-03:00', email: 'x' } }, { agora }).resposta.erro, 'email_invalido');
    assert.equal(normalizarPedidoEquipe({ body: { operacao: 'marcar', pedido_id: 'abc', inicio: '2026-10-05T10:00:00-03:00', email: 'a@b.com' } }, { agora }).resposta.erro, 'pedido_invalido');
    assert.equal(normalizarPedidoEquipe({ body: { operacao: 'apagar_tudo' } }, { agora }).resposta.erro, 'operacao_invalida');
  });

  test('estrutura: webhook com Header Auth por credencial e resposta pelo último nó', async () => {
    const fluxo = await fluxo4();
    const webhook = fluxo.nodes.find((n) => n.name === NOS_EQUIPE.webhook);
    assert.equal(webhook.parameters.authentication, 'headerAuth');
    assert.ok(webhook.credentials.httpHeaderAuth.id);
    assert.equal(webhook.parameters.responseMode, 'lastNode');
  });
});
