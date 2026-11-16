// Fluxo 4, entrada D: transcrição do Gemini (Google Meet) para a sessão de
// orientação (R6d, docs/sessoes/r6d-transcricao-google.md).
//
// Contrato do banco:
//   agente.reunioes_sem_transcricao() -> {ok, ativa, termos_titulo: [texto],
//     itens: [{tipo, reuniao_id, evento_id}]}
//   agente.gravar_transcricao_google(tipo, reuniao_id, evento_id, texto) ->
//     {ok, gravada, motivo}
// O id da reunião e o do evento vêm sempre do banco. Anexo que ainda não
// existe, 403 ou 404 do Google valem "ainda não": a reunião volta à lista
// depois do intervalo do parâmetro.

export const MIME_DOC_GOOGLE = 'application/vnd.google-apps.document';

function semAcento(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Saída do nó Postgres ({resultado: {...}}) -> um item por reunião.
export function separarReunioes(entrada) {
  const r = entrada?.resultado;
  if (!r || r.ok !== true || r.ativa !== true || !Array.isArray(r.itens)) return [];
  const termos = (Array.isArray(r.termos_titulo) ? r.termos_titulo : []).filter((t) => typeof t === 'string' && t.trim());
  if (termos.length === 0) return [];
  return r.itens
    .filter((i) => i && typeof i.reuniao_id === 'string' && typeof i.evento_id === 'string' && i.evento_id && typeof i.tipo === 'string')
    .map((i) => ({ tipo: i.tipo, reuniao_id: i.reuniao_id, evento_id: i.evento_id, termos }));
}

// Evento do Google Agenda -> id do Doc de transcrição, ou nulo. Só Google Doc
// cujo título tem um dos termos do parâmetro (o Meet anexa também gravação e
// anotações do Gemini); com mais de um, fica o último anexado.
export function acharAnexoTranscricao(reuniao, evento) {
  const base = { tipo: reuniao.tipo, reuniao_id: reuniao.reuniao_id, evento_id: reuniao.evento_id };
  if (!evento || evento.error || evento.id !== reuniao.evento_id) return { ...base, arquivo_id: null, proximo: 'parar' };
  const termos = (reuniao.termos ?? []).map(semAcento);
  const docs = (Array.isArray(evento.attachments) ? evento.attachments : []).filter(
    (a) =>
      a &&
      a.mimeType === MIME_DOC_GOOGLE &&
      typeof a.fileId === 'string' &&
      /^[A-Za-z0-9_-]{10,}$/.test(a.fileId) &&
      termos.some((t) => semAcento(a.title).includes(t)),
  );
  const escolhido = docs[docs.length - 1];
  return escolhido ? { ...base, arquivo_id: escolhido.fileId, proximo: 'exportar' } : { ...base, arquivo_id: null, proximo: 'parar' };
}

// Resposta do export do Drive (texto em `data`) -> o que vai ao banco.
export function lerTextoExportado(reuniao, resposta) {
  const base = { tipo: reuniao.tipo, reuniao_id: reuniao.reuniao_id, evento_id: reuniao.evento_id };
  const texto = typeof resposta?.data === 'string' && !resposta.error ? resposta.data.replace(/^﻿/, '').trim() : '';
  return texto ? { ...base, transcricao: texto, proximo: 'gravar' } : { ...base, transcricao: null, proximo: 'parar' };
}
