import { describe, expect, it, vi } from "vitest";
import { agendaDoAmbiente, criarClienteGoogle, googleConfigurado } from "./google";

/**
 * Cliente do Google por fetch, contra um fetch falso que imita as respostas
 * documentadas da API (OAuth, Calendar v3 e Drive v3). Nenhuma chamada real.
 */

const CREDENCIAL = { clientId: "id-de-teste", clientSecret: "segredo-de-teste", refreshToken: "refresh-de-teste" };

interface Chamada {
  url: string;
  metodo: string;
  cabecalhos: Record<string, string>;
  corpo: string;
}

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

function criarFetchFalso(rotas: (url: URL, init: RequestInit, n: number) => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const impl = vi.fn(async (entrada: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(entrada));
    chamadas.push({
      url: url.toString(),
      metodo: String(init.method ?? "GET"),
      cabecalhos: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>)),
      corpo: String(init.body ?? ""),
    });
    return rotas(url, init, chamadas.length);
  });
  return { impl: impl as unknown as typeof fetch, chamadas };
}

const token = (n = 1, expira = 3600) => json({ access_token: `token-${n}`, expires_in: expira, token_type: "Bearer" });

describe("token do Google", () => {
  it("troca o refresh token pelo token de acesso e o guarda até pouco antes de vencer", async () => {
    let agora = 1_000_000;
    let tokens = 0;
    const f = criarFetchFalso((url) => {
      if (url.host === "oauth2.googleapis.com") return token(++tokens, 3600);
      return json({ id: "ev1" });
    });
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl, agora: () => agora });
    await cliente.obterEvento("cal", "ev1");
    await cliente.obterEvento("cal", "ev1");
    expect(tokens).toBe(1);
    const pedidoToken = f.chamadas[0]!;
    expect(pedidoToken.url).toBe("https://oauth2.googleapis.com/token");
    const form = new URLSearchParams(pedidoToken.corpo);
    expect(form.get("grant_type")).toBe("refresh_token");
    expect(form.get("refresh_token")).toBe("refresh-de-teste");
    expect(form.get("client_id")).toBe("id-de-teste");
    expect(f.chamadas[1]!.cabecalhos.authorization).toBe("Bearer token-1");

    // perto do vencimento (margem de um minuto) o token é renovado
    agora += 3600 * 1000 - 30_000;
    await cliente.obterEvento("cal", "ev1");
    expect(tokens).toBe(2);
    expect(f.chamadas.at(-1)!.cabecalhos.authorization).toBe("Bearer token-2");
  });

  it("401 com o token guardado: renova uma vez e repete uma vez", async () => {
    let tokens = 0;
    let chamadasAoCalendario = 0;
    const f = criarFetchFalso((url) => {
      if (url.host === "oauth2.googleapis.com") return token(++tokens);
      chamadasAoCalendario += 1;
      return chamadasAoCalendario === 1 ? json({ error: { code: 401, message: "Invalid Credentials" } }, 401) : json({ id: "ev1" });
    });
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    expect(await cliente.obterEvento("cal", "ev1")).toEqual({ id: "ev1" });
    expect(tokens).toBe(2);
    expect(chamadasAoCalendario).toBe(2);
  });

  it("401 que se repete não gira em laço", async () => {
    const f = criarFetchFalso((url) => (url.host === "oauth2.googleapis.com" ? token() : json({ error: { message: "Invalid Credentials" } }, 401)));
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    expect(await cliente.obterEvento("cal", "ev1")).toEqual({ error: "HTTP 401", httpCode: "401" });
    expect(f.impl).toHaveBeenCalledTimes(4); // token, calendário, token, calendário
  });

  it("refresh token revogado vira erro, nunca exceção, e nenhuma chamada ao calendário sai", async () => {
    const f = criarFetchFalso(() => json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400));
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    const r = await cliente.obterEvento("cal", "ev1");
    // só o código: a descrição em texto do Google não é guardada
    expect(r.error).toBe("token_google: HTTP 400 invalid_grant");
    expect(f.chamadas).toHaveLength(1);
    expect((await cliente.ocupado(["cal"], "2026-11-24T00:00:00-03:00", "2026-12-01T00:00:00-03:00"))[0]).toMatchObject({ error: expect.stringContaining("token_google") });
  });

  it("falha de rede vira erro", async () => {
    const f = criarFetchFalso(() => {
      throw new Error("ECONNRESET");
    });
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    const r = await cliente.apagarEvento("cal", "ev1");
    expect(r.error).toContain("token_google");
    expect(r.error).not.toContain("ECONNRESET");
  });

  it("[revisão de segurança] a mensagem crua do Google nunca é guardada: só HTTP e código de máquina", async () => {
    const texto = "Invalid attendee email carla@example.com for calendar agenda@exemplo.invalid";
    const f = criarFetchFalso((url) =>
      url.host === "oauth2.googleapis.com" ? token() : json({ error: { code: 400, status: "INVALID_ARGUMENT", message: texto } }, 400),
    );
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    const r = await cliente.obterEvento("cal", "ev1");
    expect(r).toEqual({ error: "HTTP 400 INVALID_ARGUMENT", httpCode: "400" });
    expect(JSON.stringify(r)).not.toContain("carla@example.com");
    // código que não é de máquina (frase, e-mail) também não passa
    const g = criarFetchFalso((url) => (url.host === "oauth2.googleapis.com" ? token() : json({ error: { status: texto } }, 400)));
    expect(await criarClienteGoogle(CREDENCIAL, { fetchImpl: g.impl }).obterEvento("cal", "ev1")).toEqual({ error: "HTTP 400", httpCode: "400" });
  });

  it("[revisão de segurança] convidado sem formato de e-mail não chega ao Google", async () => {
    const f = criarFetchFalso((url) => (url.host === "oauth2.googleapis.com" ? token() : json({ id: "ev1" })));
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    const ev = { evento_id: "kraam1", titulo: "t", descricao: "d", inicio_local: "x", fim_local: "y" };
    expect(await cliente.criarEvento("c", { ...ev, convidados: ["carla@example.com", "x@y.co, z@w.co"] })).toEqual({ error: "email_invalido", httpCode: "400" });
    expect(f.impl).not.toHaveBeenCalled();
  });
});

describe("Calendar", () => {
  function clienteComCalendario(resposta: (url: URL, init: RequestInit) => Response) {
    const proprias: Chamada[] = [];
    const f = criarFetchFalso((url, init) => {
      if (url.host === "oauth2.googleapis.com") return token();
      proprias.push({
        url: url.toString(),
        metodo: String(init.method ?? "GET"),
        cabecalhos: {},
        corpo: String(init.body ?? ""),
      });
      return resposta(url, init);
    });
    return { cliente: criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl }), chamadas: proprias };
  }

  it("freeBusy: uma chamada para todos os calendários, fuso de São Paulo, só os intervalos ocupados", async () => {
    const f = criarFetchFalso((url) =>
      url.host === "oauth2.googleapis.com"
        ? token()
        : json({
            calendars: {
              principal: { busy: [{ start: "2026-11-24T12:00:00Z", end: "2026-11-24T13:00:00Z" }] },
              apoio: { busy: [] },
            },
          }),
    );
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    const itens = await cliente.ocupado(["principal", "apoio"], "2026-11-24T00:00:00-03:00", "2026-12-08T00:00:00-03:00");
    expect(itens).toEqual([{ start: "2026-11-24T12:00:00Z", end: "2026-11-24T13:00:00Z" }]);
    const pedido = f.chamadas[1]!;
    expect(pedido.url).toBe("https://www.googleapis.com/calendar/v3/freeBusy");
    expect(pedido.metodo).toBe("POST");
    expect(JSON.parse(pedido.corpo)).toEqual({
      timeMin: "2026-11-24T00:00:00-03:00",
      timeMax: "2026-12-08T00:00:00-03:00",
      timeZone: "America/Sao_Paulo",
      items: [{ id: "principal" }, { id: "apoio" }],
    });
  });

  it("freeBusy: calendário sem acesso volta com errors e vazio, e isso é falha, não horário livre", async () => {
    const { cliente } = clienteComCalendario(() =>
      json({ calendars: { principal: { busy: [] }, apoio: { busy: [], errors: [{ domain: "global", reason: "notFound" }] } } }),
    );
    expect(await cliente.ocupado(["principal", "apoio"], "a", "b")).toEqual([{ error: "calendario_sem_acesso", httpCode: "403" }]);
  });

  it("freeBusy: calendário que nem aparece na resposta também é falha", async () => {
    const { cliente } = clienteComCalendario(() => json({ calendars: { principal: { busy: [] } } }));
    expect(await cliente.ocupado(["principal", "apoio"], "a", "b")).toEqual([{ error: "calendario_sem_acesso", httpCode: "403" }]);
  });

  it("criar evento: conferenceDataVersion=1, sendUpdates=all, id da Isadora, Meet por createRequest e convite", async () => {
    const { cliente, chamadas } = clienteComCalendario((url) =>
      json({ id: "kraam" + "a".repeat(32), status: "confirmed", hangoutLink: "https://meet.google.com/abc-defg-hij", url: url.toString() }),
    );
    const evento = await cliente.criarEvento("agenda@exemplo.invalid", {
      evento_id: "kraam" + "a".repeat(32),
      titulo: "Reunião inicial Kraamzorg",
      descricao: "Sem compromisso.",
      inicio_local: "2026-11-24T09:00:00-03:00",
      fim_local: "2026-11-24T09:30:00-03:00",
      convidados: ["carla@example.com"],
    });
    expect(evento.hangoutLink).toBe("https://meet.google.com/abc-defg-hij");
    const c = chamadas[0]!;
    const url = new URL(c.url);
    expect(url.pathname).toBe("/calendar/v3/calendars/agenda%40exemplo.invalid/events");
    expect(url.searchParams.get("conferenceDataVersion")).toBe("1");
    expect(url.searchParams.get("sendUpdates")).toBe("all");
    expect(JSON.parse(c.corpo)).toMatchObject({
      id: "kraam" + "a".repeat(32),
      summary: "Reunião inicial Kraamzorg",
      start: { dateTime: "2026-11-24T09:00:00-03:00", timeZone: "America/Sao_Paulo" },
      end: { dateTime: "2026-11-24T09:30:00-03:00", timeZone: "America/Sao_Paulo" },
      attendees: [{ email: "carla@example.com" }],
      conferenceData: { createRequest: { requestId: "kraam" + "a".repeat(32), conferenceSolutionKey: { type: "hangoutsMeet" } } },
    });
  });

  it("[R8] criar evento liga a transcrição automática na sala do Meet (acha o id pelo código e faz o patch)", async () => {
    const { cliente, chamadas } = clienteComCalendario((url) => {
      if (url.toString().startsWith("https://meet.googleapis.com/v2/spaces/abc-defg-hij")) return json({ name: "spaces/Xy12_ab" });
      if (url.toString().startsWith("https://meet.googleapis.com/v2/spaces/Xy12_ab")) return json({ name: "spaces/Xy12_ab" });
      return json({ id: "kraam1", hangoutLink: "https://meet.google.com/abc-defg-hij", conferenceData: { conferenceId: "abc-defg-hij" } });
    });
    const evento = await cliente.criarEvento("c", { evento_id: "kraam1", titulo: "t", descricao: "d", inicio_local: "x", fim_local: "y", convidados: [] });
    expect(evento.hangoutLink).toBe("https://meet.google.com/abc-defg-hij");
    const patch = chamadas.find((c) => c.url.includes("/spaces/Xy12_ab"))!;
    expect(patch).toBeDefined();
    expect(new URL(patch.url).searchParams.get("updateMask")).toBe("config.artifactConfig.transcriptionConfig.autoTranscriptionGeneration");
    expect(JSON.parse(patch.corpo)).toEqual({ config: { artifactConfig: { transcriptionConfig: { autoTranscriptionGeneration: "ON" } } } });
  });

  it("[R8] transcrição recusada pelo Meet não derruba o evento criado", async () => {
    const { cliente } = clienteComCalendario((url) =>
      url.toString().includes("meet.googleapis.com")
        ? json({ error: { code: 403, status: "PERMISSION_DENIED" } }, 403)
        : json({ id: "kraam1", hangoutLink: "https://meet.google.com/abc-defg-hij" }),
    );
    const evento = await cliente.criarEvento("c", { evento_id: "kraam1", titulo: "t", descricao: "d", inicio_local: "x", fim_local: "y", convidados: [] });
    expect(evento).toMatchObject({ id: "kraam1" });
  });

  it("criar evento repetido (409) volta como erro com o código, para o fluxo ler o evento pelo id", async () => {
    const { cliente } = clienteComCalendario(() => json({ error: { code: 409, message: "The requested identifier already exists." } }, 409));
    expect(
      await cliente.criarEvento("c", { evento_id: "kraam1", titulo: "t", descricao: "d", inicio_local: "x", fim_local: "y", convidados: [] }),
    ).toEqual({ error: "HTTP 409", httpCode: "409" });
  });

  it("mover usa PATCH com start e end e avisa os convidados", async () => {
    const { cliente, chamadas } = clienteComCalendario(() => json({ id: "ev1" }));
    await cliente.moverEvento("cal", "ev1", "2026-11-25T10:00:00-03:00", "2026-11-25T10:30:00-03:00");
    const c = chamadas[0]!;
    expect(c.metodo).toBe("PATCH");
    expect(new URL(c.url).searchParams.get("sendUpdates")).toBe("all");
    expect(JSON.parse(c.corpo)).toEqual({
      start: { dateTime: "2026-11-25T10:00:00-03:00", timeZone: "America/Sao_Paulo" },
      end: { dateTime: "2026-11-25T10:30:00-03:00", timeZone: "America/Sao_Paulo" },
    });
  });

  it("apagar devolve 204 sem corpo como sucesso, e 410 chega com o código para contar como já apagado", async () => {
    const ok = clienteComCalendario(() => new Response(null, { status: 204 }));
    expect(await ok.cliente.apagarEvento("cal", "ev1")).toEqual({ success: true });
    expect(ok.chamadas[0]!.metodo).toBe("DELETE");
    const gone = clienteComCalendario(() => json({ error: { code: 410, message: "Resource has been deleted" } }, 410));
    expect(await gone.cliente.apagarEvento("cal", "ev1")).toEqual({ error: "HTTP 410", httpCode: "410" });
  });

  it("o id do evento e do calendário vão codificados na URL", async () => {
    const { cliente, chamadas } = clienteComCalendario(() => json({ id: "x" }));
    await cliente.obterEvento("a b/c@x", "ev/../1");
    expect(chamadas[0]!.url).toBe("https://www.googleapis.com/calendar/v3/calendars/a%20b%2Fc%40x/events/ev%2F..%2F1");
  });
});

describe("Drive", () => {
  it("exporta o Doc como texto simples", async () => {
    const f = criarFetchFalso((url) => (url.host === "oauth2.googleapis.com" ? token() : new Response("Texto da transcrição", { status: 200 })));
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    expect(await cliente.exportarDoc("doc123")).toEqual({ data: "Texto da transcrição" });
    const url = new URL(f.chamadas[1]!.url);
    expect(url.pathname).toBe("/drive/v3/files/doc123/export");
    expect(url.searchParams.get("mimeType")).toBe("text/plain");
  });

  it("403 do Drive (transcrição ainda não liberada) chega como erro com o código", async () => {
    const f = criarFetchFalso((url) => (url.host === "oauth2.googleapis.com" ? token() : json({ error: { message: "forbidden" } }, 403)));
    const cliente = criarClienteGoogle(CREDENCIAL, { fetchImpl: f.impl });
    expect(await cliente.exportarDoc("doc123")).toEqual({ error: "HTTP 403", httpCode: "403" });
  });
});

describe("ambiente", () => {
  it("sem variáveis, o Google não está configurado e a agenda vira cliente que falha", async () => {
    expect(googleConfigurado({})).toBe(false);
    const { cliente } = agendaDoAmbiente({});
    expect(await cliente.ocupado(["x"], "a", "b")).toEqual([{ error: "google_nao_configurado" }]);
    expect(await cliente.criarEvento("x", { evento_id: "k", titulo: "", descricao: "", inicio_local: "", fim_local: "", convidados: [] })).toEqual({
      error: "google_nao_configurado",
    });
  });

  it("com as quatro variáveis, está configurado e os calendários de ocupação incluem o da reunião", () => {
    const env = {
      GOOGLE_CLIENT_ID: "a",
      GOOGLE_CLIENT_SECRET: "b",
      GOOGLE_REFRESH_TOKEN: "c",
      GOOGLE_CALENDAR_ID: "principal@exemplo.invalid",
      GOOGLE_CALENDAR_IDS_OCUPACAO: " apoio1@exemplo.invalid , apoio2@exemplo.invalid,principal@exemplo.invalid",
    };
    expect(googleConfigurado(env)).toBe(true);
    expect(agendaDoAmbiente(env).config).toEqual({
      calendarioReuniao: "principal@exemplo.invalid",
      calendariosOcupacao: ["principal@exemplo.invalid", "apoio1@exemplo.invalid", "apoio2@exemplo.invalid"],
    });
  });

  it("agenda simulada fora de homologação é recusada (nunca calendário de teste em produção)", async () => {
    const antes = { ...process.env };
    process.env.NEXT_PUBLIC_APP_ENV = "producao";
    try {
      const env = { GOOGLE_AGENDA_SIMULADA: "1" };
      expect(googleConfigurado(env)).toBe(false);
      const { cliente } = agendaDoAmbiente(env);
      expect(await cliente.ocupado(["x"], "a", "b")).toEqual([{ error: "agenda_simulada_fora_de_homologacao" }]);
    } finally {
      process.env = antes;
    }
  });

  it("agenda simulada em homologação usa o calendário de teste, sem rede", async () => {
    const antes = { ...process.env };
    process.env.NEXT_PUBLIC_APP_ENV = "homologacao";
    delete process.env.VERCEL_ENV;
    try {
      const env = { GOOGLE_AGENDA_SIMULADA: "1" };
      expect(googleConfigurado(env)).toBe(true);
      const { cliente, config } = agendaDoAmbiente(env);
      expect(config.calendarioReuniao).toBe("calendario-simulado");
      expect(await cliente.ocupado(["calendario-simulado"], "2026-11-24T00:00:00-03:00", "2026-11-25T00:00:00-03:00")).toEqual([]);
      expect(await cliente.exportarDoc("x")).toEqual({ error: "sem_drive_simulado" });
    } finally {
      process.env = antes;
    }
  });
});
