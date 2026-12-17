// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { despacharNotificacao } from "./despachar";

const ORIGINAL = {
  UAZAPI_BASE_URL: process.env.UAZAPI_BASE_URL,
  UAZAPI_TOKEN: process.env.UAZAPI_TOKEN,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
};

beforeEach(() => {
  process.env.UAZAPI_BASE_URL = "https://uazapi.exemplo.com";
  process.env.UAZAPI_TOKEN = "token-teste";
  process.env.RESEND_API_KEY = "re_teste";
  process.env.RESEND_FROM_EMAIL = "central@kraamzorg.example";
});

afterEach(() => {
  Object.assign(process.env, ORIGINAL);
  vi.restoreAllMocks();
});

describe("despacharNotificacao", () => {
  it("push sem pessoa de destino não tenta a rede e diz o que falta", async () => {
    const resultados = await despacharNotificacao({
      titulo: "Título",
      canais: ["push"],
    });
    expect(resultados).toEqual([
      {
        canal: "push",
        destino: "-",
        ok: false,
        motivo: "O aviso no celular precisa de uma pessoa como destino.",
      },
    ]);
  });

  it("push com pessoa mas sem chaves VAPID configuradas: não envia e diz o motivo", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const resultados = await despacharNotificacao({
      titulo: "Título com o nome Helena",
      canais: ["push"],
      usuarioId: "u1",
    });
    expect(resultados[0]).toMatchObject({ canal: "push", ok: false });
    expect(resultados[0]?.motivo).toMatch(/VAPID/);
    vi.unstubAllEnvs();
  });

  it("whatsapp_interno envia para cada destino, sem checar o freio (categoria interna)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ id: "wa-1" }), { status: 200 }),
      ),
    );

    const resultados = await despacharNotificacao({
      titulo: "🚨 SAÚDE",
      corpo: "Assumir agora",
      canais: ["whatsapp_interno"],
      whatsappInterno: [{ telefoneOuJid: "12036@g.us" }],
    });

    expect(resultados).toEqual([
      {
        canal: "whatsapp_interno",
        destino: "12036@g.us",
        ok: true,
        motivo: undefined,
      },
    ]);
  });

  it("email envia para cada destinatário pelo Resend", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );

    const resultados = await despacharNotificacao({
      titulo: "Aviso",
      canais: ["email"],
      emails: ["equipe@kraamzorg.example"],
    });

    expect(resultados).toEqual([
      {
        canal: "email",
        destino: "equipe@kraamzorg.example",
        ok: true,
        motivo: undefined,
      },
    ]);
  });

  it("o assunto do e-mail é neutro: título com nome de família fica só no corpo", async () => {
    const buscar = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", buscar);

    await despacharNotificacao({
      titulo: "Família Teste Aurora quer contratar",
      canais: ["email"],
      emails: ["equipe@kraamzorg.example"],
    });

    const [, init] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    const corpo = JSON.parse(String(init.body)) as {
      subject: string;
      text: string;
    };
    expect(corpo.subject).not.toMatch(/Aurora/);
    expect(corpo.text).toMatch(/Aurora/);
  });

  it("preferências da pessoa desligam o canal que ela escolheu", async () => {
    const buscar = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", buscar);

    const resultados = await despacharNotificacao({
      titulo: "Aviso",
      canais: ["email", "push"],
      emails: ["equipe@kraamzorg.example"],
      preferencias: {
        usuarioId: "u1",
        push: true,
        whatsappInterno: true,
        email: false,
      },
    });

    expect(resultados.map((r) => r.canal)).toEqual(["push"]);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("sem canal nenhum, devolve lista vazia", async () => {
    expect(await despacharNotificacao({ titulo: "x", canais: [] })).toEqual([]);
  });
});

it("recibo interno opcional conserva o identificador, sem afirmar entrega",async()=>{
 vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify({messageid:"externo-1"}),{status:200})));
 try {
 for(const ativo of ["","1"]){
 vi.stubEnv("KZ_RECIBO_130",ativo);
 const [r]=await despacharNotificacao({titulo:"Teste",canais:["whatsapp_interno"],whatsappInterno:[{telefoneOuJid:"12036@g.us"}]});
 expect(r).toEqual({canal:"whatsapp_interno",destino:"12036@g.us",ok:true,...(ativo?{idExterno:"externo-1"}:{})});
 }
 } finally {vi.unstubAllEnvs();vi.unstubAllGlobals()}
});
