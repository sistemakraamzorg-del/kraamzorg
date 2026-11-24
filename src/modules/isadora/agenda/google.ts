import "server-only";
import { ehHomologacao } from "@/app/api/teste/uazapi/_lib/guarda";
import { obterCalendarioTeste } from "@/app/api/teste/uazapi/_lib/agenda";
import { emailValido } from "../../../../n8n/src/code/agenda.js";

/**
 * [v4.9] Cliente do Google Calendar e do Drive por `fetch`, só no servidor
 * (PRD D-32, 11.15). A credencial mora nas variáveis GOOGLE_* e só este módulo
 * as lê. Nenhuma função aqui lança: toda falha volta como `{ error, httpCode }`,
 * o mesmo formato que o nó do Google Calendar do n8n entregava ao fluxo 4, para
 * as funções puras de `n8n/src/code/agenda*.js` lerem sem saber a diferença
 * (404 e 410 chegam como httpCode e contam como "evento apagado").
 *
 * Escopos mínimos (docs/sessoes/r7-agenda.md): calendar.events (criar, ler,
 * mover e apagar o evento da reunião), calendar.freebusy (só livre e ocupado) e
 * drive.meet.readonly (só a transcrição que o Meet anexa ao evento).
 * [R8] meetings.space.settings (não sensível): liga a transcrição automática na
 * sala do Meet que o Calendar acabou de criar, para a ata chegar sem ninguém
 * lembrar de clicar em "Transcrever".
 */

export const FUSO = "America/Sao_Paulo";
const API = "https://www.googleapis.com";
const API_MEET = "https://meet.googleapis.com/v2";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
/** Folga antes de o token vencer, para não usá-lo no último segundo. */
const MARGEM_TOKEN_MS = 60_000;
const TIMEOUT_MS = 15_000;

export type ErroGoogle = { error: string; httpCode?: string };
/** Evento do Google (ou o erro) e intervalos ocupados. */
export type EventoGoogle = Record<string, unknown>;
export type ItemOcupado = { start?: string; end?: string } | ErroGoogle;

export interface EventoParaCriar {
  evento_id: string;
  titulo: string;
  descricao: string;
  /** "2026-10-03T10:00:00-03:00" (isoLocal). */
  inicio_local: string;
  fim_local: string;
  convidados: string[];
}

export interface ClienteGoogle {
  /** Intervalos ocupados dos calendários (um item por intervalo), ou `[{error}]`. */
  ocupado(calendarios: string[], timeMin: string, timeMax: string): Promise<ItemOcupado[]>;
  criarEvento(calendarId: string, evento: EventoParaCriar): Promise<EventoGoogle>;
  obterEvento(calendarId: string, eventoId: string): Promise<EventoGoogle>;
  moverEvento(calendarId: string, eventoId: string, inicioLocal: string, fimLocal: string): Promise<EventoGoogle>;
  apagarEvento(calendarId: string, eventoId: string): Promise<EventoGoogle>;
  /** Texto do Google Doc (transcrição do Meet), ou `{ error }`. */
  exportarDoc(arquivoId: string): Promise<{ data: string } | ErroGoogle>;
}

export interface ConfigAgenda {
  /** Agenda da coordenadora: onde o evento é criado, lido, movido e apagado. */
  calendarioReuniao: string;
  /** Calendários consultados só para ocupado e livre (inclui o da reunião). */
  calendariosOcupacao: string[];
}

export interface CredencialGoogle {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

interface OpcoesCliente {
  fetchImpl?: typeof fetch;
  agora?: () => number;
}

// ---------------------------------------------------------------------------
// Cliente real
// ---------------------------------------------------------------------------

/**
 * [revisão de segurança] Do erro do Google só sai o código: o HTTP e, quando vem, o
 * código de máquina (`invalid_grant` no token, `error.status` na API, como
 * `PERMISSION_DENIED`). A mensagem em texto (`error.message`, `error_description`)
 * nunca é guardada: pode citar e-mail de convidado, id de agenda ou trecho do pedido, e
 * este erro vai para `erro_google`, para o log e para a resposta da ferramenta.
 */
function codigoDoGoogle(corpo: unknown, status: number): string {
  const erro = (corpo as { error?: unknown } | null)?.error;
  const codigo = typeof erro === "string" ? erro : (erro as { status?: unknown } | null)?.status;
  return typeof codigo === "string" && /^[A-Za-z_]{1,40}$/.test(codigo) ? `HTTP ${status} ${codigo}` : `HTTP ${status}`;
}

/** Falha de rede: só o nome do erro (a mensagem do `fetch` pode trazer a URL, com o id da agenda). */
function falhaDeRede(erro: unknown): string {
  return `falha_de_rede${erro instanceof Error && erro.name ? ` ${erro.name}` : ""}`;
}

export function criarClienteGoogle(
  credencial: CredencialGoogle,
  { fetchImpl = fetch, agora = Date.now }: OpcoesCliente = {},
): ClienteGoogle {
  // Token de acesso em memória: vale até pouco antes de vencer. Em
  // serverless cada instância guarda o seu; renovar é uma chamada barata.
  let token: { valor: string; venceEm: number } | null = null;

  async function renovarToken(): Promise<string | ErroGoogle> {
    try {
      const resposta = await fetchImpl(URL_TOKEN, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: credencial.clientId,
          client_secret: credencial.clientSecret,
          refresh_token: credencial.refreshToken,
          grant_type: "refresh_token",
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const json = (await resposta.json().catch(() => null)) as {
        access_token?: unknown;
        expires_in?: unknown;
      } | null;
      if (!resposta.ok || typeof json?.access_token !== "string") {
        return { error: `token_google: ${codigoDoGoogle(json, resposta.status)}`, httpCode: String(resposta.status) };
      }
      const segundos = Number(json.expires_in);
      token = {
        valor: json.access_token,
        venceEm: agora() + (Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : 3_000_000),
      };
      return token.valor;
    } catch (erro) {
      return { error: `token_google: ${falhaDeRede(erro)}` };
    }
  }

  async function tokenValido(): Promise<string | ErroGoogle> {
    if (token && token.venceEm - MARGEM_TOKEN_MS > agora()) return token.valor;
    return renovarToken();
  }

  // Chamada autenticada. 401: o token foi revogado ou venceu antes do previsto;
  // renova uma vez e repete uma vez.
  async function chamar(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    tipoDaResposta: "json" | "texto" = "json",
  ): Promise<{ ok: true; dados: unknown } | ErroGoogle> {
    for (let tentativa = 0; tentativa < 2; tentativa += 1) {
      const t = await tokenValido();
      if (typeof t !== "string") return t;
      try {
        const resposta = await fetchImpl(caminho.startsWith("https://") ? caminho : `${API}${caminho}`, {
          method: metodo,
          headers: {
            authorization: `Bearer ${t}`,
            ...(corpo === undefined ? {} : { "content-type": "application/json" }),
          },
          body: corpo === undefined ? undefined : JSON.stringify(corpo),
          cache: "no-store",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (resposta.status === 401 && tentativa === 0) {
          token = null;
          continue;
        }
        if (!resposta.ok) {
          const json = await resposta.json().catch(() => null);
          return { error: codigoDoGoogle(json, resposta.status), httpCode: String(resposta.status) };
        }
        // DELETE devolve 204 sem corpo.
        if (resposta.status === 204) return { ok: true, dados: { success: true } };
        return { ok: true, dados: tipoDaResposta === "texto" ? await resposta.text() : await resposta.json() };
      } catch (erro) {
        return { error: falhaDeRede(erro) };
      }
    }
    return { error: "nao_autorizado", httpCode: "401" };
  }

  const calendario = (id: string) => `/calendar/v3/calendars/${encodeURIComponent(id)}`;

  // [R8] Transcrição automática na sala do Meet do evento. O patch só aceita o
  // id da sala (spaces/{id}); o código da reunião serve só para achá-lo. Falha
  // aqui nunca derruba o agendamento: sem ela, a Edilaine liga na chamada.
  async function ligarTranscricao(evento: EventoGoogle): Promise<void> {
    const conferencia = evento.conferenceData as { conferenceId?: unknown } | undefined;
    const link = typeof evento.hangoutLink === "string" ? evento.hangoutLink : "";
    const codigo =
      typeof conferencia?.conferenceId === "string"
        ? conferencia.conferenceId
        : (link.match(/meet\.google\.com\/([a-z]+-[a-z]+-[a-z]+)/)?.[1] ?? "");
    if (!/^[a-z]+-[a-z]+-[a-z]+$/.test(codigo)) return;
    const sala = await chamar("GET", `${API_MEET}/spaces/${codigo}`);
    const nome = "ok" in sala ? (sala.dados as { name?: unknown }).name : null;
    if (typeof nome !== "string" || !/^spaces\/[\w-]+$/.test(nome)) {
      console.error("[agenda] transcricao_automatica: sala nao encontrada", "httpCode" in sala ? sala.httpCode : "");
      return;
    }
    const r = await chamar(
      "PATCH",
      `${API_MEET}/${nome}?updateMask=config.artifactConfig.transcriptionConfig.autoTranscriptionGeneration`,
      { config: { artifactConfig: { transcriptionConfig: { autoTranscriptionGeneration: "ON" } } } },
    );
    if (!("ok" in r)) console.error("[agenda] transcricao_automatica: recusada", r.httpCode ?? "", r.error);
  }
  const comoEvento = (r: { ok: true; dados: unknown } | ErroGoogle): EventoGoogle =>
    "ok" in r ? (r.dados as EventoGoogle) : r;

  return {
    async ocupado(calendarios, timeMin, timeMax) {
      const r = await chamar("POST", "/calendar/v3/freeBusy", {
        timeMin,
        timeMax,
        timeZone: FUSO,
        items: calendarios.map((id) => ({ id })),
      });
      if (!("ok" in r)) return [r];
      const mapa = ((r.dados as { calendars?: Record<string, { busy?: unknown; errors?: unknown[] }> }).calendars ?? {});
      const itens: ItemOcupado[] = [];
      for (const id of calendarios) {
        const c = mapa[id];
        // Calendário sem acesso volta com `errors` e `busy` vazio: tratar como
        // livre faria a Isadora oferecer horário que está ocupado.
        if (!c || (Array.isArray(c.errors) && c.errors.length > 0)) {
          return [{ error: "calendario_sem_acesso", httpCode: "403" }];
        }
        for (const b of Array.isArray(c.busy) ? (c.busy as { start?: string; end?: string }[]) : []) {
          itens.push({ start: b.start, end: b.end });
        }
      }
      return itens;
    },

    async criarEvento(calendarId, ev) {
      // Última barreira: convidado que não tem formato de e-mail não vai ao Google.
      if (!ev.convidados.every((email) => emailValido(email))) return { error: "email_invalido", httpCode: "400" };
      // conferenceDataVersion=1 é o que faz o Google criar o Meet; sem ele o
      // conferenceData é ignorado em silêncio. O requestId é o próprio id do
      // evento: repetir o pedido não cria outro Meet.
      const r = await chamar("POST", `${calendario(calendarId)}/events?conferenceDataVersion=1&sendUpdates=all`, {
        id: ev.evento_id,
        summary: ev.titulo,
        description: ev.descricao,
        start: { dateTime: ev.inicio_local, timeZone: FUSO },
        end: { dateTime: ev.fim_local, timeZone: FUSO },
        attendees: ev.convidados.map((email) => ({ email })),
        reminders: { useDefault: true },
        conferenceData: {
          createRequest: { requestId: ev.evento_id, conferenceSolutionKey: { type: "hangoutsMeet" } },
        },
      });
      const evento = comoEvento(r);
      if ("ok" in r) await ligarTranscricao(evento);
      return evento;
    },

    async obterEvento(calendarId, eventoId) {
      return comoEvento(await chamar("GET", `${calendario(calendarId)}/events/${encodeURIComponent(eventoId)}`));
    },

    async moverEvento(calendarId, eventoId, inicioLocal, fimLocal) {
      return comoEvento(
        await chamar("PATCH", `${calendario(calendarId)}/events/${encodeURIComponent(eventoId)}?sendUpdates=all`, {
          start: { dateTime: inicioLocal, timeZone: FUSO },
          end: { dateTime: fimLocal, timeZone: FUSO },
        }),
      );
    },

    async apagarEvento(calendarId, eventoId) {
      return comoEvento(
        await chamar("DELETE", `${calendario(calendarId)}/events/${encodeURIComponent(eventoId)}?sendUpdates=all`),
      );
    },

    async exportarDoc(arquivoId) {
      const r = await chamar("GET", `/drive/v3/files/${encodeURIComponent(arquivoId)}/export?mimeType=text%2Fplain`, undefined, "texto");
      return "ok" in r ? { data: String(r.dados) } : r;
    },
  };
}

// ---------------------------------------------------------------------------
// Modo simulado (homologação) e cliente indisponível
// ---------------------------------------------------------------------------

type CalendarioSimulado = ReturnType<typeof obterCalendarioTeste>;

function erroDoSimulado(erro: unknown): ErroGoogle {
  const e = erro as { message?: string; httpCode?: string };
  return { error: e.message ?? "erro do calendário simulado", ...(e.httpCode ? { httpCode: e.httpCode } : {}) };
}

/**
 * O calendário de teste (n8n/src/lib/calendario-simulado.mjs) chamado direto,
 * sem passar pela rede: é a mesma instância que as rotas de controle de
 * `/api/teste/uazapi` enxergam. Não tem Drive: a transcrição nunca chega.
 * ponytail: vale numa instância só, como a loja da captura; em serverless
 * com várias instâncias o teste usa uma só (o roteiro de homologação roda
 * contra um servidor).
 */
export function criarClienteSimulado(simulado: Pick<CalendarioSimulado, "executarHttp"> = obterCalendarioTeste()): ClienteGoogle {
  const executar = (operacao: string, corpo: Record<string, unknown>): EventoGoogle => {
    try {
      return simulado.executarHttp(operacao, corpo) as EventoGoogle;
    } catch (erro) {
      return erroDoSimulado(erro);
    }
  };
  return {
    async ocupado(calendarios, timeMin, timeMax) {
      const itens: ItemOcupado[] = [];
      for (const id of calendarios) {
        try {
          const lista = simulado.executarHttp("livre-ocupado", { calendar_id: id, time_min: timeMin, time_max: timeMax }) as unknown as {
            start: string;
            end: string;
          }[];
          itens.push(...lista);
        } catch (erro) {
          return [erroDoSimulado(erro)];
        }
      }
      return itens;
    },
    async criarEvento(calendarId, ev) {
      return executar("eventos", {
        calendar_id: calendarId,
        id: ev.evento_id,
        summary: ev.titulo,
        description: ev.descricao,
        start: ev.inicio_local,
        end: ev.fim_local,
        attendees: ev.convidados,
      });
    },
    async obterEvento(calendarId, eventoId) {
      return executar("eventos/obter", { calendar_id: calendarId, evento_id: eventoId });
    },
    async moverEvento(calendarId, eventoId, inicioLocal, fimLocal) {
      return executar("eventos/atualizar", { calendar_id: calendarId, evento_id: eventoId, start: inicioLocal, end: fimLocal });
    },
    async apagarEvento(calendarId, eventoId) {
      return executar("eventos/excluir", { calendar_id: calendarId, evento_id: eventoId });
    },
    async exportarDoc() {
      return { error: "sem_drive_simulado" };
    },
  };
}

/** Todas as chamadas falham com o mesmo motivo: o fluxo cai no caminho "Google fora do ar" (consulta à equipe). */
export function criarClienteIndisponivel(motivo: string): ClienteGoogle {
  const falha = async (): Promise<ErroGoogle> => ({ error: motivo });
  return {
    ocupado: async () => [{ error: motivo }],
    criarEvento: falha,
    obterEvento: falha,
    moverEvento: falha,
    apagarEvento: falha,
    exportarDoc: falha,
  };
}

// ---------------------------------------------------------------------------
// Ambiente
// ---------------------------------------------------------------------------

export interface AgendaDoAmbiente {
  cliente: ClienteGoogle;
  config: ConfigAgenda;
}

type Ambiente = Record<string, string | undefined>;

function listaDeCalendarios(texto: string | undefined): string[] {
  return (texto ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Simulado: só em homologação e só com GOOGLE_AGENDA_SIMULADA=1. */
function simuladaPedida(env: Ambiente): boolean {
  return env.GOOGLE_AGENDA_SIMULADA === "1";
}

/** A agenda tem como funcionar (credencial completa ou calendário simulado em homologação)? */
export function googleConfigurado(env: Ambiente = process.env): boolean {
  if (simuladaPedida(env)) return ehHomologacao();
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN && env.GOOGLE_CALENDAR_ID);
}

let clienteReal: { chave: string; cliente: ClienteGoogle } | null = null;

/**
 * Cliente e calendários do ambiente. Sem configuração (ou GOOGLE_AGENDA_SIMULADA
 * fora de homologação) devolve um cliente que falha, nunca um erro: a Isadora
 * trata como Google fora do ar, abre a consulta e não promete horário.
 */
export function agendaDoAmbiente(env: Ambiente = process.env): AgendaDoAmbiente {
  const principal = env.GOOGLE_CALENDAR_ID?.trim() || (simuladaPedida(env) ? "calendario-simulado" : "");
  const config: ConfigAgenda = {
    calendarioReuniao: principal,
    calendariosOcupacao: [...new Set([principal, ...listaDeCalendarios(env.GOOGLE_CALENDAR_IDS_OCUPACAO)].filter(Boolean))],
  };
  if (simuladaPedida(env)) {
    if (!ehHomologacao()) return { cliente: criarClienteIndisponivel("agenda_simulada_fora_de_homologacao"), config };
    return { cliente: criarClienteSimulado(), config };
  }
  if (!googleConfigurado(env)) return { cliente: criarClienteIndisponivel("google_nao_configurado"), config };
  const chave = `${env.GOOGLE_CLIENT_ID}:${env.GOOGLE_REFRESH_TOKEN}`;
  if (clienteReal?.chave !== chave) {
    clienteReal = {
      chave,
      cliente: criarClienteGoogle({
        clientId: env.GOOGLE_CLIENT_ID as string,
        clientSecret: env.GOOGLE_CLIENT_SECRET as string,
        refreshToken: env.GOOGLE_REFRESH_TOKEN as string,
      }),
    };
  }
  return { cliente: clienteReal.cliente, config };
}
