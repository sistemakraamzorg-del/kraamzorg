import { describe, expect, it, vi } from "vitest";
import type { BancoAgente, EntradaAgenda, FuncaoAgente, RespostaAgenda } from "../contratos";
import { conferirTextoProativo } from "./conferencias";
import { executarProativos, processarEnviosAgenda, processarFollowups } from "./index";
import type { DepsProativos, ResultadoGeracao } from "./tipos";

/**
 * Os proativos respeitam o que o banco devolve: o banco já decidiu quem recebe,
 * em que dia, em que janela de horário e com que texto-base (pgTAP 094, 028 e
 * 075). Aqui o dublê do banco devolve cada situação e a conferência é do que o
 * orquestrador faz com ela: o que envia, o que não envia e como fecha cada
 * item reservado.
 */

const JID = "5511900000001@s.whatsapp.net";
const LISTAS = {
  palavras_evitadas: ["mãezinha", "mamãe", "papai", "amiga", "aguardo seu contato"],
  termos_quantidade_vagas: ["um", "uma", "dois", "duas", "tres", "três", "poucas", "últimas"],
  promessas: ["garantimos", "resultado garantido"],
  escassez: ["última vaga", "imperdível", "corre"],
  pedido_dado: ["cpf", "rg", "endereço", "e-mail", "documento"],
  negar_assistente: ["sou humana", "não sou um robô"],
  palavras_condicao: ["desconto", "pix", "à vista", "cupom", "parcela"],
};

const TEXTO_BASE = "Oi, Carla! Conseguiu dar uma olhada nos planos? Se ficou alguma dúvida, posso te explicar por aqui.";
const TEXTO_GERADO = "Oi, Carla! Conseguiu olhar os planos com calma? Se ficou alguma dúvida, me conta por aqui.";

function itemFollowup(sobre: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    execucao_id: "e1",
    conversa_id: "c1",
    wa_jid: JID,
    nome: "Carla",
    etapa: 1,
    etapas_total: 4,
    motivo: "esclarecer_apresentacao",
    chave_texto: "cadencia_a_d1",
    precisa_agenda: false,
    prova_social: false,
    depoimento: null,
    retorno_semanas: null,
    texto_base: TEXTO_BASE,
    tempo_sem_resposta: "1 dia",
    data_hora: "sábado, 21/11/2026, 10:00",
    ultimas_mensagens: [{ de: "familia", texto: "Oi" }],
    ...sobre,
  };
}

function devidos(itens: Record<string, unknown>[], sobre: Record<string, unknown> = {}) {
  return { ok: true, itens, validador: { listas: LISTAS }, enviados_hoje: [], limite_similaridade: 0.9, max_toques: 4, ...sobre };
}

type Respostas = Partial<Record<FuncaoAgente, (args: unknown[]) => unknown>>;

function criarDeps(opcoes: {
  banco?: Respostas;
  gerar?: (prompt: string) => Promise<ResultadoGeracao>;
  agenda?: (entrada: EntradaAgenda) => RespostaAgenda;
  enviar?: DepsProativos["enviar"];
  agora?: Date | (() => Date);
  orcamentoMs?: number;
} = {}) {
  const chamadas: { funcao: FuncaoAgente; args: unknown[] }[] = [];
  const logs: { evento: string; dados?: Record<string, unknown> }[] = [];
  const respostas: Respostas = {
    janela_followup: () => ({ ok: true, dentro_janela: true }),
    pode_enviar: () => ({ ok: true, pode: true, motivo: "" }),
    ...opcoes.banco,
  };
  const banco: BancoAgente = {
    async chamar(funcao, args) {
      chamadas.push({ funcao, args });
      return (respostas[funcao]?.(args) ?? { ok: true }) as never;
    },
  };
  const gerarTexto = vi.fn(opcoes.gerar ?? (async () => ({ texto: TEXTO_GERADO })));
  const enviar = vi.fn(opcoes.enviar ?? (async () => [{ ok: true, messageId: "m1" }]));
  const enviarModelo = vi.fn(async () => ({ ok: true, idExterno: "wamid.X" }));
  const executar = vi.fn(async (entrada: EntradaAgenda) =>
    opcoes.agenda?.(entrada) ?? ({ origem: "agenda_isadora", estado: "indisponivel" } as RespostaAgenda),
  );
  const sincronizarSessoes = vi.fn(async () => ({ ok: true, processadas: 2 }));
  const buscarTranscricoesGoogle = vi.fn(async () => ({ ok: true, processadas: 1 }));
  const deps: DepsProativos = {
    banco,
    agenda: { executar, sincronizarSessoes, buscarTranscricoesGoogle },
    gerarTexto,
    enviar,
    enviarModelo,
    prompt: "Texto aprovado:\n{{texto_base}}\nNome: {{nome}}\nÚltimas:\n{{ultimas_mensagens}}",
    agora: () => (typeof opcoes.agora === "function" ? opcoes.agora() : (opcoes.agora ?? new Date("2026-11-21T13:00:00Z"))),
    orcamentoMs: opcoes.orcamentoMs,
    log: (evento, dados) => logs.push({ evento, dados }),
  };
  const chamadasDe = (funcao: FuncaoAgente) => chamadas.filter((c) => c.funcao === funcao);
  const motivos = () => logs.filter((l) => l.evento === "followup_nao_saiu" || l.evento === "agenda_nao_saiu").map((l) => l.dados?.motivo);
  return { deps, chamadas, chamadasDe, motivos, logs, gerarTexto, enviar, enviarModelo, executar, sincronizarSessoes, buscarTranscricoesGoogle };
}

describe("follow-up da cadência", () => {
  it("gera o texto, confere o freio, envia sem gravar a mensagem duas vezes e fecha o item", async () => {
    const t = criarDeps({ banco: { followups_devidos: () => devidos([itemFollowup()]) } });
    const resumo = await processarFollowups(t.deps);

    expect(resumo).toMatchObject({ devidos: 1, enviados: 1, naoEnviados: 0, erros: 0 });
    expect(t.gerarTexto).toHaveBeenCalledTimes(1);
    expect(t.gerarTexto.mock.calls[0]![0]).toContain(TEXTO_BASE);
    expect(t.chamadasDe("pode_enviar")[0]!.args).toEqual(["c1", "conteudo", null]);
    expect(t.enviar).toHaveBeenCalledTimes(1);
    expect(t.enviar.mock.calls[0]![0]).toMatchObject({
      conversaId: "c1",
      jid: JID,
      tipo: "conteudo",
      texto: TEXTO_GERADO,
      registrarMensagem: false,
    });
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", TEXTO_GERADO, true, null]);
    expect(t.chamadasDe("sincronizar_memoria")[0]!.args).toEqual(["c1", "followup", TEXTO_GERADO]);
    // pode_enviar antes de enviar, registro depois
    const ordem = t.chamadas.map((c) => c.funcao);
    expect(ordem.indexOf("pode_enviar")).toBeLessThan(ordem.indexOf("registrar_followup"));
  });

  it("[SILENCIO] não envia e fecha o item como não saiu", async () => {
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup()]) },
      gerar: async () => ({ texto: "[SILENCIO]" }),
    });
    const resumo = await processarFollowups(t.deps);

    expect(resumo).toMatchObject({ enviados: 0, naoEnviados: 1 });
    expect(t.motivos()).toEqual(["silencio"]);
    expect(t.enviar).not.toHaveBeenCalled();
    expect(t.chamadasDe("pode_enviar")).toHaveLength(0);
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
    expect(t.chamadasDe("sincronizar_memoria")).toHaveLength(0);
  });

  it.each([
    ["recusa do modelo", { texto: null, motivo: "recusa" }],
    ["falha da geração", { texto: null, motivo: "geracao_falhou" }],
  ])("%s: nada sai, o item fecha e a conversa não é transferida", async (_nome, geracao) => {
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup()]) },
      gerar: async () => geracao,
    });
    await processarFollowups(t.deps);
    expect(t.motivos()).toEqual([geracao.motivo]);
    expect(t.enviar).not.toHaveBeenCalled();
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
    expect(t.chamadasDe("registrar_handoff")).toHaveLength(0);
  });

  it.each(["fora_da_janela", "conteudo_ja_enviado_hoje", "pausado"])(
    "o freio recusa na hora do envio (%s): nada sai e o item fecha como não saiu",
    async (motivo) => {
      const t = criarDeps({
        banco: { followups_devidos: () => devidos([itemFollowup()]), pode_enviar: () => ({ ok: true, pode: false, motivo }) },
      });
      const resumo = await processarFollowups(t.deps);
      expect(resumo.enviados).toBe(0);
      expect(t.motivos()).toEqual([motivo]);
      expect(t.enviar).not.toHaveBeenCalled();
      expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
    },
  );

  it("falha do banco ao reconsultar o freio nunca libera o envio", async () => {
    const t = criarDeps({
      banco: {
        followups_devidos: () => devidos([itemFollowup()]),
        pode_enviar: () => ({ ok: false, erro: "falhou" }),
      },
    });
    await processarFollowups(t.deps);
    expect(t.enviar).not.toHaveBeenCalled();
  });

  it("fora da janela de 24 horas sai só o modelo aprovado pela Cloud API, sem modelo de linguagem", async () => {
    const t = criarDeps({
      banco: {
        followups_devidos: () => devidos([itemFollowup()]),
        janela_followup: () => ({
          ok: true,
          dentro_janela: false,
          telefone: "5511900000001",
          modelo: { nome: "kz_retorno_apresentacao", idioma: "pt_BR", texto: "Oi, Carla 😊 Conseguiu ver a apresentação com calma?", parametros: ["Carla"] },
        }),
      },
    });
    const resumo = await processarFollowups(t.deps);

    expect(resumo.enviados).toBe(1);
    expect(t.gerarTexto).not.toHaveBeenCalled();
    expect(t.enviar).not.toHaveBeenCalled();
    expect(t.enviarModelo).toHaveBeenCalledWith({
      conversaId: "c1",
      telefone: "5511900000001",
      nome: "kz_retorno_apresentacao",
      idioma: "pt_BR",
      texto: "Oi, Carla 😊 Conseguiu ver a apresentação com calma?",
      parametros: ["Carla"],
    });
    // o wamid vai para o banco achar a mensagem no webhook de status
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", "Oi, Carla 😊 Conseguiu ver a apresentação com calma?", true, "wamid.X"]);
  });

  it("fora da janela e sem modelo aprovado nada sai, nunca texto livre", async () => {
    const t = criarDeps({
      banco: {
        followups_devidos: () => devidos([itemFollowup()]),
        janela_followup: () => ({ ok: true, dentro_janela: false, telefone: "5511900000001", modelo: null, motivo: "sem_modelo_aprovado" }),
      },
    });
    const resumo = await processarFollowups(t.deps);
    expect(resumo).toMatchObject({ enviados: 0, naoEnviados: 1 });
    expect(t.gerarTexto).not.toHaveBeenCalled();
    expect(t.enviar).not.toHaveBeenCalled();
    expect(t.enviarModelo).not.toHaveBeenCalled();
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
  });

  it("nunca passa de quatro toques: etapa acima do limite não envia e o item fecha", async () => {
    const t = criarDeps({ banco: { followups_devidos: () => devidos([itemFollowup({ etapa: 5, etapas_total: 5 })]) } });
    const resumo = await processarFollowups(t.deps);
    expect(resumo.enviados).toBe(0);
    expect(t.motivos()).toEqual(["acima_do_limite_de_toques"]);
    expect(t.gerarTexto).not.toHaveBeenCalled();
    expect(t.enviar).not.toHaveBeenCalled();
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
  });

  it("o quarto toque ainda sai (limite é acima de quatro)", async () => {
    const t = criarDeps({ banco: { followups_devidos: () => devidos([itemFollowup({ etapa: 4 })]) } });
    expect((await processarFollowups(t.deps)).enviados).toBe(1);
  });

  it("nunca dois toques para a mesma conversa na mesma rodada", async () => {
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup(), itemFollowup({ execucao_id: "e2", etapa: 2 })]) },
    });
    const resumo = await processarFollowups(t.deps);
    expect(resumo).toMatchObject({ devidos: 2, enviados: 1, naoEnviados: 1 });
    expect(t.motivos()).toEqual(["uma_por_conversa_na_rodada"]);
    expect(t.enviar).toHaveBeenCalledTimes(1);
    expect(t.chamadasDe("registrar_followup").map((c) => c.args)).toEqual([
      ["e1", TEXTO_GERADO, true, null],
      ["e2", null, false, null],
    ]);
  });

  it("falha no envio fecha o item como não saiu e continua com os outros", async () => {
    let n = 0;
    const t = criarDeps({
      banco: {
        followups_devidos: () => devidos([itemFollowup(), itemFollowup({ execucao_id: "e2", conversa_id: "c2" })]),
      },
      enviar: async () => {
        n += 1;
        if (n === 1) throw new Error("uazapi fora do ar");
        return [{ ok: true, messageId: "m2" }];
      },
    });
    const resumo = await processarFollowups(t.deps);
    expect(resumo).toMatchObject({ devidos: 2, enviados: 1, naoEnviados: 1, erros: 1 });
    expect(t.chamadasDe("registrar_followup").map((c) => c.args)).toEqual([
      ["e1", null, false, null],
      ["e2", TEXTO_GERADO, true, null],
    ]);
  });

  it("envio que o núcleo devolve como falha não conta como enviado", async () => {
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup()]) },
      enviar: async () => [{ ok: false, erro: "uazapi" }],
    });
    const resumo = await processarFollowups(t.deps);
    expect(resumo.enviados).toBe(0);
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
    expect(t.chamadasDe("sincronizar_memoria")).toHaveLength(0);
  });

  it("banco fora do ar na lista: nada acontece e nada quebra", async () => {
    const t = criarDeps({
      banco: {
        followups_devidos: () => {
          throw new Error("sem conexão");
        },
      },
    });
    const resumo = await processarFollowups(t.deps);
    expect(resumo).toMatchObject({ devidos: 0, erros: 1 });
  });

  describe("prova social do D+3", () => {
    const DEPOIMENTO = "Texto de teste de uma cliente fictícia.";
    const prova = (sobre: Record<string, unknown> = {}) =>
      itemFollowup({
        etapa: 2,
        chave_texto: "cadencia_a_d3_prova_social",
        prova_social: true,
        depoimento: DEPOIMENTO,
        texto_base: `Carla, compartilho o que uma mãe atendida nos escreveu: "${DEPOIMENTO}" Se quiser, a Edilaine explica na reunião.`,
        ...sobre,
      });

    it("com depoimento aprovado o texto leva o depoimento exato e sai", async () => {
      const t = criarDeps({
        banco: { followups_devidos: () => devidos([prova()]) },
        gerar: async () => ({ texto: `Carla, uma mãe atendida nos escreveu: "${DEPOIMENTO}" A Edilaine explica o resto na reunião.` }),
      });
      expect((await processarFollowups(t.deps)).enviados).toBe(1);
    });

    it("o modelo mexeu no depoimento: não sai", async () => {
      const t = criarDeps({
        banco: { followups_devidos: () => devidos([prova()]) },
        gerar: async () => ({ texto: "Carla, uma mãe atendida adorou o atendimento. A Edilaine explica o resto na reunião." }),
      });
      const resumo = await processarFollowups(t.deps);
      expect(resumo.enviados).toBe(0);
      expect(t.motivos()).toEqual(["depoimento_alterado"]);
      expect(t.enviar).not.toHaveBeenCalled();
    });

    it("sem depoimento aprovado não sai prova social, mesmo que o banco mande o item", async () => {
      const t = criarDeps({
        banco: { followups_devidos: () => devidos([prova({ depoimento: null })]) },
        gerar: async () => ({ texto: "Carla, uma mãe atendida nos escreveu que foi tudo muito bom. A Edilaine explica na reunião." }),
      });
      const resumo = await processarFollowups(t.deps);
      expect(resumo.enviados).toBe(0);
      expect(t.motivos()).toEqual(["prova_social_sem_depoimento"]);
      expect(t.enviar).not.toHaveBeenCalled();
      expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
    });

    it("sem prova social (lista vazia) o D+3 é a reunião e sai normalmente", async () => {
      const t = criarDeps({
        banco: {
          followups_devidos: () =>
            devidos([
              itemFollowup({
                etapa: 2,
                chave_texto: "followup_d3",
                motivo: "oferecer_reuniao",
                texto_base: "Oi, Carla! A Edilaine faz uma reunião online de 30 minutos, sem compromisso.",
              }),
            ]),
        },
        gerar: async () => ({ texto: "Oi, Carla! A Edilaine faz uma reunião online de 30 minutos, sem compromisso, se quiser." }),
      });
      expect((await processarFollowups(t.deps)).enviados).toBe(1);
    });
  });

  it("a disponibilidade do D+7 nunca cita número de vagas", async () => {
    const item = itemFollowup({ etapa: 3, chave_texto: "cadencia_a_d7", motivo: "disponibilidade" });
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([item]) },
      gerar: async () => ({ texto: "Oi, Carla! A agenda de dezembro está andando e restam 2 vagas. Quer que eu veja com a Edilaine?" }),
    });
    const resumo = await processarFollowups(t.deps);
    expect(resumo.enviados).toBe(0);
    expect(t.motivos()).toEqual(["cita_numero_de_vagas"]);
    expect(t.enviar).not.toHaveBeenCalled();
  });

  it("fora do D+7, 'abriu uma vaga na quinta às 19h' não reprova (a regra é só da disponibilidade)", () => {
    const frase = "Oi, Carla! A Edilaine abriu uma vaga na quinta às 19h para uma conversa com vocês. Fica bom?";
    expect(conferirTextoProativo(frase, { chave_texto: "opcoes_vencidas" }, LISTAS)).toBeNull();
    expect(conferirTextoProativo(frase, {}, LISTAS)).toBeNull();
    expect(conferirTextoProativo(frase, { chave_texto: "cadencia_a_d7" }, LISTAS)).toBe("cita_numero_de_vagas");
  });

  it("no D+7 a lista de termos vem do banco: 'uma vaga' reprova, sem a lista só o dígito", async () => {
    const item = itemFollowup({ etapa: 3, chave_texto: "cadencia_a_d7_sem_dpp", motivo: "disponibilidade" });
    const gerar = async () => ({ texto: "Oi, Carla! A Edilaine ainda tem uma vaga para a sua data. Quer que eu veja com ela?" });
    const t = criarDeps({ banco: { followups_devidos: () => devidos([item]) }, gerar });
    expect((await processarFollowups(t.deps)).enviados).toBe(0);
    expect(t.motivos()).toEqual(["cita_numero_de_vagas"]);
    const semLista = criarDeps({
      banco: { followups_devidos: () => devidos([item], { validador: { listas: { ...LISTAS, termos_quantidade_vagas: undefined } } }) },
      gerar,
    });
    expect((await processarFollowups(semLista.deps)).enviados).toBe(1);
  });

  it("a mensagem não pode ser 'aguardo seu contato'", async () => {
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup({ etapa: 4 })]) },
      gerar: async () => ({ texto: "Oi, Carla! Fico no aguardo, aguardo seu contato quando fizer sentido." }),
    });
    expect((await processarFollowups(t.deps)).enviados).toBe(0);
    expect(t.motivos()).toEqual(["validador"]);
  });

  it("depois do encerramento (D+14) registra a data de retorno de longo prazo", async () => {
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup({ etapa: 4, chave_texto: "cadencia_a_d14", retorno_semanas: 26 })]) },
    });
    await processarFollowups(t.deps);
    expect(t.chamadasDe("registrar_marco")[0]!.args).toEqual(["c1", "proximo_contato", "26 semanas"]);
    // se o toque não sai, não há retorno marcado
    const t2 = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup({ etapa: 4, retorno_semanas: 26 })]) },
      gerar: async () => ({ texto: "[SILENCIO]" }),
    });
    await processarFollowups(t2.deps);
    expect(t2.chamadasDe("registrar_marco")).toHaveLength(0);
  });

  it("retorno de longo prazo recusado pelo banco (sem DPP ou data no passado) vai para o log, sem quebrar", async () => {
    const t = criarDeps({
      banco: {
        followups_devidos: () => devidos([itemFollowup({ etapa: 4, chave_texto: "cadencia_a_d14", retorno_semanas: 26 })]),
        registrar_marco: () => ({ ok: false, erro: "data_no_passado" }),
      },
    });
    const resumo = await processarFollowups(t.deps);
    expect(resumo.enviados).toBe(1);
    expect(resumo.erros).toBe(0);
    expect(t.logs.find((l) => l.evento === "followup_retorno_sem_data")?.dados).toEqual({ conversa_id: "c1", motivo: "data_no_passado" });
  });

  describe("orçamento de tempo da rodada", () => {
    it("passado o orçamento nenhum item novo começa: o resto fica reservado para a expiração do banco", async () => {
      let relogio = Date.parse("2026-11-21T13:00:00Z");
      const itens = ["1", "2", "3", "4"].map((n) => itemFollowup({ execucao_id: `e${n}`, conversa_id: `c${n}` }));
      const t = criarDeps({
        banco: { followups_devidos: () => devidos(itens) },
        // cada chamada ao Claude custa 100 s no relógio do teste
        gerar: async () => {
          relogio += 100_000;
          return { texto: TEXTO_GERADO };
        },
        agora: () => new Date(relogio),
        orcamentoMs: 150_000,
      });
      const resumo = await processarFollowups(t.deps);
      expect(resumo).toMatchObject({ devidos: 4, enviados: 2, adiados: 2 });
      expect(t.gerarTexto).toHaveBeenCalledTimes(2);
      // os adiados não são fechados: fechar gastaria uma tentativa que eles não tiveram
      expect(t.chamadasDe("registrar_followup").map((c) => c.args[0])).toEqual(["e1", "e2"]);
      expect(t.logs.some((l) => l.evento === "followup_orcamento_esgotado" && l.dados?.adiados === 2)).toBe(true);
    });
  });

  describe("retomada das opções de horário vencidas", () => {
    const opcoes = (extra: Partial<RespostaAgenda>): RespostaAgenda => ({
      origem: "agenda_isadora",
      estado: "opcoes",
      opcoes: [{ texto: "quinta, 26/11, às 10h" }, { texto: "sexta, 27/11, às 15h" }],
      ...extra,
    });
    const item = itemFollowup({
      etapa: 1,
      chave_texto: "opcoes_vencidas",
      precisa_agenda: true,
      texto_base: "Oi, Carla! Conferi a agenda agora e hoje a Edilaine tem {opcao_1} ou {opcao_2}. Algum fica bom?",
    });

    it("consulta a agenda agora e só envia com as opções que ela devolveu", async () => {
      const t = criarDeps({
        banco: { followups_devidos: () => devidos([item]) },
        agenda: () => opcoes({}),
        gerar: async () => ({ texto: "Oi, Carla! Conferi a agenda agora: a Edilaine tem quinta, 26/11, às 10h ou sexta, 27/11, às 15h. Algum fica bom?" }),
      });
      expect((await processarFollowups(t.deps)).enviados).toBe(1);
      expect(t.executar).toHaveBeenCalledWith({ operacao: "consultar", modo: "sugerir", conversa_id: "c1" });
      expect(t.gerarTexto.mock.calls[0]![0]).toContain("quinta, 26/11, às 10h");
    });

    it("sem opção consultada agora o retorno não sai", async () => {
      const t = criarDeps({
        banco: { followups_devidos: () => devidos([item]) },
        agenda: () => ({ origem: "agenda_isadora", estado: "indisponivel" }),
      });
      const resumo = await processarFollowups(t.deps);
      expect(resumo.enviados).toBe(0);
      expect(t.gerarTexto).not.toHaveBeenCalled();
      expect(t.enviar).not.toHaveBeenCalled();
    });

    it("horário que a agenda não devolveu agora reprova o texto do modelo", async () => {
      const t = criarDeps({
        banco: { followups_devidos: () => devidos([item]) },
        agenda: () => opcoes({}),
        gerar: async () => ({ texto: "Oi, Carla! A Edilaine tem quarta, 25/11, às 19h. Fica bom?" }),
      });
      expect((await processarFollowups(t.deps)).enviados).toBe(0);
    });
  });
});

describe("envios da agenda", () => {
  const lembrete = {
    tipo: "lembrete",
    execucao_id: "x1",
    sessao_id: "s1",
    conversa_id: "c1",
    wa_jid: JID,
    nome: "Carla",
    texto_base: "Oi, Carla! Amanhã, às 10h, é a sua reunião com a Edilaine. O link é este: https://meet.example.invalid/abc",
    texto_modelo: "Oi, {nome}! Amanhã, às {hora}, é a sua reunião com a Edilaine. O link é este: {link}",
    link: "https://meet.example.invalid/abc",
    hora: "10h",
  };
  const MENSAGEM_LEMBRETE = "Oi, Carla! Amanhã, às 10h, a sua reunião com a Edilaine. O link é este: https://meet.example.invalid/abc";
  const agendaOk = (): RespostaAgenda => ({
    origem: "agenda_isadora",
    estado: "evento_ok",
    texto: "quinta, 26/11, às 10h",
    link: "https://meet.example.invalid/abc",
  });

  it("o lembrete só sai com o evento conferido no calendário agora", async () => {
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([lembrete]) },
      agenda: agendaOk,
      gerar: async () => ({ texto: MENSAGEM_LEMBRETE }),
    });
    const resumo = await processarEnviosAgenda(t.deps);

    expect(resumo.enviados).toBe(1);
    expect(t.executar).toHaveBeenCalledWith(expect.objectContaining({ operacao: "conferir_evento", conversa_id: "c1" }));
    expect(t.chamadasDe("pode_enviar")[0]!.args).toEqual(["c1", "operacional", null]);
    expect(t.enviar.mock.calls[0]![0]).toMatchObject({ tipo: "operacional", registrarMensagem: false });
    expect(t.chamadasDe("registrar_lembrete")[0]!.args).toEqual(["s1", true, MENSAGEM_LEMBRETE]);
    expect(t.chamadasDe("sincronizar_memoria")[0]!.args).toEqual(["c1", "followup", MENSAGEM_LEMBRETE]);
  });

  it.each([
    ["Google fora do ar", { origem: "agenda_isadora", estado: "indisponivel" } as RespostaAgenda, "lembrete"],
    ["evento apagado do calendário", { origem: "agenda_isadora", estado: "evento_apagado" } as RespostaAgenda, null],
  ])("%s: o lembrete não sai", async (_nome, resposta, registro) => {
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([lembrete]) },
      agenda: () => resposta,
    });
    const resumo = await processarEnviosAgenda(t.deps);
    expect(resumo.enviados).toBe(0);
    expect(t.gerarTexto).not.toHaveBeenCalled();
    expect(t.enviar).not.toHaveBeenCalled();
    if (registro === "lembrete") {
      // volta uma vez na próxima rodada; na segunda vira tarefa do comercial
      expect(t.chamadasDe("registrar_lembrete")[0]!.args).toEqual(["s1", false, null]);
    } else {
      expect(t.chamadasDe("registrar_lembrete")).toHaveLength(0);
    }
  });

  it("o link do lembrete tem de ser o do evento conferido", async () => {
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([lembrete]) },
      agenda: agendaOk,
      gerar: async () => ({ texto: "Oi, Carla! Amanhã, às 10h, a reunião. O link é este: https://outro.example.invalid/zzz" }),
    });
    expect((await processarEnviosAgenda(t.deps)).enviados).toBe(0);
  });

  it("falta: escreve uma vez, sem consultar o Google, e fecha pelo registrar_followup", async () => {
    const falta = {
      tipo: "falta",
      execucao_id: "x2",
      conversa_id: "c1",
      wa_jid: JID,
      nome: "Carla",
      texto_base: "Imagino que tenha surgido algum imprevisto, acontece. Quer que eu veja um novo horário com a Edilaine?",
    };
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([falta]) },
      gerar: async () => ({ texto: "Imagino que tenha surgido um imprevisto, acontece. Quer que eu veja um novo horário com a Edilaine?" }),
    });
    expect((await processarEnviosAgenda(t.deps)).enviados).toBe(1);
    expect(t.executar).not.toHaveBeenCalled();
    expect(t.chamadasDe("pode_enviar")[0]!.args).toEqual(["c1", "conteudo", null]);
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual([
      "x2",
      "Imagino que tenha surgido um imprevisto, acontece. Quer que eu veja um novo horário com a Edilaine?",
      true,
      null,
    ]);
  });

  it("devolutiva de consulta: conta o fato da equipe e fecha a consulta como devolvida", async () => {
    const devolutiva = {
      tipo: "devolutiva",
      consulta_id: "k1",
      conversa_id: "c1",
      wa_jid: JID,
      nome: "Carla",
      resposta: "Atendemos o bairro da família.",
    };
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([devolutiva]) },
      gerar: async () => ({ texto: "Carla, a equipe confirmou que atendemos o seu bairro." }),
    });
    expect((await processarEnviosAgenda(t.deps)).enviados).toBe(1);
    expect(t.gerarTexto.mock.calls[0]![0]).toContain("Fato confirmado pela equipe: Atendemos o bairro da família.");
    expect(t.chamadasDe("fechar_consulta")[0]!.args).toEqual(["k1", "devolvida", "Carla, a equipe confirmou que atendemos o seu bairro."]);
  });

  it("[SILENCIO] na agenda não envia e a consulta continua aberta", async () => {
    const devolutiva = { tipo: "devolutiva", consulta_id: "k1", conversa_id: "c1", wa_jid: JID, nome: "Carla", resposta: "Atendemos." };
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([devolutiva]) },
      gerar: async () => ({ texto: "[SILENCIO]" }),
    });
    const resumo = await processarEnviosAgenda(t.deps);
    expect(resumo.enviados).toBe(0);
    expect(t.enviar).not.toHaveBeenCalled();
    expect(t.chamadasDe("fechar_consulta")).toHaveLength(0);
  });

  it("exceção no meio do lembrete fecha o item como não saiu", async () => {
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([lembrete]) },
      agenda: () => {
        throw new Error("google");
      },
    });
    const resumo = await processarEnviosAgenda(t.deps);
    expect(resumo).toMatchObject({ enviados: 0, erros: 1 });
    expect(t.chamadasDe("registrar_lembrete")[0]!.args).toEqual(["s1", false, null]);
  });
});

describe("revisão de segurança: marco de envio antes de cada mensagem proativa", () => {
  const devolutiva = { tipo: "devolutiva", consulta_id: "k1", conversa_id: "c1", wa_jid: JID, nome: "Carla", resposta: "Atendemos o bairro da família." };
  const falta = { tipo: "falta", execucao_id: "x2", conversa_id: "c1", wa_jid: JID, nome: "Carla", texto_base: "Imagino que tenha surgido algum imprevisto, acontece. Quer que eu veja um novo horário com a Edilaine?" };
  const textoFalta = "Imagino que tenha surgido um imprevisto, acontece. Quer que eu veja um novo horário com a Edilaine?";

  it("cadência: o marco é gravado antes do envio", async () => {
    let marcadoAntes = false;
    const t = criarDeps({
      banco: { followups_devidos: () => devidos([itemFollowup()]) },
      enviar: async () => {
        marcadoAntes = t.chamadasDe("marcar_envio_proativo").length === 1;
        return [{ ok: true, messageId: "m1" }];
      },
    });
    await processarFollowups(t.deps);
    expect(marcadoAntes).toBe(true);
    expect(t.chamadasDe("marcar_envio_proativo")[0]!.args).toEqual(["e1", null, true]);
  });

  it.each([
    ["o banco recusou o marco", () => ({ ok: false })],
    ["o banco caiu", () => { throw new Error("banco"); }],
  ])("cadência: %s, então nada é enviado e o item fecha como não saiu", async (_nome, marcar) => {
    const t = criarDeps({ banco: { followups_devidos: () => devidos([itemFollowup()]), marcar_envio_proativo: marcar } });
    const resumo = await processarFollowups(t.deps);
    expect(t.enviar).not.toHaveBeenCalled();
    expect(t.enviarModelo).not.toHaveBeenCalled();
    expect(resumo).toMatchObject({ enviados: 0, naoEnviados: 1 });
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["e1", null, false, null]);
    expect(t.motivos()).toEqual(["marco_de_envio_falhou"]);
  });

  it("fora da janela (modelo da Meta): o marco também vem antes", async () => {
    const t = criarDeps({
      banco: {
        followups_devidos: () => devidos([itemFollowup()]),
        janela_followup: () => ({
          ok: true,
          dentro_janela: false,
          telefone: "5511900000001",
          modelo: { nome: "kz_retorno_apresentacao", idioma: "pt_BR", texto: "Oi, Carla 😊 Conseguiu ver a apresentação com calma?", parametros: ["Carla"] },
        }),
        marcar_envio_proativo: () => ({ ok: false }),
      },
    });
    await processarFollowups(t.deps);
    expect(t.chamadasDe("marcar_envio_proativo")).toHaveLength(1);
    expect(t.enviarModelo).not.toHaveBeenCalled();
  });

  it("agenda: falta marca a execução e devolutiva marca a consulta, antes do envio", async () => {
    const vistos: unknown[][] = [];
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([falta, devolutiva]) },
      gerar: async (prompt) => ({ texto: prompt.includes("Fato confirmado") ? "Carla, a equipe confirmou que atendemos o seu bairro." : textoFalta }),
      enviar: async () => {
        vistos.push(t.chamadasDe("marcar_envio_proativo").at(-1)!.args);
        return [{ ok: true, messageId: "m1" }];
      },
    });
    const resumo = await processarEnviosAgenda(t.deps);
    expect(resumo.enviados).toBe(2);
    expect(vistos).toEqual([["x2", null, true], [null, "k1", true]]);
  });

  it("agenda: sem o marco gravado nada é enviado", async () => {
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([falta]), marcar_envio_proativo: () => ({ ok: false }) },
      gerar: async () => ({ texto: textoFalta }),
    });
    const resumo = await processarEnviosAgenda(t.deps);
    expect(t.enviar).not.toHaveBeenCalled();
    expect(resumo.enviados).toBe(0);
    expect(t.chamadasDe("registrar_followup")[0]!.args).toEqual(["x2", null, false, null]);
  });

  it("agenda: devolutiva cujo envio não saiu desfaz o marco, para o banco servir de novo", async () => {
    const t = criarDeps({
      banco: { proativos_agenda_devidos: () => devidos([devolutiva]) },
      gerar: async () => ({ texto: "Carla, a equipe confirmou que atendemos o seu bairro." }),
      enviar: async () => [{ ok: false, erro: "uazapi_http_503" }],
    });
    const resumo = await processarEnviosAgenda(t.deps);
    expect(resumo.enviados).toBe(0);
    expect(t.chamadasDe("marcar_envio_proativo").map((c) => c.args)).toEqual([[null, "k1", true], [null, "k1", false]]);
    expect(t.chamadasDe("fechar_consulta")).toHaveLength(0);
  });
});

describe("tarefas do pg_cron", () => {
  it("followup roda só a cadência", async () => {
    const t = criarDeps({ banco: { followups_devidos: () => devidos([]) } });
    const r = await executarProativos(t.deps, "followup");
    expect(r.tarefa).toBe("followup");
    expect(t.sincronizarSessoes).not.toHaveBeenCalled();
    expect(t.chamadasDe("proativos_agenda_devidos")).toHaveLength(0);
    expect(t.chamadasDe("leads_site_devidos")).toHaveLength(0);
  });

  it("lead_site roda só a primeira mensagem do lead do site (0167, a cada 5 minutos)", async () => {
    const t = criarDeps({ banco: { leads_site_devidos: () => ({ ok: true, itens: [] }) } });
    const r = await executarProativos(t.deps, "lead_site");
    expect(r).toMatchObject({ tarefa: "lead_site", falhas: [] });
    expect(t.chamadasDe("leads_site_devidos")).toHaveLength(1);
    expect(t.chamadasDe("followups_devidos")).toHaveLength(0);
    expect(t.sincronizarSessoes).not.toHaveBeenCalled();
  });

  it("agenda sincroniza as sessões antes de enviar o que é da agenda", async () => {
    const ordem: string[] = [];
    const t = criarDeps({ banco: { proativos_agenda_devidos: () => (ordem.push("envios"), devidos([])) } });
    t.sincronizarSessoes.mockImplementation(async () => {
      ordem.push("sincronizar");
      return { ok: true, processadas: 2 };
    });
    const r = await executarProativos(t.deps, "agenda");
    expect(ordem).toEqual(["sincronizar", "envios"]);
    expect(r).toMatchObject({ processadas: 2, falhas: [] });
  });

  it("falha da sincronização não impede os envios e aparece nas falhas", async () => {
    const t = criarDeps({ banco: { proativos_agenda_devidos: () => devidos([]) } });
    t.sincronizarSessoes.mockImplementation(async () => {
      throw new Error("google");
    });
    const r = await executarProativos(t.deps, "agenda");
    expect(r.falhas).toEqual(["sincronizacao"]);
    expect(t.chamadasDe("proativos_agenda_devidos")).toHaveLength(1);
  });

  it("transcricao chama só a busca do Meet", async () => {
    const t = criarDeps();
    const r = await executarProativos(t.deps, "transcricao");
    expect(t.buscarTranscricoesGoogle).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ tarefa: "transcricao", processadas: 1, falhas: [] });
    expect(t.chamadas).toHaveLength(0);
  });
});
