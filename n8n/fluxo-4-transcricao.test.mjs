// Testes do fluxo 4, entrada D "Transcrição do Google Meet" (R6d,
// docs/sessoes/r6d-transcricao-google.md): funções puras e o JSON gerado pelo
// build rodando no simulador, com banco, Google Agenda e Drive de mentira.
// Dados fictícios.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { gerarFluxos } from './build.mjs';
import { carregarConfig } from './src/lib/config.mjs';
import { simularFluxo } from './src/lib/simulador.mjs';
import { NOS_TRANSCRICAO as N, URL_EXPORT_DRIVE } from './src/fluxo-4-entrada-transcricao.mjs';
import { acharAnexoTranscricao, lerTextoExportado, separarReunioes, MIME_DOC_GOOGLE } from './src/code/transcricao-google.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SESSAO = '11111111-2222-4333-8444-555555555555';
const DOC_TRANSCRICAO = 'docTranscricao0123456789';
const TERMOS = ['Transcrição', 'Transcript'];

const reuniao = (extra = {}) => ({ tipo: 'sessao_venda', reuniao_id: SESSAO, evento_id: 'evento0001', termos: TERMOS, ...extra });
const anexo = (fileId, title, mimeType = MIME_DOC_GOOGLE) => ({ fileId, title, mimeType, fileUrl: `https://docs.exemplo.invalid/${fileId}` });

async function fluxo4(ajuste = (c) => c) {
  const { config } = await carregarConfig('hml', AQUI, { log: () => {} });
  return gerarFluxos(ajuste(structuredClone(config)), 'hml').fluxo4;
}

describe('transcrição do Google · funções puras', () => {
  test('separarReunioes: desligado, sem termos ou com erro do banco, nada sai', () => {
    assert.deepEqual(separarReunioes({ resultado: { ok: true, ativa: false, termos_titulo: [], itens: [] } }), []);
    assert.deepEqual(separarReunioes({ resultado: { ok: false, erro: 'x' } }), []);
    assert.deepEqual(separarReunioes({ resultado: { ok: true, ativa: true, termos_titulo: [], itens: [{ tipo: 'sessao_venda', reuniao_id: SESSAO, evento_id: 'e1' }] } }), []);
    assert.deepEqual(separarReunioes({}), []);
  });

  test('separarReunioes: um item por reunião, só com ids do banco e os termos', () => {
    const itens = separarReunioes({
      resultado: { ok: true, ativa: true, termos_titulo: TERMOS, itens: [{ tipo: 'sessao_venda', reuniao_id: SESSAO, evento_id: 'evento0001', nome: 'não deve sair' }, { reuniao_id: SESSAO }] },
    });
    assert.deepEqual(itens, [reuniao()]);
  });

  test('acharAnexoTranscricao: entre gravação, anotações do Gemini e transcrição, escolhe a transcrição', () => {
    const r = acharAnexoTranscricao(reuniao(), {
      id: 'evento0001',
      attachments: [
        anexo('videoGravacao012345', 'Reunião inicial - Gravação', 'video/mp4'),
        anexo('docAnotacoes0123456', 'Anotações do Gemini'),
        anexo(DOC_TRANSCRICAO, 'Reunião inicial (2026-11-16 10:00 GMT-3) - Transcrição'),
      ],
    });
    assert.equal(r.arquivo_id, DOC_TRANSCRICAO);
    assert.equal(r.proximo, 'exportar');
    assert.equal(r.reuniao_id, SESSAO);
  });

  test('acharAnexoTranscricao: título em inglês e sem acento também casam; com dois, fica o último', () => {
    const r = acharAnexoTranscricao(reuniao(), {
      id: 'evento0001',
      attachments: [anexo('docPrimeiro01234567', 'Meeting - Transcript'), anexo('docSegundo012345678', 'Reuniao - TRANSCRICAO')],
    });
    assert.equal(r.arquivo_id, 'docSegundo012345678');
  });

  test('acharAnexoTranscricao: sem anexo, só anotações, erro do Google ou outro evento: para', () => {
    for (const evento of [
      { id: 'evento0001' },
      { id: 'evento0001', attachments: [anexo('docAnotacoes0123456', 'Anotações do Gemini')] },
      { id: 'evento0001', attachments: [anexo('pdfTranscricao01234', 'Transcrição', 'application/pdf')] },
      { error: { message: 'Forbidden', httpCode: '403' } },
      { id: 'eventoOutro', attachments: [anexo(DOC_TRANSCRICAO, 'Transcrição')] },
      null,
    ]) {
      const r = acharAnexoTranscricao(reuniao(), evento);
      assert.equal(r.proximo, 'parar');
      assert.equal(r.arquivo_id, null);
    }
  });

  test('lerTextoExportado: texto limpo vai gravar; vazio ou erro param', () => {
    const r = lerTextoExportado(reuniao({ arquivo_id: DOC_TRANSCRICAO }), { data: '﻿ Fala 1\nFala 2 \n' });
    assert.deepEqual(r, { tipo: 'sessao_venda', reuniao_id: SESSAO, evento_id: 'evento0001', transcricao: 'Fala 1\nFala 2', proximo: 'gravar' });
    assert.equal(lerTextoExportado(reuniao(), { data: '   ' }).proximo, 'parar');
    assert.equal(lerTextoExportado(reuniao(), { error: { message: 'Not Found' } }).proximo, 'parar');
    assert.equal(lerTextoExportado(reuniao(), {}).transcricao, null);
  });
});

describe('transcrição do Google · fluxo 4 gerado', () => {
  test('estrutura: export pelo Drive com a credencial do Google, banco só por funções do agente', async () => {
    const fluxo = await fluxo4();
    const porNome = new Map(fluxo.nodes.map((n) => [n.name, n]));
    for (const nome of Object.values(N)) assert.ok(porNome.has(nome), `falta o nó ${nome}`);
    const exportar = porNome.get(N.exportar);
    assert.equal(exportar.parameters.method, 'GET');
    assert.ok(exportar.parameters.url.startsWith(`=${URL_EXPORT_DRIVE}`));
    assert.ok(exportar.parameters.url.endsWith('/export'));
    assert.deepEqual(exportar.parameters.queryParameters.parameters, [{ name: 'mimeType', value: 'text/plain' }]);
    assert.equal(exportar.parameters.nodeCredentialType, 'googleCalendarOAuth2Api');
    assert.deepEqual(Object.keys(exportar.credentials), ['googleCalendarOAuth2Api']);
    assert.equal(exportar.onError, 'continueRegularOutput');
    assert.equal(porNome.get(N.lerEvento).type, 'n8n-nodes-base.googleCalendar');
    assert.equal(porNome.get(N.reunioes).parameters.query, 'select agente.reunioes_sem_transcricao() as resultado');
    assert.equal(porNome.get(N.gravar).parameters.query, 'select agente.gravar_transcricao_google($1, $2, $3, $4) as resultado');
    // os ids que vão ao banco são os do banco, repassados pelos nós Code
    assert.equal(porNome.get(N.gravar).parameters.options.queryReplacement, '={{ [ $json.tipo, $json.reuniao_id, $json.evento_id, $json.transcricao ] }}');
    assert.equal(porNome.get(N.gatilho).parameters.rule.interval[0].minutesInterval, 10);
  });

  test('agendaSimulada: o export vai à rota de captura, sem credencial e sem googleapis', async () => {
    const fluxo = await fluxo4((c) => ({ ...c, homologacao: { ...c.homologacao, agendaSimulada: true } }));
    const exportar = fluxo.nodes.find((n) => n.name === N.exportar);
    assert.equal(exportar.credentials, undefined);
    assert.ok(!JSON.stringify(exportar).includes('googleapis'));
    assert.ok(exportar.parameters.url.endsWith('/agenda/drive/exportar'));
  });

  function ambiente(fluxo, { lista, evento, texto }) {
    const chamadas = { gravar: [], exportar: [], evento: [] };
    const servicos = {
      [N.reunioes]: () => [{ resultado: lista }],
      [N.lerEvento]: (p) => {
        chamadas.evento.push(p.eventId);
        return typeof evento === 'function' ? evento(p.eventId) : evento;
      },
      [N.exportar]: (p) => {
        chamadas.exportar.push(p.url);
        if (texto instanceof Error) throw texto;
        return { data: texto };
      },
      [N.gravar]: (p) => {
        chamadas.gravar.push(p.options.queryReplacement);
        return [{ resultado: { ok: true, gravada: true } }];
      },
    };
    const rodada = simularFluxo(fluxo, { entrada: {}, servicos, gatilho: N.gatilho });
    return { chamadas, rodada };
  }

  const LISTA = { ok: true, ativa: true, termos_titulo: TERMOS, itens: [{ tipo: 'sessao_venda', reuniao_id: SESSAO, evento_id: 'evento0001' }] };

  test('caminho feliz: lê o evento do banco, exporta o Doc e grava pelo id do banco', async () => {
    const fluxo = await fluxo4();
    const { chamadas } = ambiente(fluxo, {
      lista: LISTA,
      evento: (id) => ({ id, attachments: [anexo(DOC_TRANSCRICAO, 'Reunião - Transcrição')] }),
      texto: 'Fala sintética 1\nFala sintética 2',
    });
    assert.deepEqual(chamadas.evento, ['evento0001']);
    assert.deepEqual(chamadas.exportar, [`${URL_EXPORT_DRIVE}${DOC_TRANSCRICAO}/export`]);
    assert.deepEqual(chamadas.gravar, [['sessao_venda', SESSAO, 'evento0001', 'Fala sintética 1\nFala sintética 2']]);
  });

  test('desligado no banco: não lê evento, não exporta, não grava', async () => {
    const fluxo = await fluxo4();
    const { chamadas } = ambiente(fluxo, { lista: { ok: true, ativa: false, termos_titulo: [], itens: [] }, evento: {}, texto: 'x' });
    assert.deepEqual(chamadas, { gravar: [], exportar: [], evento: [] });
  });

  test('transcrição ainda não anexada: não exporta nem grava', async () => {
    const fluxo = await fluxo4();
    const { chamadas } = ambiente(fluxo, { lista: LISTA, evento: (id) => ({ id, attachments: [anexo('docAnotacoes0123456', 'Anotações do Gemini')] }), texto: 'x' });
    assert.equal(chamadas.evento.length, 1);
    assert.deepEqual(chamadas.exportar, []);
    assert.deepEqual(chamadas.gravar, []);
  });

  test('Drive recusa (sem escopo ou sem acesso): não grava e não quebra', async () => {
    const fluxo = await fluxo4();
    const { chamadas } = ambiente(fluxo, {
      lista: LISTA,
      evento: (id) => ({ id, attachments: [anexo(DOC_TRANSCRICAO, 'Transcrição')] }),
      texto: new Error('403 insufficientPermissions'),
    });
    assert.equal(chamadas.exportar.length, 1);
    assert.deepEqual(chamadas.gravar, []);
  });
});
