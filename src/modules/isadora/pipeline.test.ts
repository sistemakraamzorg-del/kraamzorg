/* eslint-disable @typescript-eslint/no-explicit-any --
   Os dublês de teste falam em objetos de forma livre. */
import { describe, expect, it } from "vitest";
import { criarModeloIA } from "./modelo";
import { processarConversa } from "./pipeline";
import {
  CLASSIFICACAO_NENHUM,
  CONFIG,
  CONVERSA,
  FICHA,
  GRUPO,
  JID,
  MENSAGEM,
  PLANTAO,
  chamadasDe,
  chamarFerramenta,
  criarCenario,
  indice,
  mensagem,
} from "./testes/duble";

/**
 * O que o fluxo 3 do n8n garante pela forma do JSON (`n8n/fluxo-3.test.mjs`, "ordem
 * de segurança") o motor nativo garante pela ordem das chamadas: o filtro de saúde
 * (termos, depois o classificador) roda antes de qualquer decisão de modo, de
 * mídia ou de agenda; um alerta encerra a execução; nada responde por cima de um
 * alerta. Aqui cada dependência é um dublê e a lista `eventos` guarda a ordem real.
 */

const ENTRADA = { conversaId: CONVERSA, mensagemId: MENSAGEM, esperarAgrupamento: false } as const;

function menor(eventos: string[], a: string, b: string) {
  const ia = indice(eventos, a);
  const ib = indice(eventos, b);
  expect(ia, `${a} aconteceu`).toBeGreaterThanOrEqual(0);
  expect(ib, `${b} aconteceu`).toBeGreaterThanOrEqual(0);
  expect(ia, `${a} antes de ${b}`).toBeLessThan(ib);
}

const paraFamilia = <T extends { numero: string }>(enviados: T[]) => enviados.filter((e) => e.numero === JID);

describe("ordem de segurança do pipeline (a do fluxo 3)", () => {
  it("o filtro de saúde roda antes do modo, da mídia, da ficha e do modelo", async () => {
    const c = criarCenario();
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    const e = c.eventos;
    menor(e, "banco:reivindicar_execucao", "banco:pode_responder");
    menor(e, "banco:pode_responder", "banco:checar_termos_alerta");
    menor(e, "banco:checar_termos_alerta", "ia:classificar_mensagem");
    menor(e, "ia:classificar_mensagem", "banco:ficha_para_agente");
    menor(e, "banco:ficha_para_agente", "banco:base_conhecimento_completa");
    menor(e, "banco:base_conhecimento_completa", "ia:conversar");
    menor(e, "ia:conversar", "banco:pode_enviar");
    menor(e, "banco:pode_enviar", "whatsapp:texto");
    menor(e, "whatsapp:texto", "banco:liberar_execucao");
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, true]);
  });

  it("alerta por termo encerra: texto de saúde, grupo e plantão, e nada do modelo", async () => {
    const c = criarCenario({
      banco: { termos: [["sangramento", "handoff_saude", null]], lote: [mensagem("Estou com sangramento")] },
    });
    await processarConversa(c.dep, ENTRADA);
    const e = c.eventos;
    menor(e, "ia:classificar_mensagem", "banco:mensagem_alerta");
    menor(e, "banco:mensagem_alerta", "banco:registrar_handoff");
    expect(e).not.toContain("banco:ficha_para_agente");
    expect(e).not.toContain("ia:conversar");
    expect(e).not.toContain("banco:pode_enviar"); // o texto de alerta nunca passa por pausa ou janela
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude]"]);
    expect(c.enviados.map((x) => x.numero)).toEqual(expect.arrayContaining([JID, GRUPO, PLANTAO]));
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    expect(chamadasDe(c.chamadas, "registrar_notificacao_handoff")[0]?.args[1]).toBe(true);
  });

  it.each([
    ["vendas", true],
    ["humano_comercial", true],
    ["humano_nominal", false],
  ])("o alerta vem antes do modo %s (texto à família: %s)", async (modo, textoSai) => {
    const c = criarCenario({
      banco: {
        podeResponder: { ok: true, modo, agente_modo: "producao", na_whitelist: false },
        termos: [["sangramento", "handoff_saude", null]],
        lote: [mensagem("Estou com sangramento")],
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.eventos).not.toContain("ia:conversar");
    expect(c.eventos).not.toContain("banco:ficha_para_agente");
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(1);
    expect(paraFamilia(c.enviados).length > 0).toBe(textoSai);
    expect(c.enviados.some((x) => x.numero === GRUPO)).toBe(true);
  });

  it("alerta pelo classificador, sem nenhum termo, também encerra antes da mídia e do modelo", async () => {
    const c = criarCenario({
      banco: { lote: [mensagem("", { tipo: "imagem" })] },
      ia: { mensagem: { ...CLASSIFICACAO_NENHUM, saude: "relato_sintoma", porque: "sintoma" } },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    expect(c.eventos).not.toContain("ia:conversar");
    // a mídia (motivo midia_recebida) não chegou a abrir transferência própria
    expect(chamadasDe(c.chamadas, "mensagem_sistema")).toHaveLength(0);
  });

  it("perda sobe como perda, com o texto de perda", async () => {
    const c = criarCenario({
      banco: { termos: [["perdi o bebê", "bloqueio_total", "perda"]], lote: [mensagem("Perdi o bebê ontem")] },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("perda");
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[alerta perda]"]);
  });

  it("só desligado e número da equipe param antes do filtro", async () => {
    const desligado = criarCenario({ banco: { podeResponder: { ok: true, modo: "desligado", agente_modo: "desligado" } } });
    await processarConversa(desligado.dep, ENTRADA);
    expect(desligado.eventos).not.toContain("banco:checar_termos_alerta");
    expect(desligado.eventos).toContain("banco:liberar_execucao");

    const equipe = criarCenario({ banco: { equipe: true } });
    await processarConversa(equipe.dep, ENTRADA);
    expect(equipe.eventos).not.toContain("banco:checar_termos_alerta");

    // pausado passa pelo filtro (e depois não responde)
    const pausado = criarCenario({ banco: { podeResponder: { ok: true, modo: "pausado", agente_modo: "producao" } } });
    await processarConversa(pausado.dep, ENTRADA);
    expect(pausado.eventos).toContain("ia:classificar_mensagem");
    expect(pausado.eventos).not.toContain("ia:conversar");
  });

  it("[D-40] contato da equipe ou parceiro (nao_lead): o filtro de saúde roda, depois ela para sem responder nem abrir ficha", async () => {
    const c = criarCenario({
      banco: { podeResponder: { ok: true, modo: "nao_lead", motivo: "enfermeira", agente_modo: "producao" } },
    });
    await processarConversa(c.dep, ENTRADA);
    menor(c.eventos, "banco:pode_responder", "banco:checar_termos_alerta");
    menor(c.eventos, "banco:checar_termos_alerta", "ia:classificar_mensagem");
    expect(c.eventos).not.toContain("ia:conversar");
    expect(c.eventos).not.toContain("banco:ficha_para_agente");
    expect(chamadasDe(c.chamadas, "marcar_nao_lead")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "atualizar_lead")).toHaveLength(0);
    expect(paraFamilia(c.enviados)).toHaveLength(0);

    // e o alerta de saúde continua valendo para esse contato
    const alerta = criarCenario({
      banco: {
        podeResponder: { ok: true, modo: "nao_lead", motivo: "fornecedor", agente_modo: "producao" },
        termos: [["sangramento", "handoff_saude", null]],
        lote: [mensagem("Estou com sangramento")],
      },
    });
    await processarConversa(alerta.dep, ENTRADA);
    expect(chamadasDe(alerta.chamadas, "registrar_handoff")).toHaveLength(1);
    expect(alerta.enviados.some((x) => x.numero === GRUPO)).toBe(true);
    expect(alerta.eventos).not.toContain("ia:conversar");
  });

  it("[D-39] alertas 7.4 e 7.5 ligados: sofrimento emocional pede alerta_emocional; alerta em estado sensível manda alerta_saude_sensivel à família", async () => {
    const ligados = { alerta_internacao_ativo: false, alerta_emocional_ativo: true, alerta_saude_sensivel_ativo: true };
    const emocional = criarCenario({
      banco: { podeResponder: { ok: true, modo: "vendas", agente_modo: "producao", ...ligados }, lote: [mensagem("Não paro de chorar, não estou dando conta")] },
      ia: { mensagem: { ...CLASSIFICACAO_NENHUM, saude: "relato_sintoma", saude_mental: true, porque: "sofrimento agora" } },
    });
    await processarConversa(emocional.dep, ENTRADA);
    expect(chamadasDe(emocional.chamadas, "mensagem_alerta")[0]?.args[2]).toBe("alerta_emocional");
    expect(paraFamilia(emocional.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_emocional]"]);

    const sensivel = criarCenario({
      banco: {
        podeResponder: { ok: true, modo: "humano_nominal", agente_modo: "producao", ...ligados },
        termos: [["sangramento", "handoff_saude", null]],
        lote: [mensagem("Estou com sangramento")],
      },
    });
    await processarConversa(sensivel.dep, ENTRADA);
    expect(paraFamilia(sensivel.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude_sensivel]"]);
  });

  it("estado sensível (humano_nominal) abre transferência e não responde", async () => {
    const c = criarCenario({ banco: { podeResponder: { ok: true, modo: "humano_nominal", agente_modo: "producao" } } });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("estado_sensivel_escreveu");
    expect(c.eventos).not.toContain("ia:conversar");
    expect(paraFamilia(c.enviados)).toHaveLength(0);
  });
});

describe("mídia", () => {
  it("fotos desligadas (imagens_max 0), sem legenda: avisa a equipe, manda o texto do sistema e não chama o modelo", async () => {
    const c = criarCenario({ banco: { lote: [mensagem("", { tipo: "imagem" })] } });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("midia_recebida");
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[texto midia_recebida]"]);
    expect(c.eventos).not.toContain("ia:conversar");
    menor(c.eventos, "ia:classificar_mensagem", "banco:registrar_handoff");
  });

  it("texto do sistema que a UAZAPI não entregou: a execução falha para a varredura tentar de novo", async () => {
    const c = criarCenario({ banco: { lote: [mensagem("", { tipo: "imagem" })] }, whatsapp: { falhar: true } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, false]);
    expect(chamadasDe(c.chamadas, "registrar_mensagem").filter((x) => x.args[1] === "saida")).toHaveLength(0);
  });

  it("fotos desligadas, com legenda: avisa a equipe e segue ao modelo, com a linha da mídia", async () => {
    const c = criarCenario({ banco: { lote: [mensagem("Segue o exame", { tipo: "imagem" })] } });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("midia_recebida");
    expect(c.conversas).toHaveLength(1);
    expect(c.conversas[0]?.entrada).toContain("uma foto");
    expect(c.conversas[0]?.entrada).toContain("Segue o exame");
  });

  it("[D-39] foto com legenda, baixada: vai ao modelo como contexto, sem midia_recebida; acima do limite, caminho de antes", async () => {
    const modelo = { ...CONFIG.modelo, imagensMax: 2, imagemMaxBytes: 1000 };
    const c = criarCenario({
      banco: { lote: [mensagem("É esse plano?", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "/9j/AA", mimetype: "image/jpeg" } },
      config: { modelo },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.conversas[0]?.imagens).toEqual([{ base64: "/9j/AA", mimetype: "image/jpeg" }]);
    expect(c.conversas[0]?.entrada).toContain("É esse plano?");
    expect(c.conversas[0]?.entrada).toContain("só como contexto");
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);

    const grande = criarCenario({
      banco: { lote: [mensagem("É esse plano?", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "A".repeat(4000), mimetype: "image/jpeg" } },
      config: { modelo },
    });
    await processarConversa(grande.dep, ENTRADA);
    expect(grande.conversas[0]?.imagens).toEqual([]);
    expect(chamadasDe(grande.chamadas, "registrar_handoff")[0]?.args[1]).toBe("midia_recebida");
    expect(grande.conversas[0]?.entrada).toContain("a equipe já foi avisada");
  });

  it("[D-39] foto sem legenda, baixada: vai ao modelo como contexto, sem texto do sistema e sem transferência", async () => {
    const c = criarCenario({
      banco: { lote: [mensagem("", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "/9j/AA", mimetype: "image/jpeg" } },
      config: { modelo: { ...CONFIG.modelo, imagensMax: 2, imagemMaxBytes: 1000 } },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.conversas).toHaveLength(1);
    expect(c.conversas[0]?.imagens).toEqual([{ base64: "/9j/AA", mimetype: "image/jpeg" }]);
    expect(c.conversas[0]?.entrada).toBe("[a família enviou uma foto, sem legenda. A imagem segue junto, só como contexto]");
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "mensagem_sistema")).toHaveLength(0);
    // o filtro de saúde rodou antes do download
    menor(c.eventos, "ia:classificar_mensagem", "whatsapp:baixar");
  });

  it("[D-39] foto sem legenda clínica: a ferramenta de saúde e a transferência levam a linha da foto como fala da família", async () => {
    const fotos = { modelo: { ...CONFIG.modelo, imagensMax: 2, imagemMaxBytes: 1000 } };
    const linha = "[a família enviou uma foto, sem legenda. A imagem segue junto, só como contexto]";
    const saude = criarCenario({
      banco: { lote: [mensagem("", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "/9j/AA", mimetype: "image/jpeg" } },
      config: fotos,
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "acionar_equipe_saude", { tipo: "saude", resumo: "mandou foto de um sintoma" });
          return { falhou: false, motivo: null, texto: "[SILENCIO]" };
        },
      },
    });
    await processarConversa(saude.dep, ENTRADA);
    const handoffSaude = chamadasDe(saude.chamadas, "registrar_handoff");
    expect(handoffSaude).toHaveLength(1);
    expect(handoffSaude[0]?.args[1]).toBe("saude");
    expect(handoffSaude[0]?.args[6]).toBe(linha);
    expect(paraFamilia(saude.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude]"]);
    expect(saude.enviados.some((x) => x.numero === GRUPO)).toBe(true);

    const exame = criarCenario({
      banco: { lote: [mensagem("", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "/9j/AA", mimetype: "image/jpeg" } },
      config: fotos,
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "transferir_para_equipe", {
            motivo: "midia_recebida",
            resumo: "mandou um exame por foto",
            solicitacao: "a família mandou um exame por foto",
            dados: {},
          });
          return { falhou: false, motivo: null, texto: "Obrigada por mandar. Quem avalia exame é o médico ou a enfermeira, e a equipe já vai olhar." };
        },
      },
    });
    await processarConversa(exame.dep, ENTRADA);
    const handoffExame = chamadasDe(exame.chamadas, "registrar_handoff");
    expect(handoffExame).toHaveLength(1);
    expect(handoffExame[0]?.args[1]).toBe("midia_recebida");
    expect(handoffExame[0]?.args[6]).toBe(linha);
    // midia_recebida não passa pelo classificador de pedido (não vira sem_aviso)
    expect(exame.eventos).not.toContain("ia:classificar_pedido");
  });

  it("[D-39] foto sem legenda grande demais: volta ao texto do sistema, com a equipe avisada", async () => {
    const c = criarCenario({
      banco: { lote: [mensagem("", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "A".repeat(4000), mimetype: "image/jpeg" } },
      config: { modelo: { ...CONFIG.modelo, imagensMax: 2, imagemMaxBytes: 1000 } },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("midia_recebida");
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[texto midia_recebida]"]);
    expect(c.eventos).not.toContain("ia:conversar");
  });

  it("[D-39] vídeo ou documento (PDF incluído) sem legenda: caminho de antes, mesmo com as fotos ligadas", async () => {
    for (const tipo of ["video", "documento"]) {
      const c = criarCenario({
        banco: { lote: [mensagem("", { tipo })] },
        whatsapp: { midia: { base64: "JVBERi0", mimetype: "application/pdf" } },
        config: { modelo: { ...CONFIG.modelo, imagensMax: 2, imagemMaxBytes: 1000 } },
      });
      await processarConversa(c.dep, ENTRADA);
      expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("midia_recebida");
      expect(c.eventos).not.toContain("ia:conversar");
    }
  });

  it("[D-39] linha da foto ausente no banco: caminho de antes", async () => {
    const c = criarCenario({
      banco: { lote: [mensagem("", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "/9j/AA", mimetype: "image/jpeg" } },
      config: {
        modelo: { ...CONFIG.modelo, imagensMax: 2, imagemMaxBytes: 1000 },
        textos: { ...CONFIG.textos, linhaFotoSemLegenda: undefined },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("midia_recebida");
    expect(c.eventos).not.toContain("ia:conversar");
  });

  it("[D-39] alerta com foto: a foto nem é baixada", async () => {
    const c = criarCenario({
      banco: { lote: [mensagem("", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "/9j/AA", mimetype: "image/jpeg" } },
      config: { modelo: { ...CONFIG.modelo, imagensMax: 2, imagemMaxBytes: 1000 } },
      ia: { mensagem: { ...CLASSIFICACAO_NENHUM, saude: "relato_sintoma", porque: "sintoma" } },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    expect(c.eventos).not.toContain("whatsapp:baixar");
  });

  it("[R9] sem o parâmetro, nenhuma foto é baixada", async () => {
    const c = criarCenario({
      banco: { lote: [mensagem("É esse plano?", { tipo: "imagem" })] },
      whatsapp: { midia: { base64: "/9j/AA", mimetype: "image/jpeg" } },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.eventos).not.toContain("whatsapp:baixar");
  });
});

describe("agrupamento e trava de execução", () => {
  it("só a última entrada segue: a que perde a vez termina sem fazer nada", async () => {
    const c = criarCenario({ banco: { reivindicacao: { ok: true, reivindicada: false, motivo: "nao_ultima" } } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r).toMatchObject({ reivindicada: false, motivo: "nao_ultima", ok: true });
    expect(c.eventos).toEqual(["banco:reivindicar_execucao"]);
  });

  it("outra execução viva na conversa: espera, sem tocar na trava dela", async () => {
    const c = criarCenario({ banco: { reivindicacao: { ok: true, reivindicada: false, motivo: "em_execucao" } } });
    await processarConversa(c.dep, ENTRADA);
    expect(c.eventos).toEqual(["banco:reivindicar_execucao"]);
  });

  it("espera o agrupamento antes de reivindicar e junta as mensagens do lote", async () => {
    const c = criarCenario({
      banco: {
        lote: [
          mensagem("Oi", { id: "a", carimbo: 1 }),
          mensagem("Queria saber dos planos", { id: MENSAGEM, carimbo: 2 }),
        ],
      },
    });
    await processarConversa(c.dep, { ...ENTRADA, esperarAgrupamento: true });
    expect(c.esperas[0]).toBe(20_000);
    expect(c.conversas[0]?.entrada).toBe("Oi Queria saber dos planos");
  });

  it("entrada que chegou durante a execução volta como pendente e roda de novo, depois do agrupamento", async () => {
    let liberacoes = 0;
    const c = criarCenario({
      bancoFuncoes: {
        liberar_execucao: () => {
          liberacoes += 1;
          return liberacoes === 1
            ? { ok: true, liberada: true, pendente: true, mensagem_id: "66666666-6666-4666-8666-666666666666" }
            : { ok: true, liberada: true, pendente: false, mensagem_id: null };
        },
      },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.rodadas).toBe(2);
    // a sonda de mensagem nova (antes de cada bolha) repete a chamada com a mesma mensagem
    const reivindicacoes = chamadasDe(c.chamadas, "reivindicar_execucao");
    expect([...new Set(reivindicacoes.map((x) => x.args[1]))]).toEqual([MENSAGEM, "66666666-6666-4666-8666-666666666666"]);
    expect(c.esperas).toEqual([20_000]);
  });

  it("falha no meio: libera sem marcar como processada, avisa a equipe e não fica em silêncio", async () => {
    const c = criarCenario({
      ia: {
        conversa: () => {
          throw new Error("boom");
        },
      },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, false]);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("outro");
    expect(paraFamilia(c.enviados)).toHaveLength(0);
  });
});

describe("mensagem nova da família durante a resposta (teste de 12/12)", () => {
  // A família mandou "Carla" e, 26 s depois, "tô com 30 semanas", enquanto a Isadora
  // ainda escrevia. A pergunta da primeira resposta saiu, e a segunda volta respondeu a
  // mensagem que chegou antes dela com outra pergunta: duas perguntas sem resposta.
  const NOVA = "77777777-7777-4777-8777-777777777777";
  const em = (carimbo: number) => new Date(carimbo * 1000).toISOString();
  const historico = [
    { de: "isadora", texto: "Como você se chama?", em: em(990) },
    { de: "familia", texto: "Carla", em: em(1000) },
  ];
  const reivindicada = (lote: ReturnType<typeof mensagem>[]) => ({
    ok: true,
    reivindicada: true,
    tentativa: 1,
    mensagens: lote,
    conversa: {
      wa_jid: JID,
      lid: null,
      telefone: "+5500000000001",
      nome_whatsapp: "Ana",
      nome_contato_salvo: null,
      classificacao: "lead",
      numero_equipe: false,
      numero_plantao: false,
    },
    agrupamento_segundos: 20,
  });
  // A primeira chamada de cada mensagem reivindica; as seguintes são a sonda, que o banco
  // responde "nao_ultima" quando há entrada mais nova pronta e "em_execucao" quando não há.
  function bancoComSondas(sondas: string[]) {
    const vistas = new Set<string>();
    let liberacoes = 0;
    return {
      reivindicar_execucao: (_c: string, id: string) => {
        if (!vistas.has(id)) {
          vistas.add(id);
          return reivindicada(
            id === NOVA
              ? [mensagem("tô com 30 semanas", { id: NOVA, carimbo: 1026 })]
              : [mensagem("Carla", { carimbo: 1000 })],
          );
        }
        return { ok: true, reivindicada: false, motivo: id === MENSAGEM ? (sondas.shift() ?? "em_execucao") : "em_execucao" };
      },
      liberar_execucao: () => {
        liberacoes += 1;
        return liberacoes === 1
          ? { ok: true, liberada: true, pendente: true, mensagem_id: NOVA }
          : { ok: true, liberada: true, pendente: false, mensagem_id: null };
      },
    };
  }
  const DUAS = "Prazer, Carla! Que bom falar com você por aqui.\n\nO cuidado é para você ou para alguém da sua família?";
  const TRES =
    "Prazer, Carla! Que bom falar com você por aqui.\n\nA enfermeira vai todos os dias à sua casa depois da alta, no mesmo período.\n\nO cuidado é para você ou para alguém da sua família?";
  const responde = (texto: string) => () => ({ falhou: false, motivo: null, texto });

  it("chegou antes da primeira bolha: nada sai, e a volta seguinte responde as duas juntas", async () => {
    const c = criarCenario({
      banco: { historico },
      bancoFuncoes: bancoComSondas(["nao_ultima"]),
      ia: { conversa: responde(DUAS) },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.rodadas).toBe(2);
    expect(c.conversas.map((p) => p.entrada)).toEqual(["Carla", "tô com 30 semanas"]);
    // "Carla" ficou sem resposta: volta como fala da família no histórico da segunda volta
    expect(c.conversas[1]?.historico.at(-1)).toEqual({ papel: "user", texto: "Carla" });
    // só a segunda resposta chegou à família: uma pergunta, não duas
    expect(paraFamilia(c.enviados).map((e) => e.texto)).toEqual(DUAS.split("\n\n"));
    expect(c.logs.find((l) => l.evento === "resposta_enviada")?.dados).toMatchObject({
      mensagens: 0,
      motivo: "mensagem_nova",
    });
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, true]);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
  });

  it("chegou no meio do envio: para antes da bolha seguinte, sem passar a conversa para a equipe", async () => {
    const c = criarCenario({
      banco: { historico },
      bancoFuncoes: bancoComSondas(["em_execucao", "nao_ultima"]),
      ia: { conversa: responde(TRES) },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(paraFamilia(c.enviados)[0]?.texto).toBe(TRES.split("\n\n")[0]);
    expect(c.logs.find((l) => l.evento === "resposta_enviada")?.dados).toMatchObject({
      mensagens: 1,
      motivo: "mensagem_nova",
    });
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
  });

  it("chegou logo depois da frase que apresenta a lista: a lista sai inteira e só a pergunta fica (teste de 12/12)", async () => {
    // A família mandou "tem desconto à vista?" logo depois de "... sem juros no cartão:"; o
    // envio parou antes dos valores e a volta seguinte escreveu "minha mensagem anterior
    // ficou sem os valores". A frase com dois-pontos e a lista são uma unidade só.
    const COM_LISTA = [
      "Te enviei a apresentação, e os planos estão na página 7. São três formatos, todos sem juros no cartão:",
      "Essencial: 6 dias, R$ 4.200\nImersão: 6 dias, R$ 6.300\nContinuado: 12 dias, R$ 8.100",
      "Algum desses chamou mais a sua atenção?",
    ].join("\n\n");
    let voltas = 0;
    const c = criarCenario({
      banco: { historico },
      // sondas antes do PDF e da frase; a terceira, "nao_ultima", seria antes do 1º valor
      bancoFuncoes: bancoComSondas(["em_execucao", "em_execucao", "nao_ultima"]),
      ia: {
        conversa: () => ({
          falhou: false,
          motivo: null,
          texto: voltas++ === 0 ? COM_LISTA : "Com 30 semanas dá tempo de organizar tudo com calma.",
        }),
      },
    });
    await processarConversa(c.dep, ENTRADA);
    const textos = paraFamilia(c.enviados).filter((e) => e.tipo === "texto").map((e) => e.texto ?? "");
    expect(textos.some((t) => /no cartão:$/.test(t))).toBe(true);
    for (const plano of ["Essencial", "Imersão", "Continuado"]) expect(textos.join("\n")).toContain(plano);
    expect(textos.join("\n")).not.toContain("Algum desses");
    expect(c.logs.find((l) => l.evento === "resposta_enviada")?.dados).toMatchObject({ motivo: "mensagem_nova" });
  });

  it("frase com dois-pontos seguida de texto corrido também vai junto: nenhuma resposta cortada termina em dois-pontos", async () => {
    // Revisão separada: a regra vale para qualquer bolha depois dos dois-pontos, não só
    // para lista, porque o que a frase anuncia pode vir em texto corrido.
    const COM_FRASE = [
      "Vou te contar como funciona a primeira semana:",
      "A enfermeira vai todos os dias, no mesmo período, e acompanha você e o bebê.",
      "Quer que eu conte como são os planos?",
    ].join("\n\n");
    let voltas = 0;
    const c = criarCenario({
      banco: { historico },
      bancoFuncoes: bancoComSondas(["em_execucao", "nao_ultima"]),
      ia: {
        conversa: () => ({
          falhou: false,
          motivo: null,
          texto: voltas++ === 0 ? COM_FRASE : "Com 30 semanas dá tempo de organizar tudo com calma.",
        }),
      },
    });
    await processarConversa(c.dep, ENTRADA);
    const textos = paraFamilia(c.enviados).map((e) => e.texto ?? "");
    expect(textos.slice(0, 2)).toEqual(COM_FRASE.split("\n\n").slice(0, 2));
    expect(textos.join("\n")).not.toContain("Quer que eu conte");
  });

  it("ferramenta que mexe fora da conversa (consultar_equipe): a resposta sai inteira", async () => {
    const c = criarCenario({
      banco: { historico },
      bancoFuncoes: bancoComSondas(["nao_ultima"]),
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "consultar_equipe", { tipo: "area", pergunta: "Atendem em Santo André?" });
          return { falhou: false, motivo: null, texto: "Vou confirmar com a equipe e já te respondo por aqui." };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)[0]?.texto).toBe("Vou confirmar com a equipe e já te respondo por aqui.");
    expect(chamadasDe(c.chamadas, "reivindicar_execucao").filter((x) => x.args[1] === MENSAGEM)).toHaveLength(1);
  });

  it("sem volta seguinte (última tentativa), a resposta sai inteira mesmo com mensagem nova", async () => {
    const c = criarCenario({
      banco: { historico },
      bancoFuncoes: bancoComSondas(["nao_ultima"]),
      config: { varredura: { ...CONFIG.varredura, tentativasMax: 0 } },
      ia: { conversa: responde(DUAS) },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados).map((e) => e.texto)).toEqual(DUAS.split("\n\n"));
    expect(chamadasDe(c.chamadas, "reivindicar_execucao")).toHaveLength(1);
  });
});

describe("modelo", () => {
  it("recusa do modelo (refusal) vira transferência para a equipe, nunca silêncio nem texto à família", async () => {
    const c = criarCenario({ ia: { conversa: () => ({ falhou: true, motivo: "recusa", texto: "" }) } });
    await processarConversa(c.dep, ENTRADA);
    const handoff = chamadasDe(c.chamadas, "registrar_handoff")[0];
    expect(handoff?.args[1]).toBe("outro");
    expect(handoff?.args[2]).toBe("IA fora do ar, responder a família");
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(c.enviados.some((x) => x.numero === GRUPO)).toBe(true);
  });

  it("recusa do classificador, sem alerta de termos, também vira transferência e o modelo não responde", async () => {
    const c = criarCenario({ ia: { mensagemResultado: { ok: false, motivo: "recusa" } } });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("outro");
    expect(c.eventos).not.toContain("ia:conversar");
    expect(paraFamilia(c.enviados)).toHaveLength(0);
  });

  it("recusa do classificador não rebaixa um alerta de termos", async () => {
    const c = criarCenario({
      banco: { termos: [["sangramento", "handoff_saude", null]], lote: [mensagem("Estou com sangramento")] },
      ia: { mensagemResultado: { ok: false, motivo: "recusa" } },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude]"]);
  });

  it("o conversa_id das ferramentas é fixo por execução: o que o modelo mandar é descartado", async () => {
    const c = criarCenario({
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "atualizar_ficha", {
            dados: { nome: "Ana" },
            conversa_id: "99999999-9999-4999-8999-999999999999",
            jid: "outro@s.whatsapp.net",
          });
          await chamarFerramenta(pedido, "anotar_para_leonardo", { anotacao: "pediu desconto", conversa_id: "99999999-9999-4999-8999-999999999999" });
          return { falhou: false, motivo: null, texto: "Anotado, Ana." };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "atualizar_lead")[0]?.args).toEqual([CONVERSA, { nome: "Ana" }]);
    expect(chamadasDe(c.chamadas, "registrar_marco").find((x) => x.args[1] === "anotacao_comercial")?.args[0]).toBe(CONVERSA);
    const todos = c.chamadas.flatMap((x) => x.args);
    expect(todos).not.toContain("99999999-9999-4999-8999-999999999999");
  });

  it("nenhuma ferramenta tem campo de conversa, jid, evento ou calendário no schema", async () => {
    const c = criarCenario({
      ia: {
        conversa: (pedido) => {
          const campos = pedido.ferramentas.flatMap((f: any) => Object.keys(f.input_schema?.properties ?? {}));
          expect(campos.filter((x: string) => /conversa|jid|evento|calendar|sessao/i.test(x))).toEqual([]);
          expect(pedido.ferramentas.map((f: any) => f.name)).toEqual(
            expect.arrayContaining([
              "consultar_planos",
              "verificar_cobertura",
              "verificar_disponibilidade",
              "atualizar_ficha",
              "registrar_retorno",
              "marcar_nao_contatar",
              "anotar_para_leonardo",
              "transferir_para_equipe",
              "acionar_equipe_saude",
              "consultar_horarios_edilaine",
              "agendar_reuniao",
              "remarcar_reuniao",
              "cancelar_reuniao",
              "consultar_equipe",
            ]),
          );
          expect(pedido.ferramentas.map((f: any) => f.name)).not.toContain("base_conhecimento");
          return { falhou: false, motivo: null, texto: "[SILENCIO]" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.conversas).toHaveLength(2); // [SILENCIO] sem motivo: segunda chance
  });

  it("acionar_equipe_saude descarta a resposta do modelo e trava as ferramentas seguintes", async () => {
    const c = criarCenario({
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "acionar_equipe_saude", { tipo: "saude", resumo: "relatou sangramento" });
          const depois = await chamarFerramenta(pedido, "atualizar_ficha", { dados: { nome: "Ana" } });
          expect(depois).toContain("[SILENCIO]");
          return { falhou: false, motivo: null, texto: "Que bom que você escreveu! Quer ver os planos?" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "atualizar_lead")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    // só o texto de saúde chega à família; a fala do modelo é descartada
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude]"]);
    expect(chamadasDe(c.chamadas, "sincronizar_memoria").at(-1)?.args[1]).toBe("descartado");
  });

  it("transferir_para_equipe: o handoff desta execução libera a resposta no pode_enviar (a pausa criada por ele não a trava)", async () => {
    const c = criarCenario({
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "transferir_para_equipe", {
            motivo: "pediu_humano",
            resumo: "quer falar com uma pessoa",
            solicitacao: "quero falar com alguém",
            dados: {},
          });
          return { falhou: false, motivo: null, texto: "Claro, já avisei a equipe. Ela fala com você por aqui." };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("pediu_humano");
    expect(chamadasDe(c.chamadas, "pode_enviar")[0]?.args).toEqual([CONVERSA, "resposta", "55555555-5555-4555-8555-555555555555"]);
    expect(paraFamilia(c.enviados)).toHaveLength(1);
  });

  it("[SILENCIO] sem saúde nem transferência: nada sai à família e a equipe é avisada", async () => {
    const c = criarCenario({ ia: { conversa: () => ({ falhou: false, motivo: null, texto: "[SILENCIO]" }) } });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "sincronizar_memoria").at(-1)?.args[1]).toBe("descartado");
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(1);
    expect(c.conversas).toHaveLength(2);
  });

  it("[SILENCIO] sem motivo ganha uma segunda chance e a resposta dela sai", async () => {
    let vez = 0;
    const c = criarCenario({
      ia: {
        conversa: (pedido) => {
          vez += 1;
          if (vez === 1) return { falhou: false, motivo: null, texto: "[SILENCIO]" };
          // o aviso vai em campo próprio, nunca dentro da fala da família
          expect(pedido.avisoDoSistema).toContain("Aviso do sistema");
          expect(pedido.entrada).not.toContain("Aviso do sistema");
          return { falhou: false, motivo: null, texto: "Que bom! Me conta de quantas semanas você está?" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(1);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
  });

  it("transferir_para_equipe: o modelo não escreve a chave reservada `falha` nem as que começam com `_`", async () => {
    const c = criarCenario({
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "transferir_para_equipe", {
            motivo: "outro",
            resumo: "r",
            solicitacao: "s",
            dados: { falha: "forjada", _fluxo2: "x", opcao: "manha" },
          });
          return { falhou: false, motivo: null, texto: "Claro, já avisei a equipe." };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    const dados = JSON.parse(String(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[4] ?? "{}")) as Record<string, unknown>;
    expect(dados.falha).toBeUndefined();
    expect(dados._fluxo2).not.toBe("x");
    expect(dados.opcao).toBe("manha");
  });

  it("[SILENCIO] depois de transferir_para_equipe: nada sai e não abre segunda transferência", async () => {
    const c = criarCenario({
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "transferir_para_equipe", {
            motivo: "pediu_humano",
            resumo: "quer falar com uma pessoa",
            solicitacao: "quero falar com alguém",
            dados: {},
          });
          return { falhou: false, motivo: null, texto: "[SILENCIO]" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(1);
  });

  it("o cache de prompt: sistema e base de conhecimento fora do contexto, que vai depois", async () => {
    const c = criarCenario();
    await processarConversa(c.dep, ENTRADA);
    const pedido = c.conversas[0]!;
    expect(pedido.contexto).toContain("data_hora: quinta-feira, 24/09/2026, 19:40");
    expect(pedido.contexto).toContain("valor.essencial: R$ 4.200");
    expect(pedido.sistema).not.toContain("19:40");
    expect(pedido.base).toContain("Texto aprovado.");
    expect(pedido.base).not.toContain("19:40");
  });
});

describe("sem a chave da Anthropic", () => {
  it("o alerta de saúde por termo roda inteiro (só precisa de banco e UAZAPI)", async () => {
    const c = criarCenario({
      banco: { termos: [["sangramento", "handoff_saude", null]], lote: [mensagem("Estou com sangramento")] },
    });
    c.dep.ia = criarModeloIA({ client: null });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude]"]);
    expect(c.enviados.some((x) => x.numero === GRUPO)).toBe(true);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
  });

  it("sem alerta, a conversa vai para a equipe (IA fora do ar), nunca em silêncio", async () => {
    const c = criarCenario();
    c.dep.ia = criarModeloIA({ client: null });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("outro");
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(c.enviados.some((x) => x.numero === GRUPO)).toBe(true);
  });

  it("registro da transferência falhou na IA fora do ar: avisa o grupo de reserva", async () => {
    const c = criarCenario({ banco: { handoff: { ok: false, erro: "erro_interno" } }, ia: { conversa: () => ({ falhou: true, motivo: "sem_chave", texto: "" }) } });
    await processarConversa(c.dep, ENTRADA);
    expect(c.enviados.map((x) => x.numero)).toContain("000000000-teste-reserva@g.us");
  });
});

describe("resposta em mensagens curtas", () => {
  const TEXTO = [
    "Oi, Ana! Que bom você ter escrito. Parabéns pela gestação.",
    "Os planos estão na apresentação. O Essencial é R$ 4.200, com parcelamento em até 3x sem juros no cartão. Ele cobre os primeiros dias em casa.",
    "Em qual cidade e bairro vocês vão estar depois da alta?",
  ].join("\n\n");

  it("sai em blocos curtos, com o PDF antes da mensagem que cita valor, e registra o que saiu", async () => {
    const c = criarCenario({ ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) } });
    await processarConversa(c.dep, ENTRADA);
    const saidas = c.enviados.filter((x) => x.numero === JID);
    expect(saidas.length).toBeGreaterThanOrEqual(3);
    expect(saidas.length).toBeLessThanOrEqual(c.dep.config.envio.maxBlocos + 1); // +1 do PDF
    const indiceDoPdf = saidas.findIndex((x) => x.tipo === "documento");
    const indiceDoValor = saidas.findIndex((x) => x.tipo === "texto" && /R\$/.test(x.texto ?? ""));
    expect(indiceDoPdf).toBeGreaterThanOrEqual(0);
    expect(indiceDoPdf).toBeLessThan(indiceDoValor);
    expect(saidas.filter((x) => x.tipo === "documento")).toHaveLength(1);
    for (const x of saidas.filter((s) => s.tipo === "texto")) {
      expect((x.texto ?? "").length).toBeLessThanOrEqual(c.dep.config.envio.tamanhoAlvo * 2);
      expect(x.digitandoMs).toBeGreaterThanOrEqual(c.dep.config.envio.digitacaoMinMs);
    }
    // o que saiu foi registrado, o marco do PDF gravado e a memória sincronizada
    expect(chamadasDe(c.chamadas, "registrar_mensagem").filter((x) => x.args[1] === "saida" && x.args[2] === "ia")).toHaveLength(saidas.length);
    expect(chamadasDe(c.chamadas, "registrar_marco").some((x) => x.args[1] === "pdf_enviado")).toBe(true);
    expect(chamadasDe(c.chamadas, "sincronizar_memoria").at(-1)?.args[1]).toBe("ia");
    // pausa entre as mensagens
    expect(c.esperas.length).toBe(saidas.length - 1);
  });

  it("depois da última mensagem, a instância volta a offline (o celular do número volta a tocar)", async () => {
    const c = criarCenario({ ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) } });
    await processarConversa(c.dep, ENTRADA);
    const saidas = c.enviados.filter((x) => x.numero === JID).length;
    expect(saidas).toBeGreaterThan(1);
    expect(c.offline).toEqual([c.enviados.length]);
  });

  it("apresentação enviada há menos de 24 horas: o valor sai sem o PDF de novo (C-18, teste de 12/12)", async () => {
    const pdf = { ...FICHA.pdf, reenvio_janela_horas: 24, enviado_em: "2026-09-24T21:40:00Z" }; // 1 h antes de agora()
    const c = criarCenario({
      banco: { ficha: { ...FICHA, pdf } },
      ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) },
    });
    await processarConversa(c.dep, ENTRADA);
    const saidas = c.enviados.filter((x) => x.numero === JID);
    expect(saidas.some((x) => x.tipo === "texto" && /R\$/.test(x.texto ?? ""))).toBe(true);
    expect(saidas.filter((x) => x.tipo === "documento")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "registrar_marco").some((x) => x.args[1] === "pdf_enviado")).toBe(false);
  });

  it("reconsulta pode_enviar antes de CADA mensagem, e para quando a equipe assume no meio", async () => {
    let n = 0;
    const c = criarCenario({
      banco: {
        podeEnviar: () => {
          n += 1;
          return n <= 2 ? { pode: true, motivo: null } : { pode: false, motivo: "pausa" };
        },
      },
      ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "pode_enviar").length).toBeGreaterThanOrEqual(3);
    expect(c.enviados.filter((x) => x.numero === JID)).toHaveLength(2);
    // entre cada consulta e o envio seguinte não há outra chamada de envio: pode_enviar vem logo antes
    const e = c.eventos;
    for (let i = 0; i < e.length; i += 1) {
      if (e[i] === "whatsapp:texto" || e[i] === "whatsapp:documento") {
        const anterior = e.slice(0, i).reverse().find((x) => x !== "banco:registrar_mensagem" && x !== "banco:registrar_marco");
        expect(["banco:pode_enviar", "whatsapp:texto", "whatsapp:documento"]).toContain(anterior);
      }
    }
  });

  it("UAZAPI falha no primeiro bloco: nada saiu, a entrada NÃO é marcada e a varredura tenta de novo, sem transferir ainda", async () => {
    const c = criarCenario({
      whatsapp: { falhar: true },
      ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, false]);
    expect(chamadasDe(c.chamadas, "registrar_mensagem").filter((x) => x.args[1] === "saida")).toHaveLength(0);
    // a transferência pausaria a Isadora e travaria a nova tentativa
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
  });

  it("UAZAPI falha no primeiro bloco na última tentativa: a equipe é avisada (nunca silêncio)", async () => {
    const c = criarCenario({
      banco: { tentativa: 3 },
      whatsapp: { falhar: true },
      ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, false]);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("outro");
  });

  it("UAZAPI falha no meio da resposta: não reenvia (duplicaria), avisa a equipe e a execução termina ok", async () => {
    const c = criarCenario({
      whatsapp: { falharApos: 1 },
      ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, true]);
    expect(c.enviados.filter((x) => x.numero === JID)).toHaveLength(2); // um que saiu e o que falhou
    expect(chamadasDe(c.chamadas, "registrar_mensagem").filter((x) => x.args[1] === "saida" && x.args[2] === "ia")).toHaveLength(1);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("outro");
  });

  it("sem o arquivo da apresentação, valor nenhum sai: a equipe é avisada", async () => {
    const c = criarCenario({
      banco: { ficha: { ...FICHA, pdf: { url: "", nome_arquivo: "", reenvio_janela_horas: 0, enviado_em: null } } },
      ia: { conversa: () => ({ falhou: false, motivo: null, texto: TEXTO }) },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("outro");
  });
});

describe("validação e reescrita", () => {
  const DESCONTO = "Claro! Temos 10% de desconto no Pix para você. Quer que eu reserve?";

  it("promessa de desconto é barrada, reescrita e o pedido vira anotação para o Leonardo", async () => {
    const c = criarCenario({
      ia: {
        conversa: () => ({ falhou: false, motivo: null, texto: DESCONTO }),
        reescrita: {
          texto: "As condições de pagamento o Leonardo apresenta depois da reunião com a Edilaine, tá? Já deixei anotado.",
          transferir: "condicao_comercial",
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.eventos).toContain("ia:reescrever");
    expect(chamadasDe(c.chamadas, "registrar_marco").some((x) => x.args[1] === "anotacao_comercial")).toBe(true);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
    expect(paraFamilia(c.enviados).map((x) => x.texto).join(" ")).toContain("Leonardo apresenta");
    expect(paraFamilia(c.enviados).map((x) => x.texto).join(" ")).not.toContain("10%");
  });

  it("reescrita que não resolve: sai o fallback e a equipe é avisada (validacao_resposta)", async () => {
    const c = criarCenario({
      ia: { conversa: () => ({ falhou: false, motivo: null, texto: DESCONTO }), reescrita: { texto: "[SEGURANCA]", transferir: null } },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[texto fallback_confirmar]"]);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("validacao_resposta");
  });
});

describe("revisão de segurança: alerta de saúde nunca se perde", () => {
  const RESERVA = CONFIG.textos.grupoReservaJid;
  const semReserva = { textos: { ...CONFIG.textos, grupoReservaJid: "" } };
  const alerta = { termos: [["sangramento", "handoff_saude", null]] as [string, string, string | null][], lote: [mensagem("Estou com sangramento")] };
  const registroFalha = { handoff: { ok: false, erro: "erro_interno" } };

  it("registro falhou e não há grupo de reserva: a execução falha (ok=false) e a varredura repete", async () => {
    const c = criarCenario({ banco: { ...alerta, ...registroFalha }, config: semReserva });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, false]);
    // a marca de alerta pendente é gravada antes do texto e do registro
    menor(c.eventos, "banco:marcar_alerta_pendente", "banco:mensagem_alerta");
    menor(c.eventos, "banco:marcar_alerta_pendente", "banco:registrar_handoff");
    expect(c.logs).toContainEqual({ evento: "grupo_reserva_sem_jid", dados: { nivel: "erro" } });
    expect(c.logs.find((l) => l.evento === "execucao_falhou")?.dados).toMatchObject({ nivel: "erro", erro: "AlertaSemAviso" });
  });

  it("registro falhou e a UAZAPI recusou o aviso de reserva: também falha", async () => {
    const c = criarCenario({ banco: { ...alerta, ...registroFalha }, whatsapp: { falhar: true } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args[2]).toBe(false);
  });

  it("registro falhou e o grupo de reserva recebeu (com o telefone e a fala): a execução termina bem", async () => {
    const c = criarCenario({ banco: { ...alerta, ...registroFalha } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    const aviso = c.enviados.find((x) => x.numero === RESERVA);
    expect(aviso?.texto).toContain("Estou com sangramento");
    expect(aviso?.texto).toContain("+5500000000001");
  });

  it("o handoff inteiro lançou (banco fora): o aviso de reserva sai pelo pipeline", async () => {
    const c = criarCenario({ banco: { ...alerta, falhas: ["mensagem_alerta", "registrar_handoff", "marcar_alerta_pendente"] } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(c.enviados.map((x) => x.numero)).toContain(RESERVA);
    expect(r.ok).toBe(true);
  });

  it("nova tentativa com o texto de alerta já registrado: avisa a equipe e não reenvia o texto à família", async () => {
    const c = criarCenario({
      banco: { ...alerta, tentativa: 2, reivindicacaoExtra: { alerta_pendente: true, texto_alerta_saiu: true } },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(c.eventos).not.toContain("banco:mensagem_alerta");
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    expect(c.enviados.some((x) => x.numero === GRUPO)).toBe(true);
  });

  it("alerta pendente de uma tentativa anterior (veio da ferramenta): refaz o aviso mesmo sem o filtro acusar, sem modelo de conversa", async () => {
    const c = criarCenario({ banco: { tentativa: 2, reivindicacaoExtra: { alerta_pendente: true } } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    expect(c.eventos).not.toContain("ia:conversar");
    expect(paraFamilia(c.enviados)).toHaveLength(0);
  });

  const comFerramentaDeSaude = {
    conversa: async (pedido: any) => {
      await chamarFerramenta(pedido, "acionar_equipe_saude", { tipo: "saude", resumo: "relatou sangramento" });
      const depois = await chamarFerramenta(pedido, "atualizar_ficha", { dados: { nome: "Ana" } });
      expect(depois).toContain("[SILENCIO]");
      return { falhou: false, motivo: null, texto: "Quer ver os planos?" };
    },
  };

  it("acionar_equipe_saude sem aviso à equipe: não conta como acionada, a execução falha e nada do modelo sai", async () => {
    const c = criarCenario({ banco: registroFalha, config: semReserva, ia: comFerramentaDeSaude });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args[2]).toBe(false);
    menor(c.eventos, "banco:marcar_alerta_pendente", "banco:registrar_handoff");
    expect(chamadasDe(c.chamadas, "atualizar_lead")).toHaveLength(0);
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude]"]);
    expect(c.logs.find((l) => l.evento === "execucao_falhou")?.dados).toMatchObject({ erro: "AlertaSemAviso" });
  });

  it("acionar_equipe_saude com registro falho e reserva avisada: conta como acionada e a fala do modelo é descartada", async () => {
    const c = criarCenario({ banco: registroFalha, ia: comFerramentaDeSaude });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(c.enviados.map((x) => x.numero)).toContain(RESERVA);
    expect(chamadasDe(c.chamadas, "sincronizar_memoria").at(-1)?.args[1]).toBe("descartado");
  });
});

describe("revisão de segurança: teto de execuções por conversa", () => {
  const chamadasAoModelo = (eventos: string[]) => eventos.filter((e) => e.startsWith("ia:"));

  it("acima do teto, primeira vez: nenhum modelo é chamado, uma transferência com o resumo do parâmetro e silêncio", async () => {
    const c = criarCenario({ banco: { reivindicacaoExtra: { acima_do_teto: true, avisar_teto: true } } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(chamadasAoModelo(c.eventos)).toEqual([]);
    const handoffs = chamadasDe(c.chamadas, "registrar_handoff");
    expect(handoffs).toHaveLength(1);
    expect(handoffs[0]?.args[1]).toBe("outro");
    expect(handoffs[0]?.args[2]).toBe(CONFIG.textos.resumoTetoExecucoes);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(c.eventos).toContain("banco:checar_termos_alerta");
  });

  it("acima do teto, já avisado: silêncio, sem modelo e sem nova transferência", async () => {
    const c = criarCenario({ banco: { reivindicacaoExtra: { acima_do_teto: true, avisar_teto: false } } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(chamadasAoModelo(c.eventos)).toEqual([]);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
    expect(c.enviados).toHaveLength(0);
  });

  it("acima do teto, o filtro de termos continua: alerta de saúde sai inteiro, sem modelo", async () => {
    const c = criarCenario({
      banco: {
        termos: [["sangramento", "handoff_saude", null]],
        lote: [mensagem("Estou com sangramento")],
        reivindicacaoExtra: { acima_do_teto: true, avisar_teto: false },
      },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(true);
    expect(chamadasAoModelo(c.eventos)).toEqual([]);
    expect(paraFamilia(c.enviados).map((x) => x.texto)).toEqual(["[alerta alerta_saude]"]);
    expect(chamadasDe(c.chamadas, "registrar_handoff")[0]?.args[1]).toBe("saude");
    expect(c.enviados.some((x) => x.numero === GRUPO)).toBe(true);
  });

  it("a transferência do teto não foi registrada: a execução falha, para a próxima pedir de novo", async () => {
    const c = criarCenario({
      banco: { handoff: { ok: false, erro: "erro_interno" }, reivindicacaoExtra: { acima_do_teto: true, avisar_teto: true } },
    });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
  });
});

describe("revisão de segurança: e-mail do convite", () => {
  it.each([
    ["e-mail principal", { email: "carla arroba example" }],
    ["e-mail com dois endereços", { email: "carla@example.com, outra@example.com" }],
    ["e-mail do parceiro", { email: "carla@example.com", email_parceiro: "ruim" }],
  ])("agendar_reuniao com %s inválido devolve email_invalido sem chamar a agenda", async (_nome, emails) => {
    const agenda: any[] = [];
    let observado = "";
    const c = criarCenario({
      agenda: async (entrada) => {
        agenda.push(entrada);
        return { origem: "agenda_isadora", estado: "criada" };
      },
      ia: {
        conversa: async (pedido) => {
          observado = await chamarFerramenta(pedido, "agendar_reuniao", { id_opcao: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001", ...emails });
          return { falhou: false, motivo: null, texto: "[SILENCIO]" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(JSON.parse(observado).estado).toBe("email_invalido");
    expect(agenda).toHaveLength(0);
  });

  it("agendar_reuniao com e-mails válidos chama a agenda com os endereços normalizados", async () => {
    const agenda: any[] = [];
    const c = criarCenario({
      agenda: async (entrada) => {
        agenda.push(entrada);
        return { origem: "agenda_isadora", estado: "criada" };
      },
      ia: {
        conversa: async (pedido) => {
          await chamarFerramenta(pedido, "agendar_reuniao", { id_opcao: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001", email: " Carla@Example.com " });
          return { falhou: false, motivo: null, texto: "[SILENCIO]" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(agenda[0]).toMatchObject({ operacao: "agendar", email: "carla@example.com", email_parceiro: "" });
  });
});

describe("revisão 2: histórico, segunda chance e falhas do motor", () => {
  const segundos = (iso: string) => Math.floor(Date.parse(iso) / 1000);

  it("histórico que não se lê: sem modelo e sem aviso à equipe; a execução sai com ok=false para a varredura repetir", async () => {
    const c = criarCenario({ bancoFuncoes: { contexto_conversa: () => ({ ok: false, erro: "falhou" }) } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(r.ok).toBe(false);
    expect(c.conversas).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "liberar_execucao").at(-1)?.args[2]).toBe(false);
  });

  it("histórico: tira do fim só as falas do lote, pelo tempo; a família sem resposta de antes fica", async () => {
    const c = criarCenario({
      banco: {
        lote: [mensagem("aqui é Sandra", { carimbo: segundos("2026-09-24T22:45:00Z") })],
        historico: [
          { de: "familia", texto: "Boa noite", em: "2026-09-24T22:30:00Z" },
          { de: "familia", texto: "Meu nome é Edilaine", em: "2026-09-24T22:31:00Z" },
          { de: "familia", texto: "aqui é Sandra", em: "2026-09-24T22:45:00Z" },
        ],
      },
    });
    await processarConversa(c.dep, ENTRADA);
    const textos = c.conversas[0]!.historico.map((t) => t.texto);
    expect(textos).toEqual(["Boa noite", "Meu nome é Edilaine"]);
  });

  it("[SILENCIO] ou vazio: a segunda chance usa o aviso em campo próprio e não repete a ferramenta já feita", async () => {
    let vez = 0;
    const c = criarCenario({
      ia: {
        conversa: async (pedido) => {
          vez += 1;
          await chamarFerramenta(pedido, "atualizar_ficha", { dados: { semanas: "30" } });
          if (vez === 1) return { falhou: false, motivo: null, texto: "" };
          expect(pedido.avisoDoSistema).toContain("Aviso do sistema");
          return { falhou: false, motivo: null, texto: "Que bom! De quantas semanas você está?" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(chamadasDe(c.chamadas, "atualizar_lead")).toHaveLength(1);
    expect(paraFamilia(c.enviados)).toHaveLength(1);
    expect(c.logs.find((l) => l.evento === "conversa_voltas")?.dados?.tentativa).toBe(1);
  });

  it("[SILENCIO] de novo: fala escrita antes de uma ferramenta não vira resposta; a equipe assume", async () => {
    const c = criarCenario({
      ia: {
        conversa: () => ({
          falhou: false,
          motivo: null,
          texto: "[SILENCIO]",
          textosIntermediarios: ["Vou anotar aqui."],
        }),
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.logs.some((l) => l.evento === "silencio_usa_texto_anterior")).toBe(false);
    expect(c.logs.some((l) => l.evento === "ia_fora_do_ar" && l.dados?.falha === "silencio_sem_motivo")).toBe(true);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
  });

  it("transferência que não foi registrada não encerra a segunda chance", async () => {
    let vez = 0;
    const c = criarCenario({
      banco: { falhas: ["registrar_handoff"] },
      ia: {
        conversa: async (pedido) => {
          vez += 1;
          if (vez === 1) {
            await chamarFerramenta(pedido, "transferir_para_equipe", {
              motivo: "outro",
              resumo: "pergunta",
              solicitacao: "pergunta",
              dados: {},
            });
            return { falhou: false, motivo: null, texto: "[SILENCIO]" };
          }
          return { falhou: false, motivo: null, texto: "Oi, Ana!" };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.conversas).toHaveLength(2);
  });
});

describe("revisão 2 (motor): confiabilidade da execução", () => {
  const AGORA = Date.parse("2026-09-24T22:40:00Z");
  const alerta = { termos: [["sangramento", "handoff_saude", null]] as [string, string, string | null][], lote: [mensagem("Estou com sangramento")] };

  it("[36] sem folga para a segunda chance, a equipe assume e a família não recebe nada", async () => {
    let agora = AGORA;
    const c = criarCenario({ ia: { conversa: async () => { agora += 200_000; return { falhou: false, motivo: null, texto: "[SILENCIO]" }; } } });
    c.dep.agora = () => new Date(agora);
    const r = await processarConversa(c.dep, ENTRADA);
    expect(c.conversas).toHaveLength(1);
    expect(c.logs.find((l) => l.evento === "ia_fora_do_ar")?.dados).toMatchObject({ falha: "prazo_esgotado" });
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(r.ok).toBe(true);
  });

  it("[36] sem folga antes do modelo, nenhum modelo roda e a execução repete (sem transferir na primeira tentativa)", async () => {
    let agora = AGORA;
    const c = criarCenario();
    c.dep.agora = () => new Date(agora);
    const original = c.dep.ia.estruturado.bind(c.dep.ia);
    c.dep.ia.estruturado = async (pedido) => {
      agora += 200_000; // o classificador levou mais de 150 s
      return original(pedido);
    };
    const r = await processarConversa(c.dep, ENTRADA);
    expect(c.conversas).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args[2]).toBe(false);
    expect(c.logs.find((l) => l.evento === "execucao_falhou")?.dados).toMatchObject({ erro: "PrazoEsgotado" });
    expect(r.ok).toBe(false);
  });

  it("[36] entrada sem orçamento para uma execução inteira não reivindica: a varredura pega depois, sem gastar tentativa", async () => {
    const c = criarCenario();
    const r = await processarConversa(c.dep, { ...ENTRADA, orcamentoRestanteMs: 50_000 });
    expect(r).toMatchObject({ motivo: "sem_prazo", ok: false });
    expect(chamadasDe(c.chamadas, "reivindicar_execucao")).toHaveLength(0);
  });

  it("[38] pode_responder falhou (banco fora) não é pausa: a entrada não sai como processada", async () => {
    const c = criarCenario({ banco: { podeResponder: { ok: false, erro: "statement_timeout" } } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(c.logs.some((l) => l.evento === "parou_no_modo")).toBe(false);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args[2]).toBe(false);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(0);
    expect(c.eventos).not.toContain("ia:conversar");
    expect(r.ok).toBe(false);
  });

  it("[40] transferência que não foi registrada não deixa a resposta sair: a execução repete", async () => {
    const c = criarCenario({ banco: { podeResponder: { ok: true, modo: "humano_nominal", agente_modo: "producao" }, handoff: { ok: false, erro: "erro_interno" } } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args[2]).toBe(false);
    expect(r.ok).toBe(false);
  });

  it("[39] pode_enviar com falha técnica não é negação: a resposta do modelo não sai e a execução repete", async () => {
    const c = criarCenario({ banco: { podeEnviar: () => ({ ok: false, pode: false, erro: "statement_timeout" }) } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(chamadasDe(c.chamadas, "liberar_execucao")[0]?.args[2]).toBe(false);
    expect(c.logs.some((l) => l.evento === "pode_enviar_indisponivel")).toBe(true);
    expect(r.ok).toBe(false);
  });

  it("[achado 3] prazo esgotado na segunda chance sem transferência registrada: a execução não sai como ok e nada vai à família", async () => {
    let agora = AGORA;
    const c = criarCenario({
      banco: { falhas: ["registrar_handoff"] },
      ia: { conversa: async () => { agora += 200_000; return { falhou: false, motivo: null, texto: "[SILENCIO]" }; } },
    });
    c.dep.agora = () => new Date(agora);
    const r = await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
    expect(r.ok).toBe(false);
  });

  it("[achado 7] o texto escrito antes de uma ferramenta que falhou não vai à família como fallback", async () => {
    let vez = 0;
    const c = criarCenario({
      banco: { falhas: ["registrar_marco"] },
      ia: {
        conversa: async (pedido) => {
          vez += 1;
          if (vez === 1) {
            await chamarFerramenta(pedido, "anotar_para_leonardo", { anotacao: "pediu desconto" });
            return { falhou: false, motivo: null, texto: "[SILENCIO]" };
          }
          return { falhou: false, motivo: null, texto: "[SILENCIO]", textosIntermediarios: ["Pronto, já deixei anotado para o Leonardo."] };
        },
      },
    });
    await processarConversa(c.dep, ENTRADA);
    expect(c.logs.some((l) => l.evento === "silencio_usa_texto_anterior")).toBe(false);
    expect(paraFamilia(c.enviados)).toHaveLength(0);
  });

  it("[45] marca de alerta que não grava: o texto de saúde sai mesmo assim, a equipe é avisada e o erro fica no log", async () => {
    const c = criarCenario({ banco: alerta, bancoFuncoes: { marcar_alerta_pendente: () => ({ ok: false }) } });
    const r = await processarConversa(c.dep, ENTRADA);
    // alerta de saúde nunca é calado nem atrasado por falha da marca (decisão do dono pendente)
    expect(paraFamilia(c.enviados)).toHaveLength(1);
    expect(chamadasDe(c.chamadas, "registrar_handoff")).toHaveLength(1);
    expect(c.logs).toContainEqual({ evento: "alerta_marca_falhou", dados: { nivel: "erro", conversa_id: CONVERSA } });
    expect(r.ok).toBe(true);
  });

  it("[42] erro do banco ao reivindicar fica no log com nível erro", async () => {
    const c = criarCenario({ banco: { reivindicacao: { ok: false, erro: "mensagem_nao_encontrada" } } });
    const r = await processarConversa(c.dep, ENTRADA);
    expect(c.logs).toContainEqual({ evento: "reivindicar_erro", dados: { nivel: "erro", conversa_id: CONVERSA, erro: "mensagem_nao_encontrada" } });
    expect(r.ok).toBe(false);
  });

  it("[47] registro da mensagem que já saiu é repetido uma vez e, se falhar de novo, fica no log", async () => {
    const c = criarCenario({ bancoFuncoes: { registrar_mensagem: () => ({ ok: false, erro: "erro_interno" }) } });
    await processarConversa(c.dep, ENTRADA);
    expect(paraFamilia(c.enviados)).toHaveLength(1);
    expect(chamadasDe(c.chamadas, "registrar_mensagem").filter((x) => x.args[1] === "saida")).toHaveLength(2);
    expect(c.logs).toContainEqual({ evento: "registro_sem_confirmacao", dados: { nivel: "erro", funcao: "registrar_mensagem" } });
  });
});
