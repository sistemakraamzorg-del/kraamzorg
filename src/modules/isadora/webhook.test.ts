// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any --
   Corpo do webhook e dublês de teste, de forma livre. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as postDoCaminho } from "@/app/api/webhooks/uazapi/[segredo]/route";
import { POST as postDoCabecalho } from "@/app/api/webhooks/uazapi/route";
import { tratarMensagemUazapi, receberWebhookUazapi, segredoConfere, type DepWebhook } from "./webhook";
import { CONVERSA, JID, MENSAGEM, chamadasDe, criarCenario, indice } from "./testes/duble";

/**
 * A rota do webhook da UAZAPI do motor nativo: segredo próprio, instância,
 * grupo, eco, mensagem da equipe (pausa), mensagem da família (grava e agenda o
 * resto para depois da resposta). Só age com `agente_motor = nativo`.
 */

const INSTANCIA = "kraamzorg-teste";

function corpo({
  texto = "Olá! Gostaria de receber mais informações",
  tipo = "Conversation",
  mediaType,
  fromMe = false,
  wasSentByApi = false,
  trackSource,
  isGroup = false,
  chatid = JID,
  id = "msg-1",
  instancia = INSTANCIA,
  eventType = "messages",
}: Record<string, any> = {}) {
  return {
    EventType: eventType,
    instanceName: instancia,
    token: "token-do-corpo-nunca-lido",
    message: {
      chatid,
      sender_pn: chatid,
      text: texto,
      messageType: tipo,
      mediaType,
      fromMe,
      wasSentByApi,
      track_source: trackSource,
      isGroup,
      messageid: id,
      senderName: "Ana",
      messageTimestamp: 1000,
    },
    chat: { phone: "000000000001", wa_contactName: "Ana paciente potencial" },
  };
}

function montar(opcoes: Parameters<typeof criarCenario>[0] = {}, extra: { motor?: "n8n" | "nativo"; semBanco?: boolean; instancia?: string | null } = {}) {
  const cenario = criarCenario({
    ...opcoes,
    bancoFuncoes: {
      config_motor: () => ({ ok: true, motor: extra.motor ?? "nativo" }),
      registrar_mensagem: () => ({ ok: true, conversa_id: CONVERSA, mensagem_id: MENSAGEM, duplicada: false }),
      ...opcoes.bancoFuncoes,
    },
  });
  const agendadas: (() => Promise<unknown>)[] = [];
  const logs: { evento: string; dados?: Record<string, unknown> }[] = [];
  const dep: DepWebhook = {
    banco: () => cenario.dep.banco,
    bancoConfigurado: () => !extra.semBanco,
    instancia: () => (extra.instancia === undefined ? INSTANCIA : extra.instancia),
    montarDep: async () => cenario.dep,
    agendar: (t) => {
      agendadas.push(t);
    },
    log: (evento, dados) => {
      logs.push({ evento, dados });
    },
  };
  return { ...cenario, dep, agendadas, logs, webhook: dep };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("tratarMensagemUazapi", () => {
  it("mensagem da família: grava a entrada na hora e agenda o resto para depois da resposta", async () => {
    const c = montar();
    const r = await tratarMensagemUazapi(corpo(), c.webhook);
    expect(r).toEqual({ status: 200, corpo: { ok: true, registrada: true } });
    const registro = chamadasDe(c.chamadas, "registrar_mensagem")[0]!;
    expect(registro.args.slice(0, 6)).toEqual([JID, "entrada", "cliente", "Olá! Gostaria de receber mais informações", "texto", "msg-1"]);
    // nada de pipeline antes da resposta
    expect(c.eventos).not.toContain("banco:reivindicar_execucao");
    expect(c.agendadas).toHaveLength(1);

    await c.agendadas[0]!();
    expect(chamadasDe(c.chamadas, "reivindicar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, false]);
    expect(c.esperas[0]).toBe(20_000); // o agrupamento
    expect(c.enviados.length).toBeGreaterThan(0);
  });

  it("[0116] mensagem de anúncio de clique para o WhatsApp: guarda só os dados do anúncio, pela conversa do banco, sem texto no log", async () => {
    const c = montar({ bancoFuncoes: { registrar_anuncio: () => ({ ok: true, repetido: false }) } });
    const entrada = corpo({ texto: "Olá! Meu nome é Ana" }) as any;
    entrada.message.content = {
      text: "Olá! Meu nome é Ana",
      contextInfo: { externalAdReply: { sourceType: "ad", sourceId: "120210000000000001", sourceUrl: "https://fb.me/abc123", ctwaClid: "clid-1", title: "Campanha de dezembro", body: "Fale com a equipe" } },
    };
    const r = await tratarMensagemUazapi(entrada, c.webhook);
    expect(r.status).toBe(200);
    expect(chamadasDe(c.chamadas, "registrar_anuncio")[0]?.args).toEqual([
      CONVERSA,
      { anuncio_id: "120210000000000001", anuncio_url: "https://fb.me/abc123", anuncio_titulo: "Campanha de dezembro", anuncio_fonte: "ad", ctwa_clid: "clid-1" },
    ]);
    // o anúncio entra depois de a mensagem estar gravada, e a resposta segue normal
    expect(indice(c.eventos, "banco:registrar_mensagem")).toBeLessThan(indice(c.eventos, "banco:registrar_anuncio"));
    expect(c.agendadas).toHaveLength(1);
    const log = c.logs.find((l) => l.evento === "anuncio_detectado");
    expect(log?.dados).toEqual({ conversa_id: CONVERSA, gravado: true });
    expect(JSON.stringify(c.logs)).not.toMatch(/Ana|fb\.me|clid-1/);
  });

  it("[0116] mensagem comum, evento repetido e fala da equipe não registram anúncio; falha ao gravar não derruba a resposta", async () => {
    const comum = montar();
    await tratarMensagemUazapi(corpo(), comum.webhook);
    expect(chamadasDe(comum.chamadas, "registrar_anuncio")).toHaveLength(0);

    const anuncio = (extra: Record<string, any> = {}) => {
      const e = corpo(extra) as any;
      e.message.content = { contextInfo: { conversionSource: "FB_Ads", ctwaClid: "clid-2" } };
      return e;
    };
    const repetida = montar({ bancoFuncoes: { registrar_mensagem: () => ({ ok: true, conversa_id: CONVERSA, mensagem_id: null, duplicada: true }) } });
    await tratarMensagemUazapi(anuncio(), repetida.webhook);
    expect(chamadasDe(repetida.chamadas, "registrar_anuncio")).toHaveLength(0);

    const equipe = montar();
    await tratarMensagemUazapi(anuncio({ fromMe: true }), equipe.webhook);
    expect(chamadasDe(equipe.chamadas, "registrar_anuncio")).toHaveLength(0);

    const falha = montar({ bancoFuncoes: { registrar_anuncio: () => { throw new Error("banco fora"); } } });
    const r = await tratarMensagemUazapi(anuncio(), falha.webhook);
    expect(r).toEqual({ status: 200, corpo: { ok: true, registrada: true } });
    expect(falha.logs.find((l) => l.evento === "anuncio_detectado")?.dados).toEqual({ conversa_id: CONVERSA, gravado: false, nivel: "erro" });
    expect(falha.agendadas).toHaveLength(1);
  });

  it("eco do próprio envio (track_source do motor, ou enviado pela API) é ignorado, sem registrar nada", async () => {
    for (const extra of [{ trackSource: "kraamzorg-isadora" }, { wasSentByApi: true }, { trackSource: "kraamzorg-agente" }, { trackSource: "kraamzorg-app" }]) {
      const c = montar();
      const r = await tratarMensagemUazapi(corpo({ fromMe: true, ...extra }), c.webhook);
      expect(r.corpo).toMatchObject({ ignorado: "eco" });
      expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
      expect(c.agendadas).toHaveLength(0);
    }
  });

  it("saudação automática do WhatsApp Business (fromMe sem eco) é ignorada e não pausa a Isadora", async () => {
    const c = montar();
    const saudacao =
      "Bem-vindo a Kraamzorg Brasil. Programar o pós-parto é tão importante quanto programar o parto!\n" +
      "Responderemos assim que possível, enquanto isso te convidamos a explorar nosso site com informações completas.\n" +
      "kraamzorgbrasil.com.br";
    const r = await tratarMensagemUazapi(corpo({ fromMe: true, texto: saudacao }), c.webhook);
    expect(r.corpo).toMatchObject({ ignorado: "automatica_whatsapp" });
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "pausar")).toHaveLength(0);
    // Da família, o mesmo texto não é ignorado (o filtro só vale para mensagem nossa).
    const f = montar();
    expect((await tratarMensagemUazapi(corpo({ texto: saudacao }), f.webhook)).corpo).toMatchObject({ registrada: true });
  });

  it("abertura digitada pela equipe que CITA o slogan da saudação não é a saudação: registra e pausa", async () => {
    const c = montar();
    const abertura = "Oi, aqui é o Leo da Kraamzorg. Programar o pós-parto é tão importante quanto programar o parto, vamos conversar? Responderemos assim que possível sobre o seu plano.";
    const r = await tratarMensagemUazapi(corpo({ fromMe: true, texto: abertura }), c.webhook);
    expect(r.corpo).toEqual({ ok: true, humano: true });
    expect(chamadasDe(c.chamadas, "registrar_mensagem")[0]?.args.slice(1, 4)).toEqual(["saida", "humano", abertura]);
  });

  it("mensagem que a equipe digitou no celular: registra, pausa a Isadora e guarda na memória", async () => {
    const c = montar();
    const r = await tratarMensagemUazapi(corpo({ fromMe: true, texto: "Oi, aqui é a Edilaine" }), c.webhook);
    expect(r).toEqual({ status: 200, corpo: { ok: true, humano: true } });
    const registro = chamadasDe(c.chamadas, "registrar_mensagem")[0]!;
    expect(registro.args.slice(1, 4)).toEqual(["saida", "humano", "Oi, aqui é a Edilaine"]);
    expect(chamadasDe(c.chamadas, "pausar")[0]?.args).toEqual([CONVERSA, null, "humano_digitou"]);
    expect(chamadasDe(c.chamadas, "sincronizar_memoria")[0]?.args).toEqual([CONVERSA, "equipe", "Oi, aqui é a Edilaine"]);
    // [0099] Depois da resposta, só o registro da parada (aviso ao grupo); a Isadora não roda.
    expect(c.agendadas).toHaveLength(1);
    await c.agendadas[0]!();
    expect(chamadasDe(c.chamadas, "registrar_parada")[0]?.args).toEqual([CONVERSA, "humano_digitou", {}]);
    expect(c.eventos).not.toContain("ia:conversar");
  });

  it("grupo, outro evento e outra instância são ignorados", async () => {
    const grupo = montar();
    expect((await tratarMensagemUazapi(corpo({ isGroup: true, chatid: "120363000000000000@g.us" }), grupo.webhook)).corpo).toMatchObject({ ignorado: "grupo" });
    expect(chamadasDe(grupo.chamadas, "registrar_mensagem")).toHaveLength(0);

    const evento = montar();
    expect((await tratarMensagemUazapi(corpo({ eventType: "presence" }), evento.webhook)).corpo).toMatchObject({ ignorado: "evento" });

    const outra = montar();
    expect((await tratarMensagemUazapi(corpo({ instancia: "outra-instancia" }), outra.webhook)).corpo).toMatchObject({ ignorado: "instancia" });
    expect(chamadasDe(outra.chamadas, "registrar_mensagem")).toHaveLength(0);
  });

  it("com o motor n8n, a rota não registra nada (só um motor é dono do webhook)", async () => {
    const c = montar({}, { motor: "n8n" });
    const r = await tratarMensagemUazapi(corpo(), c.webhook);
    expect(r.corpo).toMatchObject({ ignorado: "motor_n8n" });
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
    expect(c.agendadas).toHaveLength(0);
  });

  it("sem banco ou sem instância configurados: 503 com o motivo, sem quebrar", async () => {
    const semBanco = montar({}, { semBanco: true });
    expect(await tratarMensagemUazapi(corpo(), semBanco.webhook)).toEqual({ status: 503, corpo: { ok: false, erro: "banco_nao_configurado" } });
    const semInstancia = montar({}, { instancia: null });
    expect(await tratarMensagemUazapi(corpo(), semInstancia.webhook)).toEqual({ status: 503, corpo: { ok: false, erro: "instancia_nao_configurada" } });
  });

  it("banco que não responde em config_motor: 503; que falha ao registrar: 500 (a UAZAPI pode reenviar)", async () => {
    const fora = montar({ banco: { falhas: ["config_motor"] } });
    expect((await tratarMensagemUazapi(corpo(), fora.webhook)).status).toBe(503);
    const registro = montar({ banco: { falhas: ["registrar_mensagem"] } });
    expect((await tratarMensagemUazapi(corpo(), registro.webhook)).status).toBe(500);
    expect(registro.agendadas).toHaveLength(0);
  });

  it("evento repetido pela UAZAPI (duplicada): responde 200 e não agenda nada", async () => {
    const c = montar({}, {});
    const duplicada = montar({ bancoFuncoes: { registrar_mensagem: () => ({ ok: true, conversa_id: CONVERSA, duplicada: true }) } });
    expect((await tratarMensagemUazapi(corpo(), duplicada.webhook)).corpo).toMatchObject({ ignorado: "duplicada" });
    expect(duplicada.agendadas).toHaveLength(0);
    expect(c.agendadas).toHaveLength(0);
  });

  it("reação dada pela equipe no celular não registra, não pausa e não avisa; figurinha da equipe ainda pausa", async () => {
    const reacao = montar();
    const r = await tratarMensagemUazapi(corpo({ fromMe: true, texto: "", tipo: "reactionMessage" }), reacao.webhook);
    expect(r.corpo).toMatchObject({ ignorado: "reacao_equipe" });
    expect(chamadasDe(reacao.chamadas, "registrar_mensagem")).toHaveLength(0);
    expect(chamadasDe(reacao.chamadas, "pausar")).toHaveLength(0);
    expect(reacao.agendadas).toHaveLength(0);

    const figurinha = montar();
    const f = await tratarMensagemUazapi(corpo({ fromMe: true, texto: "", tipo: "stickerMessage" }), figurinha.webhook);
    expect(f.corpo).toMatchObject({ ok: true, humano: true });
    expect(chamadasDe(figurinha.chamadas, "pausar")).toHaveLength(1);
  });

  it("eco que a UAZAPI reenvia (duplicada) pausa de novo, mas não repete a memória nem agenda o aviso", async () => {
    const c = montar({ bancoFuncoes: { registrar_mensagem: () => ({ ok: true, conversa_id: CONVERSA, mensagem_id: MENSAGEM, duplicada: true }) } });
    const r = await tratarMensagemUazapi(corpo({ fromMe: true, texto: "Oi, aqui é a Edilaine" }), c.webhook);
    expect(r.corpo).toMatchObject({ ignorado: "duplicada" });
    expect(chamadasDe(c.chamadas, "pausar")).toHaveLength(1);
    expect(chamadasDe(c.chamadas, "sincronizar_memoria")).toHaveLength(0);
    expect(c.agendadas).toHaveLength(0);
  });

  it("primeira entrega sem pausa confirmada e reentrega duplicada: a reentrega pausa de novo", async () => {
    let pausas = 0;
    const c = montar({
      bancoFuncoes: {
        registrar_mensagem: () => ({ ok: true, conversa_id: CONVERSA, mensagem_id: MENSAGEM, duplicada: true }),
        pausar: () => {
          pausas += 1;
          return pausas <= 2 ? { ok: false, erro: "agente_erro" } : { ok: true, horas: 12, pausado_ate: "x" };
        },
      },
    });
    const texto = "Oi, aqui é a Edilaine";
    // primeira entrega: as duas tentativas de pausa falham
    await tratarMensagemUazapi(corpo({ fromMe: true, texto }), c.webhook);
    expect(chamadasDe(c.chamadas, "pausar")).toHaveLength(2);
    // reentrega da UAZAPI: a pausa é aplicada agora
    const reentrega = await tratarMensagemUazapi(corpo({ fromMe: true, texto }), c.webhook);
    expect(reentrega.corpo).toMatchObject({ ignorado: "duplicada" });
    expect(chamadasDe(c.chamadas, "pausar")).toHaveLength(3);
    expect(c.agendadas).toHaveLength(0);
  });

  it("pausa que o banco não confirma: tenta de novo, loga com nível erro, responde 200 e marca a pausa como não aplicada no aviso", async () => {
    const c = montar({ bancoFuncoes: { pausar: () => ({ ok: false, erro: "agente_erro" }) } });
    const r = await tratarMensagemUazapi(corpo({ fromMe: true, texto: "Oi, aqui é a Edilaine" }), c.webhook);
    expect(r).toEqual({ status: 200, corpo: { ok: true, humano: true } });
    expect(chamadasDe(c.chamadas, "pausar")).toHaveLength(2);
    expect(c.logs).toContainEqual({ evento: "pausa_humano_falhou", dados: { nivel: "erro", conversa_id: CONVERSA } });
    await c.agendadas[0]!();
    expect(chamadasDe(c.chamadas, "registrar_parada")[0]?.args).toEqual([CONVERSA, "humano_digitou", { pausa_aplicada: false }]);
  });

  it("pausa que falha uma vez e confirma na segunda: sem log de falha e com o aviso normal", async () => {
    let tentativas = 0;
    const c = montar({
      bancoFuncoes: {
        pausar: () => {
          tentativas += 1;
          return tentativas === 1 ? { ok: false, erro: "timeout" } : { ok: true };
        },
      },
    });
    await tratarMensagemUazapi(corpo({ fromMe: true, texto: "Oi" }), c.webhook);
    expect(chamadasDe(c.chamadas, "pausar")).toHaveLength(2);
    expect(c.logs.some((l) => l.evento === "pausa_humano_falhou")).toBe(false);
    await c.agendadas[0]!();
    expect(chamadasDe(c.chamadas, "registrar_parada")[0]?.args).toEqual([CONVERSA, "humano_digitou", {}]);
  });

  it("mensagem da família só com LID (sem telefone): grava e deixa rastro no log, sem o número", async () => {
    const c = montar();
    const sem = corpo({ chatid: "123456789012345@lid" });
    sem.chat = { wa_contactName: "Ana" } as any;
    sem.message.sender_pn = undefined as any;
    (sem.message as any).chatlid = "123456789012345@lid";
    const r = await tratarMensagemUazapi(sem, c.webhook);
    expect(r.corpo).toMatchObject({ ok: true, registrada: true });
    expect(c.logs).toContainEqual({ evento: "webhook_sem_telefone", dados: { conversa_id: CONVERSA, lid_presente: true } });
  });

  it("figurinha e reação ficam registradas, sem resposta", async () => {
    const c = montar();
    const r = await tratarMensagemUazapi(corpo({ texto: "", tipo: "stickerMessage" }), c.webhook);
    expect(r.status).toBe(200);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(1);
    expect(c.agendadas).toHaveLength(0);
  });

  it("áudio: transcreve, grava a transcrição mascarada e só então reivindica", async () => {
    const c = montar({ whatsapp: { transcricao: "Meu CPF é 123.456.789-09, posso falar com a Edilaine?" } });
    await tratarMensagemUazapi(corpo({ texto: "", tipo: "audioMessage", id: "AUD-1" }), c.webhook);
    await c.agendadas[0]!();
    const gravada = chamadasDe(c.chamadas, "registrar_transcricao")[0]!;
    expect(gravada.args[0]).toBe("AUD-1");
    expect(gravada.args[1]).not.toContain("123.456.789-09");
    expect(indice(c.eventos, "banco:registrar_transcricao")).toBeLessThan(indice(c.eventos, "banco:reivindicar_execucao"));
    expect(chamadasDe(c.chamadas, "reivindicar_execucao")[0]?.args[2]).toBe(false);
  });

  it("áudio que não transcreveu: a falha vai ao banco na reivindicação", async () => {
    const c = montar({ whatsapp: { transcricao: null } });
    await tratarMensagemUazapi(corpo({ texto: "", tipo: "audioMessage", id: "AUD-2" }), c.webhook);
    await c.agendadas[0]!();
    expect(chamadasDe(c.chamadas, "registrar_transcricao")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "reivindicar_execucao")[0]?.args[2]).toBe(true);
  });

  it("config do motor indisponível depois da resposta: a mensagem já está gravada e nada quebra", async () => {
    const c = montar();
    c.webhook.montarDep = async () => {
      throw new Error("config inválida");
    };
    await tratarMensagemUazapi(corpo(), c.webhook);
    await expect(c.agendadas[0]!()).resolves.toBeUndefined();
    expect(c.eventos).not.toContain("banco:reivindicar_execucao");
  });
});

describe("segredo do webhook", () => {
  it("compara em tempo constante, e segredo vazio nunca confere", () => {
    expect(segredoConfere("abc", "abc")).toBe(true);
    expect(segredoConfere("abc", "abd")).toBe(false);
    expect(segredoConfere("abc", "abcd")).toBe(false);
    expect(segredoConfere("", "")).toBe(false);
    expect(segredoConfere(null, "abc")).toBe(false);
    expect(segredoConfere("abc", undefined)).toBe(false);
  });

  it("sem segredo configurado: 503; segredo errado: 401; certo no cabeçalho: processa; caminho com segredo próprio", async () => {
    const c = montar();
    const chamar = (cabecalho: string | null, caminho: string | null) =>
      receberWebhookUazapi(
        new Request("https://app.exemplo.invalid/api/webhooks/uazapi", {
          method: "POST",
          headers: cabecalho ? { "x-kz-uazapi-segredo": cabecalho } : {},
          body: JSON.stringify(corpo()),
        }),
        caminho,
        c.webhook,
      );

    expect((await chamar("segredo-de-teste", null)).status).toBe(503);
    vi.stubEnv("UAZAPI_WEBHOOK_SEGREDO", "segredo-de-teste");
    expect((await chamar(null, null)).status).toBe(401);
    expect((await chamar("outro", null)).status).toBe(401);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
    expect((await chamar("segredo-de-teste", null)).status).toBe(200);

    // Rota de caminho: desligada (404) sem UAZAPI_WEBHOOK_SEGREDO_CAMINHO, mesmo com o segredo do cabeçalho certo.
    const antes = chamadasDe(c.chamadas, "registrar_mensagem").length;
    expect((await chamar(null, "segredo-de-teste")).status).toBe(404);
    expect((await chamar("segredo-de-teste", "segredo-de-teste")).status).toBe(404);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(antes);

    // Ligada: só o segredo do caminho vale nela, e ele não vale no cabeçalho.
    vi.stubEnv("UAZAPI_WEBHOOK_SEGREDO_CAMINHO", "segredo-do-caminho");
    expect((await chamar(null, "segredo-do-caminho")).status).toBe(200);
    expect((await chamar(null, "segredo-de-teste")).status).toBe(401);
    expect((await chamar("segredo-de-teste", "errado")).status).toBe(401);
    expect((await chamar("segredo-do-caminho", null)).status).toBe(401);
  });

  it("corpo acima de 1 MB: 413 antes de ler e de autenticar", async () => {
    const c = montar();
    vi.stubEnv("UAZAPI_WEBHOOK_SEGREDO", "segredo-de-teste");
    const r = await receberWebhookUazapi(
      new Request("https://app.exemplo.invalid/api/webhooks/uazapi", {
        method: "POST",
        headers: { "x-kz-uazapi-segredo": "segredo-de-teste", "content-length": "1000001" },
        body: JSON.stringify(corpo()),
      }),
      null,
      c.webhook,
    );
    expect(r.status).toBe(413);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
  });

  it("token da instância no corpo (a UAZAPI não manda cabeçalho): confere com UAZAPI_TOKEN", async () => {
    const c = montar();
    const chamar = (token: unknown, caminho: string | null = null) =>
      receberWebhookUazapi(
        new Request("https://app.exemplo.invalid/api/webhooks/uazapi", {
          method: "POST",
          body: JSON.stringify({ ...corpo(), token }),
        }),
        caminho,
        c.webhook,
      );
    vi.stubEnv("UAZAPI_WEBHOOK_SEGREDO", "");
    vi.stubEnv("UAZAPI_TOKEN", "");
    expect((await chamar("qualquer")).status).toBe(503);
    vi.stubEnv("UAZAPI_TOKEN", "token-da-instancia");
    expect((await chamar("outro")).status).toBe(401);
    expect((await chamar(undefined)).status).toBe(401);
    expect((await chamar(123)).status).toBe(401);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
    expect((await chamar("token-da-instancia")).status).toBe(200);
    // O token da instância não abre a rota de caminho.
    expect((await chamar("token-da-instancia", "token-da-instancia")).status).toBe(404);
  });

  it("as rotas do Next exportam maxDuration e respondem 503/404/401 sem segredo", async () => {
    const modulo = await import("@/app/api/webhooks/uazapi/route");
    expect(modulo.maxDuration).toBeGreaterThanOrEqual(60);
    const semSegredo = await postDoCabecalho(new Request("https://app.exemplo.invalid/api/webhooks/uazapi", { method: "POST", body: "{}" }));
    expect(semSegredo.status).toBe(503);
    vi.stubEnv("UAZAPI_WEBHOOK_SEGREDO", "segredo-de-teste");
    const noCaminho = () =>
      postDoCaminho(new Request("https://app.exemplo.invalid/api/webhooks/uazapi/x", { method: "POST", body: "{}" }), {
        params: Promise.resolve({ segredo: "x" }),
      });
    expect((await noCaminho()).status).toBe(404);
    vi.stubEnv("UAZAPI_WEBHOOK_SEGREDO_CAMINHO", "segredo-do-caminho");
    expect((await noCaminho()).status).toBe(401);
  });
});
