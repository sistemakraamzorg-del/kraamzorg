/* eslint-disable @typescript-eslint/no-explicit-any -- resposta da UAZAPI sem tipo publicado; cada campo é conferido na leitura */
import { describe, expect, it } from "vitest";
import {
  conectarInstancia,
  desconectarInstancia,
  lerSituacao,
  lerWebhook,
  ligarWebhookIsadora,
  situacaoConexao,
} from "./conexao-uazapi";

const QR = `data:image/png;base64,${"A".repeat(64)}`;

function uazapi(respostas: Record<string, { status?: number; corpo: unknown }[]>) {
  const chamadas: { url: string; metodo: string; corpo: any; token: string | null }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const caminho = new URL(url).pathname;
    const chave = `${init.method} ${caminho}`;
    chamadas.push({
      url,
      metodo: init.method!,
      corpo: init.body ? JSON.parse(String(init.body)) : undefined,
      token: (init.headers as Record<string, string>).token ?? null,
    });
    const fila = respostas[chave] ?? [];
    const r = fila.length > 1 ? fila.shift()! : fila[0];
    if (!r) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { config: { baseUrl: "https://uazapi.exemplo.invalid", token: "tk", fetchImpl }, chamadas };
}

describe("leitura da situação", () => {
  it("conectado: número do jid e nome do perfil, sem QR", () => {
    expect(
      lerSituacao({
        instance: { status: "connected", profileName: "Kraamzorg", qrcode: QR },
        status: { connected: true, loggedIn: true, jid: { user: "5511999999999", server: "s.whatsapp.net" } },
      }),
    ).toEqual({ ok: true, estado: "conectado", qrcode: null, numero: "+5511999999999", perfil: "Kraamzorg" });
  });

  it("conectando: devolve o QR; base64 sem prefixo ganha o prefixo; lixo vira null", () => {
    expect(lerSituacao({ instance: { status: "connecting", qrcode: QR } }).qrcode).toBe(QR);
    expect(lerSituacao({ instance: { status: "connecting", qrcode: "B".repeat(64) } }).qrcode).toBe(
      `data:image/png;base64,${"B".repeat(64)}`,
    );
    expect(lerSituacao({ instance: { status: "connecting", qrcode: "javascript:alert(1)".padEnd(40, "x") } }).qrcode).toBeNull();
  });

  it("formato alternativo do connect (só status.connected)", () => {
    expect(lerSituacao({ response: "Connecting", status: { connected: false } }).estado).toBe("desconectado");
    expect(lerSituacao({ status: { connected: true, loggedIn: true, jid: "5511988887777:3@s.whatsapp.net" } }).numero).toBe(
      "+5511988887777",
    );
  });

  it("webhook: prefere o que aponta para a rota da Isadora", () => {
    expect(lerWebhook([{ url: "https://n8n.exemplo.invalid/webhook/x", enabled: true }])).toEqual({
      url: "https://n8n.exemplo.invalid/webhook/x",
      ativo: true,
      saude: null,
      doApp: false,
    });
    expect(
      lerWebhook([
        { url: "https://n8n.exemplo.invalid/webhook/x" },
        { url: "https://app.exemplo.invalid/api/webhooks/uazapi", enabled: true, health: { status: "ok" } },
      ]),
    ).toMatchObject({ doApp: true, saude: "ok" });
    expect(lerWebhook({})).toBeNull();
  });
});

describe("chamadas à UAZAPI", () => {
  it("sem configuração: nao_configurada, sem chamar nada", async () => {
    expect(await situacaoConexao(null)).toEqual({ ok: false, erro: "nao_configurada" });
    expect(await conectarInstancia(null)).toEqual({ ok: false, erro: "nao_configurada" });
  });

  it("conectar a partir de desconectado pede o QR e relê a situação", async () => {
    const u = uazapi({
      "GET /instance/status": [
        { corpo: { instance: { status: "disconnected" } } },
        { corpo: { instance: { status: "connecting", qrcode: QR } } },
      ],
      "GET /webhook": [{ corpo: [] }],
      "POST /instance/connect": [{ corpo: { instance: { status: "connecting" } } }],
    });
    const r = await conectarInstancia(u.config);
    expect(r).toMatchObject({ ok: true, estado: "conectando", qrcode: QR, webhook: null });
    const connect = u.chamadas.find((c) => c.metodo === "POST");
    expect(connect).toMatchObject({ corpo: {}, token: "tk" });
  });

  it("já conectada: não chama o connect", async () => {
    const u = uazapi({
      "GET /instance/status": [{ corpo: { instance: { status: "connected" }, status: { connected: true } } }],
      "GET /webhook": [{ corpo: [] }],
    });
    expect(await conectarInstancia(u.config)).toMatchObject({ estado: "conectado" });
    expect(u.chamadas.some((c) => c.metodo === "POST")).toBe(false);
  });

  it("recusa da UAZAPI devolve só o código HTTP; 409 no connect segue para a situação", async () => {
    const recusa = uazapi({ "GET /instance/status": [{ status: 401, corpo: { error: "instance info not found" } }] });
    expect(await situacaoConexao(recusa.config)).toEqual({ ok: false, erro: "recusada", http: 401 });
    const andamento = uazapi({
      "GET /instance/status": [
        { corpo: { instance: { status: "disconnected" } } },
        { corpo: { instance: { status: "connecting", qrcode: QR } } },
      ],
      "GET /webhook": [{ corpo: [] }],
      "POST /instance/connect": [{ status: 409, corpo: {} }],
    });
    expect(await conectarInstancia(andamento.config)).toMatchObject({ estado: "conectando", qrcode: QR });
  });

  it("ligar o webhook manda a rota da Isadora, só messages, sem excluir nada", async () => {
    const u = uazapi({
      "POST /webhook": [{ corpo: [] }],
      "GET /instance/status": [{ corpo: { instance: { status: "connected" } } }],
      "GET /webhook": [{ corpo: [{ url: "https://app.exemplo.invalid/api/webhooks/uazapi", enabled: true }] }],
    });
    const r = await ligarWebhookIsadora("https://app.exemplo.invalid/", u.config);
    expect(u.chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({
      enabled: true,
      url: "https://app.exemplo.invalid/api/webhooks/uazapi",
      events: ["messages"],
      excludeMessages: [],
      addUrlEvents: false,
      addUrlTypesMessages: false,
    });
    expect(r).toMatchObject({ webhook: { doApp: true, ativo: true } });
  });

  it("desconectar chama o disconnect e relê", async () => {
    const u = uazapi({
      "POST /instance/disconnect": [{ corpo: { response: "Disconnected" } }],
      "GET /instance/status": [{ corpo: { instance: { status: "disconnected" } } }],
      "GET /webhook": [{ corpo: [] }],
    });
    expect(await desconectarInstancia(u.config)).toMatchObject({ estado: "desconectado" });
  });
});
