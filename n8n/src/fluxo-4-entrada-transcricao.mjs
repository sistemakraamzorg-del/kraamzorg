// Fluxo 4, entrada D: transcrição do Gemini (Google Meet) chega sozinha à
// sessão de orientação (R6d, docs/sessoes/r6d-transcricao-google.md).
// Fica no fluxo 4 porque a credencial do Google mora só nele (T-11).
//
// A cada `config.transcricaoGoogle.verificarACadaMinutos` (padrão 10) pergunta
// ao banco as reuniões passadas sem transcrição. Com
// parametro.transcricao_google_ativa falso a lista vem vazia e nada mais roda.
// Para cada uma: lê o evento pelo id do banco, acha o Google Doc de
// transcrição anexado, exporta como texto pela API do Drive (a mesma
// credencial Google, com o escopo drive.meet.readonly acrescentado) e entrega
// a agente.gravar_transcricao_google, que só escreve. Nenhum nome de família
// passa por aqui.
//
// Com agendaSimulada ligado, o evento vem da rota de captura do app e o
// export vira chamada à mesma rota, sem credencial: nunca sai chamada real
// ao Drive.

import { credencialDoConfig } from './lib/construtor.mjs';

export const NOS_TRANSCRICAO = {
  gatilho: 'Transcrição · A Cada Intervalo',
  reunioes: 'Transcrição · Reuniões Sem Transcrição',
  separar: 'Transcrição · Separar Reuniões',
  lerEvento: 'Transcrição · Ler Evento',
  acharAnexo: 'Transcrição · Achar Anexo',
  temAnexo: 'Transcrição · Tem Anexo?',
  exportar: 'Transcrição · Exportar Texto do Doc',
  lerTexto: 'Transcrição · Ler Texto',
  temTexto: 'Transcrição · Tem Texto?',
  gravar: 'Transcrição · Gravar',
};

export const URL_EXPORT_DRIVE = 'https://www.googleapis.com/drive/v3/files/';

function localizadorDoCalendario(valor) {
  return { __rl: true, mode: 'id', value: valor };
}

export function montarEntradaTranscricao({ c, config, noCalendario, calendarioDaReuniao }) {
  const { ligar, se, postgres, code } = c;
  const N = NOS_TRANSCRICAO;
  const opcoes = config.transcricaoGoogle ?? {};
  const minutos = Number.isInteger(opcoes.verificarACadaMinutos) && opcoes.verificarACadaMinutos > 0 ? opcoes.verificarACadaMinutos : 10;
  const chaveCredencial = opcoes.credencial ?? 'googleCalendar';
  const tipoCredencial = opcoes.tipoCredencial ?? 'googleCalendarOAuth2Api';
  if (!config.credenciais?.[chaveCredencial]) throw new Error(`config.credenciais.${chaveCredencial} é obrigatório para a entrada D do fluxo 4`);
  const y = 3400;

  c.no('scheduleTrigger', N.gatilho, { rule: { interval: [{ field: 'minutes', minutesInterval: minutos }] } }, [-2000, y]);
  postgres(N.reunioes, 'select agente.reunioes_sem_transcricao() as resultado', [], [-1780, y]);
  code(N.separar, 'transcricao-google.js', 'return separarReunioes($input.first().json).map((json) => ({ json, pairedItem: 0 }));', [-1560, y], {
    modo: 'runOnceForAllItems',
  });
  noCalendario(
    N.lerEvento,
    'eventos/obter',
    {
      resource: 'event',
      operation: 'get',
      calendar: localizadorDoCalendario(calendarioDaReuniao),
      eventId: '={{ $json.evento_id }}',
      options: {},
    },
    '{ calendar_id: ' + JSON.stringify(calendarioDaReuniao) + ', evento_id: $json.evento_id }',
    [-1340, y],
  );
  code(N.acharAnexo, 'transcricao-google.js', `return { json: acharAnexoTranscricao($(${JSON.stringify(N.separar)}).item.json, $json) };`, [-1120, y]);
  se(N.temAnexo, "$json.proximo === 'exportar'", [-900, y]);

  const simulada = config.homologacao?.agendaSimulada === true;
  if (simulada) {
    const base = String(config.homologacao.urlCaptura).replace(/\/$/, '');
    c.no(
      'httpRequest',
      N.exportar,
      {
        method: 'POST',
        url: `${base}/agenda/drive/exportar`,
        authentication: 'none',
        sendBody: true,
        specifyBody: 'json',
        jsonBody: '={{ { arquivo_id: $json.arquivo_id } }}',
        options: { timeout: 30000, response: { response: { responseFormat: 'text', outputPropertyName: 'data' } } },
      },
      [-680, y - 100],
      { onError: 'continueRegularOutput' },
    );
  } else {
    c.no(
      'httpRequest',
      N.exportar,
      {
        method: 'GET',
        url: `=${URL_EXPORT_DRIVE}{{ encodeURIComponent($json.arquivo_id) }}/export`,
        authentication: 'predefinedCredentialType',
        nodeCredentialType: tipoCredencial,
        sendQuery: true,
        queryParameters: { parameters: [{ name: 'mimeType', value: 'text/plain' }] },
        options: { timeout: 30000, response: { response: { responseFormat: 'text', outputPropertyName: 'data' } } },
      },
      [-680, y - 100],
      { credentials: { [tipoCredencial]: credencialDoConfig(config, chaveCredencial) }, onError: 'continueRegularOutput' },
    );
  }
  code(N.lerTexto, 'transcricao-google.js', `return { json: lerTextoExportado($(${JSON.stringify(N.temAnexo)}).item.json, $json) };`, [-460, y - 100]);
  se(N.temTexto, "$json.proximo === 'gravar'", [-240, y - 100]);
  postgres(
    N.gravar,
    'select agente.gravar_transcricao_google($1, $2, $3, $4) as resultado',
    ['$json.tipo', '$json.reuniao_id', '$json.evento_id', '$json.transcricao'],
    [-20, y - 200],
  );

  ligar(N.gatilho, N.reunioes);
  ligar(N.reunioes, N.separar);
  ligar(N.separar, N.lerEvento);
  ligar(N.lerEvento, N.acharAnexo);
  ligar(N.acharAnexo, N.temAnexo);
  ligar(N.temAnexo, N.exportar, 0);
  ligar(N.exportar, N.lerTexto);
  ligar(N.lerTexto, N.temTexto);
  ligar(N.temTexto, N.gravar, 0);
}
