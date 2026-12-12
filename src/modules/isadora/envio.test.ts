// @vitest-environment node
import { describe, expect, it } from "vitest";
import { enviarComoIsadora, executarPlano, planejarEnvio } from "./envio";
import { CONFIG, CONVERSA, JID, chamadasDe, criarCenario } from "./testes/duble";

const PDF = { url: "https://exemplo-nao-real.kraamzorg.invalid/apresentacao.pdf", nome_arquivo: "Kraamzorg.pdf" };

describe("planejarEnvio", () => {
  const AGORA = new Date("2026-09-24T22:40:00Z");

  it("usa o máximo de mensagens e o tamanho de parametro.agente_envio, sem estourar", () => {
    const texto = Array.from({ length: 8 }, (_, i) => `Esta é a frase número ${i + 1} da conversa com a família.`).join(" ");
    const quatro = planejarEnvio(texto, PDF, CONFIG, AGORA);
    expect(quatro.blocos.length).toBeLessThanOrEqual(4);
    expect(quatro.blocos.length).toBeGreaterThan(1);
    const dois = planejarEnvio(texto, PDF, { ...CONFIG, envio: { ...CONFIG.envio, maxBlocos: 2 } }, AGORA);
    expect(dois.blocos.length).toBeLessThanOrEqual(2);
    // nenhum texto se perde na junção do excedente
    expect(dois.blocos.join(" ").replace(/\s+/g, " ")).toBe(texto);
  });

  it("a apresentação entra antes da primeira mensagem com R$", () => {
    const plano = planejarEnvio("Oi, Ana!\n\nO Essencial é R$ 4.200.\n\nQual a cidade?", PDF, CONFIG, AGORA);
    expect(plano.envios.map((e) => e.tipo)).toEqual(["texto", "documento", "texto", "texto"]);
    expect(plano.envios[2]?.texto).toContain("R$ 4.200");
  });

  it("[SILENCIO] não envia nada; valor sem arquivo da apresentação não sai", () => {
    expect(planejarEnvio("[SILENCIO]", PDF, CONFIG, AGORA)).toMatchObject({ silencio: true, temEnvio: false });
    expect(planejarEnvio("O Essencial é R$ 4.200.", {}, CONFIG, AGORA)).toMatchObject({ faltouApresentacao: true, temEnvio: false });
  });

  it("o tempo de digitação cresce com o tamanho do bloco, dentro dos limites do parâmetro", () => {
    const plano = planejarEnvio("Oi!\n\nEsta mensagem é bem mais comprida do que a primeira e por isso a Isadora demora mais para digitar.", PDF, CONFIG, AGORA);
    const [curto, longo] = plano.envios.map((e) => e.delay_ms ?? 0);
    expect(curto).toBeGreaterThanOrEqual(CONFIG.envio.digitacaoMinMs);
    expect(longo).toBeGreaterThan(curto!);
    expect(longo).toBeLessThanOrEqual(CONFIG.envio.digitacaoMaxMs);
  });
});

describe("enviarComoIsadora (usado pelos proativos)", () => {
  it("envia, registra o que saiu e guarda na memória como follow-up", async () => {
    const c = criarCenario();
    const r = await enviarComoIsadora(
      { conversaId: CONVERSA, jid: JID, numero: JID, texto: "Oi, Ana! Passando para saber como você está.", tipo: "conteudo" },
      c.dep,
    );
    expect(r).toEqual([{ ok: true, messageId: "wa-1" }]);
    expect(chamadasDe(c.chamadas, "pode_enviar")[0]?.args).toEqual([CONVERSA, "conteudo", null]);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(1);
    expect(chamadasDe(c.chamadas, "sincronizar_memoria")[0]?.args[1]).toBe("followup");
  });

  it("quem fecha o envio por outra função do banco pede para não gravar a mensagem de novo", async () => {
    const c = criarCenario();
    await enviarComoIsadora(
      { conversaId: CONVERSA, jid: JID, numero: JID, texto: "Oi, Ana!", tipo: "operacional", registrarMensagem: false },
      c.dep,
    );
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
  });

  it("pode_enviar negado: nada sai e o motivo volta no resultado", async () => {
    const c = criarCenario({ banco: { podeEnviar: () => ({ pode: false, motivo: "pausa" }) } });
    const r = await enviarComoIsadora({ conversaId: CONVERSA, jid: JID, numero: JID, texto: "Oi, Ana!", tipo: "resposta" }, c.dep);
    expect(r).toEqual([{ ok: false, erro: "pode_enviar: pausa" }]);
    expect(c.enviados).toHaveLength(0);
  });

  it("uma falha da UAZAPI no meio para o resto, para a ordem da conversa não se perder", async () => {
    const c = criarCenario({ whatsapp: { falhar: true } });
    const r = await enviarComoIsadora(
      { conversaId: CONVERSA, jid: JID, numero: JID, texto: "Oi, Ana!\n\nComo vai?\n\nMe conta.", tipo: "resposta" },
      c.dep,
    );
    expect(r).toHaveLength(1);
    expect(r[0]?.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(0);
  });

  it("sem a config do motor no banco: devolve erro, não lança", async () => {
    const c = criarCenario({ banco: { falhas: ["config_motor"] } });
    const r = await enviarComoIsadora(
      { conversaId: CONVERSA, jid: JID, numero: JID, texto: "Oi", tipo: "resposta" },
      { banco: c.dep.banco, whatsapp: c.dep.whatsapp },
    );
    expect(r).toEqual([{ ok: false, erro: "config_motor_indisponivel" }]);
  });
});

describe("revisão 2: prazo e falha técnica no envio", () => {
  const PLANO = planejarEnvio("Oi, Ana! Como posso ajudar?", {}, CONFIG, new Date("2026-09-24T22:40:00Z"));

  it("[36] prazo que já passou: nenhuma mensagem sai e o envio termina como falhou", async () => {
    const c = criarCenario();
    const resumo = await executarPlano(
      { banco: c.dep.banco, whatsapp: c.dep.whatsapp, config: CONFIG, esperar: async () => undefined, agora: () => new Date("2026-09-24T22:40:00Z"), log: () => undefined },
      PLANO,
      { conversaId: CONVERSA, jid: JID, numero: JID, telefone: "", tipo: "resposta", prazoMs: Date.parse("2026-09-24T22:39:00Z") },
    );
    expect(c.enviados).toHaveLength(0);
    expect(resumo).toMatchObject({ motivo: "falhou", interrompido: true, textosEnviados: [] });
  });

  it("[47] registro que não confirma: a mensagem já saiu, o registro é repetido e o log fica", async () => {
    const c = criarCenario({ bancoFuncoes: { registrar_mensagem: () => ({ ok: false }) } });
    const resumo = await executarPlano(
      { banco: c.dep.banco, whatsapp: c.dep.whatsapp, config: CONFIG, esperar: async () => undefined, agora: () => new Date("2026-09-24T22:40:00Z"), log: (e, d) => c.logs.push({ evento: e, dados: d }) },
      PLANO,
      { conversaId: CONVERSA, jid: JID, numero: JID, telefone: "", tipo: "resposta" },
    );
    expect(resumo.textosEnviados).toHaveLength(1);
    expect(chamadasDe(c.chamadas, "registrar_mensagem")).toHaveLength(2);
    expect(c.logs).toContainEqual({ evento: "registro_sem_confirmacao", dados: { nivel: "erro", funcao: "registrar_mensagem" } });
  });

  it("exceção no meio do envio: a instância volta a offline mesmo assim (revisão de 12/12)", async () => {
    const c = criarCenario();
    const agora = () => new Date("2026-09-24T22:40:00Z");
    const plano = planejarEnvio("Oi, Ana!\n\nComo vai?", {}, CONFIG, agora());
    const esperar = async () => {
      throw new Error("relógio");
    };
    await expect(
      executarPlano(
        { banco: c.dep.banco, whatsapp: c.dep.whatsapp, config: CONFIG, esperar, agora, log: () => undefined },
        plano,
        { conversaId: CONVERSA, jid: JID, numero: JID, telefone: "", tipo: "resposta" },
      ),
    ).rejects.toThrow("relógio");
    expect(c.offline).toEqual([1]);
  });
});
