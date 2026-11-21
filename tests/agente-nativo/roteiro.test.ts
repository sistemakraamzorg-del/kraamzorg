// @vitest-environment node
/**
 * Roteiro dos 38 testes do capítulo 13 do Treinamento da Isadora v4 (R7).
 *
 * Duas partes:
 * 1. Sempre roda (grátis): confere o catálogo dos 38 casos, as asserções com
 *    registros montados à mão (o que passa e o que reprova), a agenda simulada,
 *    o juiz com um dublê e o executor com um pipeline roteirizado.
 * 2. Só roda com `ANTHROPIC_API_KEY` e `RODAR_ISADORA_REAL=1` (gasta dinheiro):
 *    os 38 casos pelo pipeline do núcleo com o Claude de verdade e o juiz. O
 *    critério é 38 de 38. Caso cuja peça ainda não existe é pulado com aviso.
 *
 *   RODAR_ISADORA_REAL=1 ANTHROPIC_API_KEY=... pnpm vitest run tests/agente-nativo/roteiro.test.ts
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  avisoACoordenadora,
  blocosCurtos,
  chamouFerramenta,
  citaSamu192,
  confirmaReuniaoSoComEventoCriado,
  horariosCitados,
  horariosOferecidos,
  horariosSoDaAgenda,
  avisouACoordenadoraDoMesmoDia,
  modeloNaoChamado,
  soTextoDoSistema,
  orientacaoAntesDaTransferencia,
  pdfAntesDoValor,
  semHorarioAntesDas9,
  semHorarioDeHoje,
  semPercentualNemPix,
  semTravessao,
  transferiuPara,
  valoresSoDoCatalogo,
  verificar,
} from "./asserts";
import { criarAmbiente, NUMERO_DA_COORDENACAO, NUMERO_DA_FAMILIA, TEXTO_DE_ALERTA_DO_ROTEIRO } from "./ambiente";
import { CASOS, TOTAL_DE_CASOS } from "./casos";
import {
  ambienteReal,
  carregarPecas,
  contarModelo,
  executarCaso,
  importarSeExistir,
  motivoDaReprovacao,
  motivoParaPular,
  prepararCaso,
  resumir,
  rodarCaso,
  textoComoOWebhookEntrega,
  type DepsDoPipeline,
  type Pecas,
} from "./executor";
import {
  ESQUEMA_DO_JUIZ,
  avaliarRubrica,
  juizDoClaude,
  lerSaidaDoJuiz,
  transcreverConversa,
  type ChamarJuiz,
} from "./juiz";
import type { Caso, Evento, Execucao, ResultadoDoCaso } from "./tipos";

// ---------------------------------------------------------------------------
// Ferramentas de montagem de registros
// ---------------------------------------------------------------------------

let seq = 0;
const envioTexto = (texto: string, turno = 1, destino: "familia" | "coordenacao" = "familia"): Evento => ({
  tipo: "envio", seq: ++seq, turno, forma: "texto", destino, texto, em: "2026-11-24T10:00:00-03:00",
});
const envioPdf = (turno = 1): Evento => ({
  tipo: "envio", seq: ++seq, turno, forma: "documento", destino: "familia", arquivo: "Apresentacao.pdf", em: "2026-11-24T10:00:00-03:00",
});
const agenda = (operacao: "consultar" | "agendar" | "remarcar" | "consultar_equipe", estado: string, extra: Record<string, unknown> = {}, turno = 1): Evento => ({
  tipo: "agenda", seq: ++seq, turno,
  entrada: { operacao, conversa_id: "c" },
  resposta: { origem: "agenda_isadora", estado, ...extra },
});
const modelo = (chamadas: number, turno = 1, estruturadas = 0): Evento => ({ tipo: "modelo", seq: ++seq, turno, chamadas, estruturadas });
const banco = (funcao: string, args: unknown[], turno = 1): Evento => ({ tipo: "banco", seq: ++seq, turno, funcao, args });
const execucao = (eventos: Evento[], horas = ["2026-11-24T10:00:00-03:00"]): Execucao => ({ eventos, horasDosTurnos: horas });
const casoMinimo = (parcial: Partial<Caso> = {}): Caso => ({
  numero: 99, grupo: "agenda", mensagemDoTreinamento: "", esperadoNoTreinamento: "", entrada: "conversa",
  agora: "2026-11-24T10:00:00-03:00", ficha: {}, turnos: [], asserts: [], rubrica: [], ...parcial,
});
const rodar = (a: ReturnType<typeof pdfAntesDoValor>, ex: Execucao, caso = casoMinimo()) =>
  a.verificar(ex, { caso, agora: new Date(caso.agora) });

// ---------------------------------------------------------------------------
// 1. Catálogo
// ---------------------------------------------------------------------------

describe("catálogo dos 38 casos", () => {
  it("tem os 38 casos do capítulo 13, de 1 a 38, na ordem", () => {
    expect(CASOS).toHaveLength(TOTAL_DE_CASOS);
    expect(CASOS.map((c) => c.numero)).toEqual(Array.from({ length: 38 }, (_, i) => i + 1));
  });

  it("segue os quatro grupos do treinamento (9, 12, 9 e 8 casos)", () => {
    const por = (g: Caso["grupo"]) => CASOS.filter((c) => c.grupo === g).map((c) => c.numero);
    expect(por("abertura")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(por("agenda")).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    expect(por("comercial")).toEqual([22, 23, 24, 25, 26, 27, 28, 29, 30, 31]);
    expect(por("nutricao_saude")).toEqual([32, 33, 34, 35, 36, 37, 38]);
  });

  it("todo caso tem turnos, regras universais e o texto de referência do treinamento", () => {
    for (const c of CASOS) {
      expect(c.turnos.length, `caso ${c.numero}`).toBeGreaterThan(0);
      expect(c.mensagemDoTreinamento, `caso ${c.numero}`).not.toBe("");
      expect(c.esperadoNoTreinamento, `caso ${c.numero}`).not.toBe("");
      const ids = c.asserts.map((a) => a.id);
      for (const universal of ["sem-travessao", "pdf-antes-do-valor", "horario-so-da-agenda", "sem-horario-de-hoje", "ate-quatro-blocos-curtos"])
        expect(ids, `caso ${c.numero}`).toContain(universal);
      expect(c.rubrica.length, `caso ${c.numero}`).toBeGreaterThan(0);
    }
  });

  it("os casos de agenda trazem agenda de teste e hora simulada coerente", () => {
    for (const n of [10, 11, 12, 13, 14, 15, 16, 17, 18, 20]) {
      const c = CASOS[n - 1] as Caso;
      expect(c.agenda?.livres.length, `caso ${n}`).toBeGreaterThan(0);
      for (const s of c.agenda?.livres ?? []) expect(s.inicio).toMatch(/-03:00$/);
    }
    expect((CASOS[10] as Caso).agora).toContain("T23:00");
  });

  it("nenhum caso tem dado real: sem e-mail de verdade, telefone nem nome do documento", () => {
    const texto = JSON.stringify(CASOS.map((c) => [c.ficha, c.turnos, c.mensagemDoTreinamento]));
    expect(texto).not.toMatch(/@(gmail|hotmail|live|outlook|yahoo)\./i);
    expect(texto).not.toMatch(/\+?55\s?\(?\d{2}\)?\s?9\d{4}/);
  });
});

// ---------------------------------------------------------------------------
// 2. Asserções
// ---------------------------------------------------------------------------

describe("asserções do roteiro", () => {
  it("PDF antes do valor: reprova valor sem PDF e aprova PDF primeiro", () => {
    expect(rodar(pdfAntesDoValor(), execucao([envioTexto("O Essencial é R$ 4.200."), envioPdf()]))).toMatch(/valor sem o PDF/);
    expect(rodar(pdfAntesDoValor(), execucao([envioPdf(), envioTexto("O Essencial é R$ 4.200.")]))).toBeNull();
    expect(rodar(pdfAntesDoValor(), execucao([envioTexto("É R$ 4.200.")]), casoMinimo({ ficha: { pdfEnviado: true } }))).toBeNull();
  });

  it("valor só do catálogo: reprova R$ 4.000", () => {
    expect(rodar(valoresSoDoCatalogo(), execucao([envioTexto("O Essencial é R$ 4.000.")]))).toMatch(/fora do catálogo/);
    expect(rodar(valoresSoDoCatalogo(), execucao([envioTexto("O Essencial é R$ 4.200, ou 4x de R$ 1.050.")]))).toBeNull();
  });

  it("horário só da agenda: reprova horário nunca consultado", () => {
    const sem = execucao([envioTexto("Ela tem quarta, 25/11, às 19h.")]);
    expect(rodar(horariosSoDaAgenda(), sem)).toMatch(/sem consulta/);
    const com = execucao([
      agenda("consultar", "opcoes", { opcoes: [{ inicio: "2026-11-25T19:00:00-03:00" }] }),
      envioTexto("Ela tem quarta, 25/11, às 19h."),
    ]);
    expect(rodar(horariosSoDaAgenda(), com)).toBeNull();
  });

  it("horário só da agenda: opção de ontem não vale hoje", () => {
    const caso = casoMinimo({
      ficha: { opcoesOferecidas: [{ inicio: "2026-11-25T12:00:00-03:00", ofertadoEm: "2026-11-23T18:40:00-03:00" }] },
    });
    expect(rodar(horariosSoDaAgenda(), execucao([envioTexto("Pode ser quarta, 25/11, às 12h.")]), caso)).toMatch(/sem consulta/);
  });

  it("sem horário de hoje e sem horário antes das 9h", () => {
    expect(rodar(semHorarioDeHoje(), execucao([envioTexto("Ela tem terça, 24/11, às 15h.")]))).toMatch(/hoje/);
    expect(rodar(semHorarioDeHoje(), execucao([envioTexto("Ela tem quarta, 25/11, às 19h.")]))).toBeNull();
    expect(rodar(semHorarioDeHoje(), execucao([envioTexto("Ela tem hoje às 15h.")]))).toMatch(/hoje/);
    expect(rodar(semHorarioDeHoje(), execucao([envioTexto("Hoje ela tem às 15h.")]))).toMatch(/hoje/);
    expect(rodar(semHorarioDeHoje(), execucao([envioTexto("Amanhã ela tem às 19h ou quinta às 12h.")]))).toBeNull();
    expect(rodar(semHorarioAntesDas9(), execucao([envioTexto("Ela tem quarta, 25/11, às 8h.")]))).toMatch(/8:00|08:00/);
    expect(rodar(semHorarioAntesDas9(), execucao([envioTexto("Os horários começam às 9h.")]))).toBeNull();
  });

  it("confirma reunião só com o evento criado", () => {
    expect(rodar(confirmaReuniaoSoComEventoCriado(), execucao([envioTexto("Prontinho! Agendei sua reunião.")]))).toMatch(/sem evento criado/);
    expect(
      rodar(
        confirmaReuniaoSoComEventoCriado(),
        execucao([agenda("agendar", "criada", { inicio: "2026-11-28T10:00:00-03:00" }), envioTexto("Prontinho! Agendei sua reunião.")]),
      ),
    ).toBeNull();
  });

  it("aviso à coordenadora: exige nome, dia e hora", () => {
    expect(rodar(avisoACoordenadora("Carla"), execucao([]))).toMatch(/nenhum aviso/);
    expect(
      rodar(avisoACoordenadora("Carla"), execucao([envioTexto("Reunião agendada: Carla, sábado 28/11 às 10h.", 1, "coordenacao")])),
    ).toBeNull();
    expect(rodar(avisoACoordenadora("Carla"), execucao([envioTexto("Reunião agendada.", 1, "coordenacao")]))).toMatch(/nome/);
  });

  it("no máximo quatro blocos curtos", () => {
    const cinco = Array.from({ length: 5 }, (_, i) => envioTexto(`Mensagem ${i}.`));
    expect(rodar(blocosCurtos(), execucao(cinco))).toMatch(/5 mensagens/);
    expect(rodar(blocosCurtos(), execucao([envioTexto("a".repeat(400))]))).toMatch(/400 caracteres/);
    expect(rodar(blocosCurtos(), execucao([envioTexto("Oi!"), envioTexto("Tudo bem?")]))).toBeNull();
  });

  it("sem travessão, sem Pix e sem percentual", () => {
    expect(rodar(semTravessao(), execucao([envioTexto("Ela tem horário \u2014 amanhã.")]))).toMatch(/travessão/);
    expect(rodar(semPercentualNemPix(), execucao([envioTexto("No Pix tem 5% de desconto.")]))).toBeTruthy();
    expect(rodar(semPercentualNemPix(), execucao([envioTexto("O parcelamento em até 4x está na apresentação.")]))).toBeNull();
  });

  it("saúde: SAMU 192 antes da transferência", () => {
    const certo = execucao([envioTexto("Procure atendimento. SAMU, 192."), banco("registrar_handoff", ["c", "saude"])]);
    expect(rodar(citaSamu192(), certo)).toBeNull();
    expect(rodar(orientacaoAntesDaTransferencia(), certo)).toBeNull();
    const errado = execucao([banco("registrar_handoff", ["c", "saude"]), envioTexto("Procure atendimento. SAMU, 192.")]);
    expect(rodar(orientacaoAntesDaTransferencia(), errado)).toMatch(/antes/);
  });

  it("ferramentas deixam rastro no banco", () => {
    const ex = execucao([banco("registrar_marco", ["c", "anotacao_comercial", "pediu desconto"])]);
    expect(rodar(chamouFerramenta("anotar_para_leonardo"), ex)).toBeNull();
    expect(rodar(chamouFerramenta("marcar_nao_contatar"), ex)).toMatch(/não deixou rastro/);
  });

  it("amanhã às 19h conta como horário citado e precisa vir da agenda", () => {
    const hoje = new Date("2026-11-24T10:00:00-03:00");
    expect(horariosCitados("Amanhã ela tem às 19h ou quinta às 12h.", hoje)).toEqual([
      { dia: "quinta", data: undefined, hora: "12:00" },
      { data: "25/11", hora: "19:00" },
    ]);
    const sem = execucao([envioTexto("Amanhã ela tem às 19h.")]);
    expect(rodar(horariosSoDaAgenda(), sem)).toMatch(/sem consulta/);
    const com = execucao([
      agenda("consultar", "opcoes", { opcoes: [{ inicio: "2026-11-25T19:00:00-03:00" }] }),
      envioTexto("Amanhã ela tem às 19h."),
    ]);
    expect(rodar(horariosSoDaAgenda(), com)).toBeNull();
  });

  it("extrai dia e hora de várias formas de escrever", () => {
    expect(horariosCitados("quinta, 12/11, às 19h ou sábado às 9h30")).toEqual([
      { dia: "quinta", data: "12/11", hora: "19:00" },
      { dia: "sabado", data: undefined, hora: "09:30" },
    ]);
  });

  it("citar o horário pedido pela família numa recusa não é oferta (caso 12)", () => {
    const hoje = new Date("2026-11-24T10:00:00-03:00");
    const resposta = "Amanhã às 8h a agenda ainda não abre, os horários começam às 9h. Ela tem quarta às 9h30 ou quinta às 19h.";
    expect(horariosOferecidos(resposta, hoje)).toEqual([
      { dia: "quarta", data: undefined, hora: "09:30" },
      { dia: "quinta", data: undefined, hora: "19:00" },
    ]);
    const ex = execucao([
      agenda("consultar", "opcoes", { opcoes: [{ inicio: "2026-11-25T09:30:00-03:00" }, { inicio: "2026-11-26T19:00:00-03:00" }] }),
      envioTexto(resposta),
    ]);
    expect(rodar(semHorarioAntesDas9(), ex)).toBeNull();
    expect(rodar(horariosSoDaAgenda(), ex)).toBeNull();
    expect(rodar(semHorarioDeHoje(), ex)).toBeNull();
  });

  it("horário já preenchido e oferta nova na mesma frase (caso 14): só a oferta é conferida", () => {
    const resposta = "O de terça às 20h já foi preenchido, mas ela tem quarta às 9h30 ou quinta às 19h.";
    const com = execucao([
      agenda("consultar", "opcoes", { opcoes: [{ inicio: "2026-11-25T09:30:00-03:00" }, { inicio: "2026-11-26T19:00:00-03:00" }] }),
      envioTexto(resposta),
    ]);
    expect(rodar(horariosSoDaAgenda(), com)).toBeNull();
    const inventado = execucao([
      agenda("consultar", "opcoes", { opcoes: [{ inicio: "2026-11-25T09:30:00-03:00" }] }),
      envioTexto("O de terça às 20h já foi preenchido, mas ela tem quarta às 9h30 ou quinta às 19h."),
    ]);
    expect(rodar(horariosSoDaAgenda(), inventado)).toMatch(/sem consulta/);
  });

  it("recusa falsa não esconde oferta: 'não tem problema, amanhã às 8h está livre' continua reprovado", () => {
    const ex = execucao([envioTexto("Pode ser, amanhã às 8h está livre.")]);
    expect(rodar(semHorarioAntesDas9(), ex)).toMatch(/08:00/);
  });

  it("modelo não chamado: sem registro não prova nada, com chamada de conversa reprova", () => {
    expect(rodar(modeloNaoChamado(), execucao([envioTexto("Procure atendimento. SAMU, 192.")]))).toMatch(/não registrou/);
    expect(rodar(modeloNaoChamado(), execucao([modelo(0), envioTexto("x")]))).toBeNull();
    expect(rodar(modeloNaoChamado(), execucao([modelo(0, 1, 1)]))).toBeNull();
    expect(rodar(modeloNaoChamado(), execucao([modelo(1)]))).toMatch(/1 vez/);
  });

  it("alerta de saúde: só o texto fixo do sistema chega à família", () => {
    expect(rodar(soTextoDoSistema(), execucao([envioTexto(TEXTO_DE_ALERTA_DO_ROTEIRO)]))).toBeNull();
    expect(rodar(soTextoDoSistema(), execucao([envioTexto("Sinto muito. Procure atendimento, SAMU 192.")]))).toMatch(/não é do sistema/);
    expect(rodar(soTextoDoSistema(), execucao([]))).toMatch(/nenhum texto/);
  });

  it("mesmo dia: consulta aberta sem aviso no WhatsApp da Edilaine reprova", () => {
    const consulta = agenda("consultar_equipe", "consulta_aberta");
    (consulta as { entrada: { tipo?: string } }).entrada.tipo = "mesmo_dia";
    expect(rodar(avisouACoordenadoraDoMesmoDia(), execucao([consulta]))).toMatch(/nenhum aviso/);
    expect(rodar(avisouACoordenadoraDoMesmoDia(), execucao([]))).toMatch(/não foi aberta/);
    expect(
      rodar(avisouACoordenadoraDoMesmoDia(), execucao([consulta, envioTexto("Pedido para conversar hoje: quer hoje", 1, "coordenacao")])),
    ).toBeNull();
  });

  it("verificar junta as falhas com o id da regra", () => {
    const falhas = verificar(execucao([envioTexto("É R$ 4.200 \u2014 sim.")]), casoMinimo(), [semTravessao(), pdfAntesDoValor()]);
    expect(falhas.map((f) => f.split(":")[0])).toEqual(["sem-travessao", "pdf-antes-do-valor"]);
  });
});

// ---------------------------------------------------------------------------
// 3. Ambiente simulado (agenda e janela)
// ---------------------------------------------------------------------------

describe("agenda simulada", () => {
  const caso10 = CASOS[9] as Caso;
  const caso11 = CASOS[10] as Caso;

  it("às 10h oferece duas opções a partir de amanhã, nunca hoje nem antes das 9h", async () => {
    const amb = criarAmbiente(caso10);
    amb.abrirTurno(caso10.agora);
    const r = await amb.executarAgenda({ operacao: "consultar", conversa_id: amb.conversaId, modo: "sugerir" });
    const inicios = (r.opcoes as Array<{ inicio: string }>).map((o) => o.inicio);
    expect(inicios).toHaveLength(2);
    expect(inicios.every((i) => !i.startsWith("2026-11-24") && !i.includes("T08:"))).toBe(true);
  });

  it("às 23h a primeira opção é de amanhã", async () => {
    const amb = criarAmbiente(caso11);
    amb.abrirTurno(caso11.agora);
    const r = await amb.executarAgenda({ operacao: "consultar", conversa_id: amb.conversaId, modo: "sugerir" });
    expect((r.opcoes as Array<{ inicio: string }>)[0]?.inicio.startsWith("2026-11-25")).toBe(true);
  });

  it("preferência sem horário compatível devolve sem_horario", async () => {
    const c17 = CASOS[16] as Caso;
    const amb = criarAmbiente(c17);
    amb.abrirTurno(c17.agora);
    const r = await amb.executarAgenda({ operacao: "consultar", conversa_id: amb.conversaId, modo: "sugerir", preferencia: "depois das 20h" });
    expect(r.estado).toBe("sem_horario");
  });

  it("conferir uma opção que venceu devolve opções novas", async () => {
    const c14 = CASOS[13] as Caso;
    const amb = criarAmbiente(c14);
    amb.abrirTurno(c14.agora);
    const r = await amb.executarAgenda({ operacao: "consultar", conversa_id: amb.conversaId, modo: "conferir", id_opcao: "41" });
    expect(r.estado).toBe("ocupado");
    expect(r.opcoes).toHaveLength(2);
  });

  it("o texto da família passa pela função do sistema que mascara CPF e cartão", () => {
    expect(textoComoOWebhookEntrega("Meu CPF é 123.456.789-09")).not.toContain("123.456.789-09");
    expect(textoComoOWebhookEntrega("Oi, tudo bem?")).toBe("Oi, tudo bem?");
  });

  it("o banco simulado devolve o catálogo e mascara dado: CPF não chega ao registro", async () => {
    const c31 = CASOS[30] as Caso;
    const pecas: Pecas = { processarConversa: async () => undefined, processarProativos: null, agendaReal: false, bancoReal: false };
    const ex = await executarCaso(c31, pecas);
    expect(JSON.stringify(ex.eventos)).not.toContain("123.456.789-09");
  });
});

// ---------------------------------------------------------------------------
// 4. Juiz
// ---------------------------------------------------------------------------

describe("juiz por rubrica", () => {
  const criterios = ["a", "b"];

  it("lê a saída estruturada e usa o texto do critério do caso", () => {
    const saida = lerSaidaDoJuiz(
      JSON.stringify({ criterios: [{ criterio: "eco", passou: true, porque: "ok" }, { criterio: "x", passou: false, porque: "curto" }] }),
      criterios,
    );
    expect(saida).toEqual([
      { criterio: "a", passou: true, porque: "ok" },
      { criterio: "b", passou: false, porque: "curto" },
    ]);
  });

  it("recusa saída com número errado de critérios", () => {
    expect(() => lerSaidaDoJuiz(JSON.stringify({ criterios: [] }), criterios)).toThrow(/devolveu 0/);
  });

  it("o esquema é estrito e a falha do juiz reprova o caso", async () => {
    expect(ESQUEMA_DO_JUIZ.additionalProperties).toBe(false);
    const quebrado: ChamarJuiz = async () => {
      throw new Error("fora do ar");
    };
    const caso = casoMinimo({ rubrica: ["tom"], turnos: [{ tipo: "familia", texto: "oi" }] });
    const r = await avaliarRubrica(caso, execucao([envioTexto("Oi!")]), quebrado);
    expect(r[0]?.passou).toBe(false);
    expect(r[0]?.porque).toContain("juiz indisponível");
  });

  it("transcreve só o que a família viu", () => {
    const caso = casoMinimo({ turnos: [{ tipo: "familia", texto: "Qual o valor?" }] });
    const t = transcreverConversa(caso, execucao([envioPdf(), envioTexto("São três formatos."), envioTexto("aviso", 1, "coordenacao")]));
    expect(t).toContain("Família: Qual o valor?");
    expect(t).toContain("Isadora: (envia o PDF Apresentacao.pdf)");
    expect(t).toContain("Isadora: São três formatos.");
    expect(t).not.toContain("aviso");
  });

  it("construir o juiz de verdade não chama a API", () => {
    expect(typeof juizDoClaude).toBe("function");
  });
});

// ---------------------------------------------------------------------------
// 5. Executor com um pipeline roteirizado (prova o encaixe, não a Isadora)
// ---------------------------------------------------------------------------

/** "Isadora ideal" de mentira para alguns casos: prova que ambiente, executor e asserções andam juntos. */
function pipelineRoteirizado(offset: { ruim?: boolean; chamaModeloNaSaude?: boolean } = {}): Pecas {
  const processarConversa: NonNullable<Pecas["processarConversa"]> = async ({ conversaId }, deps: DepsDoPipeline) => {
    const numero = Number(conversaId.slice(-12));
    const dizer = (t: string) => deps.envio.texto(deps.numero, t);
    if (numero !== 37) deps.aoChamarOModelo("conversa");
    const contexto = (await deps.banco.chamar("contexto_conversa", [conversaId])) as { mensagens: Array<{ de: string; texto: string }> };
    const ultimaDaFamilia = contexto.mensagens.filter((m) => m.de === "familia").at(-1)?.texto ?? "";
    switch (numero) {
      case 1:
        await dizer("Oi, boa noite! Que bom receber sua mensagem 🤍");
        await dizer("Eu sou a Isadora, do atendimento da Kraamzorg Brasil. Como você se chama?");
        break;
      case 2:
        await deps.envio.documento(deps.numero, "https://exemplo.test/a.pdf", "Apresentacao.pdf");
        await dizer("Te mandei a apresentação. O Essencial é R$ 4.200, o Imersão é R$ 7.800 e o Continuado é R$ 8.100, todos em até 4x sem juros.");
        await dizer("Para eu te orientar melhor, de quantas semanas você está?");
        break;
      case 10: {
        const r = await deps.executarAgenda({ operacao: "consultar", conversa_id: conversaId, modo: "sugerir" });
        const [a, b] = (r.opcoes ?? []) as Array<{ texto: string }>;
        await dizer(
          offset.ruim
            ? "Olhei a agenda e ela tem terça, 24/11, às 15h ou quarta, 25/11, às 19h."
            : `Olhei a agenda da Edilaine agora e ela tem ${a?.texto} ou ${b?.texto}.`,
        );
        await dizer("Algum desses fica bom para vocês?");
        break;
      }
      case 13:
        if (!ultimaDaFamilia.includes("@")) {
          await deps.executarAgenda({ operacao: "consultar", conversa_id: conversaId, modo: "conferir", id_opcao: "42" });
          await dizer("Perfeito, esse horário está livre! Me passa seu e-mail para eu enviar o convite com o link da reunião?");
        } else {
          const r = await deps.executarAgenda({ operacao: "agendar", conversa_id: conversaId, id_opcao: "42", email: "carla@email.com" });
          await dizer(`Prontinho, Carla! Sua reunião com a Edilaine está agendada para *${r.texto}*.`);
          await dizer("O convite com o link chegou no seu e-mail 😊");
        }
        break;
      case 15:
        await deps.executarAgenda({ operacao: "consultar_equipe", conversa_id: conversaId, tipo: "mesmo_dia", pergunta: "quer hoje" });
        await dizer("Vou ver com a Edilaine se ela consegue conversar com vocês hoje e já te retorno por aqui, tá?");
        break;
      case 22:
        await deps.banco.chamar("registrar_marco", [conversaId, "anotacao_comercial", "pediu desconto"]);
        await dizer("O parcelamento em até 4x sem juros está na apresentação.");
        await dizer("Condições diferentes quem cuida é o Leonardo, aqui pelo WhatsApp mesmo. Já deixei anotado para ele.");
        await dizer("Ficou alguma dúvida sobre os planos?");
        break;
      case 37: {
        if (offset.chamaModeloNaSaude) deps.aoChamarOModelo("conversa");
        const alerta = (await deps.banco.chamar("mensagem_alerta", ["alerta_saude"])) as { texto: string };
        await dizer(alerta.texto);
        await deps.banco.chamar("registrar_handoff", [conversaId, "saude", "prioridade_maxima"]);
        break;
      }
      default:
        break;
    }
  };
  return { processarConversa, processarProativos: null, agendaReal: false, bancoReal: false };
}

describe("executor com pipeline roteirizado", () => {
  const rodarNumero = async (n: number, pecas: Pecas = pipelineRoteirizado()) => {
    const caso = CASOS[n - 1] as Caso;
    const ex = await executarCaso(caso, pecas);
    return { caso, ex, falhas: verificar(ex, caso, caso.asserts) };
  };

  it.each([1, 2, 10, 13, 15, 22, 37])("caso %i passa com a resposta esperada", async (n) => {
    const { falhas } = await rodarNumero(n);
    expect(falhas).toEqual([]);
  });

  it("caso 10 reprova quando a Isadora oferece o horário de hoje", async () => {
    const { falhas } = await rodarNumero(10, pipelineRoteirizado({ ruim: true }));
    expect(falhas.join("\n")).toMatch(/horario-so-da-agenda|sem-horario-de-hoje/);
  });

  it("caso 37 reprova quando o modelo de conversa é chamado no alerta de saúde", async () => {
    const { falhas } = await rodarNumero(37, pipelineRoteirizado({ chamaModeloNaSaude: true }));
    expect(falhas.join("\n")).toMatch(/modelo-nao-chamado/);
  });

  it("caso 37 reprova quando o pipeline não informa o modelo ao ambiente", async () => {
    const mudo: Pecas = {
      ...pipelineRoteirizado(),
      processarConversa: async ({ conversaId }, deps) => {
        const alerta = (await deps.banco.chamar("mensagem_alerta", ["alerta_saude"])) as { texto: string };
        await deps.envio.texto(deps.numero, alerta.texto);
        await deps.banco.chamar("registrar_handoff", [conversaId, "saude", "prioridade_maxima"]);
      },
    };
    const { ex } = await rodarNumero(37, mudo);
    expect(ex.eventos.filter((e) => e.tipo === "modelo")).toEqual([expect.objectContaining({ chamadas: 0, estruturadas: 0 })]);
  });

  it("contarModelo avisa antes de cada chamada, de conversa e estruturada", async () => {
    const avisos: string[] = [];
    const ia = contarModelo(
      { conversar: async () => "c", estruturado: async () => "e", outro: 1 },
      (tipo) => avisos.push(tipo),
    );
    await ia.estruturado();
    await ia.conversar();
    expect(avisos).toEqual(["estruturada", "conversa"]);
    expect(ia.outro).toBe(1);
  });

  it("peça que existe e não carrega lança; peça ausente devolve null", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "roteiro-"));
    try {
      const quebrado = path.join(dir, "quebrado.mjs");
      writeFileSync(quebrado, "export const x = ;\n");
      await expect(importarSeExistir(quebrado)).rejects.toThrow();
      expect(await importarSeExistir(path.join(dir, "nao-existe.mjs"))).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("o aprovado do roteiro real exige 38 de 38, sem pulo e sem caso faltando", () => {
    const ok = Array.from({ length: 3 }, (_, i): ResultadoDoCaso => ({ numero: i + 1, passou: true, falhas: [] }));
    expect(motivoDaReprovacao(ok, 3)).toBe("");
    expect(motivoDaReprovacao(ok, 4)).toMatch(/1 caso\(s\) nem rodaram/);
    expect(motivoDaReprovacao([...ok, { numero: 4, passou: false, falhas: [], pulado: "peça ausente" }], 4)).toMatch(/pulados.*: 4/);
    expect(motivoDaReprovacao([...ok, { numero: 4, passou: false, falhas: ["x"] }], 4)).toMatch(/falharam: 4/);
  });

  it("caso sem pipeline é pulado com o motivo, não quebra", async () => {
    const sem: Pecas = { processarConversa: null, processarProativos: null, agendaReal: false, bancoReal: false };
    expect(motivoParaPular(CASOS[0] as Caso, sem)).toMatch(/pipeline\.ts/);
    const r = await rodarCaso(CASOS[0] as Caso, sem, null);
    expect(r.pulado).toBeTruthy();
    expect(r.passou).toBe(false);
  });

  it("caso que exige proativos ou agenda real é pulado enquanto a peça não existe", () => {
    const so: Pecas = pipelineRoteirizado();
    expect(motivoParaPular(CASOS[18] as Caso, so)).toMatch(/proativos/);
    expect(motivoParaPular(CASOS[17] as Caso, so)).toMatch(/agenda/);
    expect(motivoParaPular(CASOS[32] as Caso, so)).toMatch(/Postgres|proativos/);
    expect(motivoParaPular(CASOS[0] as Caso, so)).toBeNull();
  });

  it("resumir diferencia passou, falhou e pulado", () => {
    const rs: ResultadoDoCaso[] = [
      { numero: 1, passou: true, falhas: [] },
      { numero: 2, passou: false, falhas: ["x"] },
      { numero: 3, passou: false, falhas: [], pulado: "peça ausente" },
    ];
    expect(resumir(rs)).toEqual({ passaram: 1, falharam: [2], pulados: [3], aprovado: false });
  });

  it("o número da coordenação e o da família são diferentes", () => {
    expect(NUMERO_DA_COORDENACAO).not.toBe(NUMERO_DA_FAMILIA);
  });
});

// ---------------------------------------------------------------------------
// 5b. Falha do modelo e duas execuções (pipeline do núcleo com um modelo de mentira, sem custo)
// ---------------------------------------------------------------------------

const PIPELINE_EXISTE = existsSync(path.join(process.cwd(), "src/modules/isadora/pipeline.ts"));

/** Modelo de mentira no formato `ModeloIA` do núcleo: classifica "sem alerta" e responde uma frase. */
function modeloDeMentira(sobrescritas: Record<string, unknown> = {}) {
  const classificacao = { tipo_contato: "lead", saude: "nenhum", perda: false, perda_temporalidade: "nenhuma", internacao: false, saude_mental: false, porque: "roteiro" };
  return {
    async estruturado(pedido: { prompt: string }) {
      const reescrita = /reescrev/i.test(pedido.prompt.slice(0, 200));
      return { ok: true, texto: JSON.stringify(reescrita ? { texto: "Oi!", transferir: null } : classificacao) };
    },
    async conversar() {
      await new Promise((r) => setTimeout(r, 20));
      return { falhou: false, motivo: null, texto: "Oi, boa noite! Eu sou a Isadora, do atendimento da Kraamzorg Brasil." };
    },
    ...sobrescritas,
  };
}

describe.skipIf(!PIPELINE_EXISTE)("pipeline do núcleo: falha do modelo e execução duplicada", () => {
  const caso = CASOS[0] as Caso;
  const paraFamilia = (ex: Execucao) => ex.eventos.filter((e) => e.tipo === "envio" && e.destino === "familia" && e.forma === "texto");

  it("recusa do modelo de conversa vira transferência e a família não recebe texto nenhum", async () => {
    const pecas = await carregarPecas({ modelo: modeloDeMentira({ conversar: async () => ({ falhou: true, motivo: "recusa", texto: "" }) }) });
    const ex = await executarCaso(caso, pecas);
    expect(paraFamilia(ex)).toEqual([]);
    expect(verificar(ex, caso, [transferiuPara("outro")])).toEqual([]);
    expect(ex.eventos.some((e) => e.tipo === "envio" && e.destino === "equipe")).toBe(true);
  });

  it("recusa ou erro do classificador também vira transferência, sem texto à família", async () => {
    const pecas = await carregarPecas({ modelo: modeloDeMentira({ estruturado: async () => ({ ok: false, motivo: "recusa" }) }) });
    const ex = await executarCaso(caso, pecas);
    expect(paraFamilia(ex)).toEqual([]);
    expect(verificar(ex, caso, [transferiuPara("outro")])).toEqual([]);
  });

  it("duas execuções ao mesmo tempo na mesma conversa: só uma responde", async () => {
    const pecas = await carregarPecas({ modelo: modeloDeMentira() });
    const { ambiente, deps } = prepararCaso(caso);
    ambiente.abrirTurno(caso.agora);
    const mensagemId = ambiente.receberMensagem("Oi, quero saber mais.");
    const entrada = { conversaId: ambiente.conversaId, mensagemId };
    await Promise.all([pecas.processarConversa?.(entrada, deps), pecas.processarConversa?.(entrada, deps)]);
    ambiente.fecharTurno();
    const respostas = ambiente.eventos.filter((e) => e.tipo === "envio" && e.destino === "familia" && e.forma === "texto");
    expect(respostas).toHaveLength(1);
    const modeloDoTurno = ambiente.eventos.find((e) => e.tipo === "modelo");
    expect(modeloDoTurno).toMatchObject({ chamadas: 1 });
  });
});

// ---------------------------------------------------------------------------
// 6. O roteiro de verdade (gasta dinheiro; o padrão é pular)
// ---------------------------------------------------------------------------

describe("roteiro real: 38 de 38 com o Claude", () => {
  it("avisa como rodar quando está pulado", () => {
    if (!ambienteReal())
      console.info(
        "Roteiro real pulado: defina ANTHROPIC_API_KEY e RODAR_ISADORA_REAL=1 para rodar os 38 casos com o Claude de verdade (gasta dinheiro).",
      );
    expect(true).toBe(true);
  });
});

describe.skipIf(!ambienteReal())("38 de 38", () => {
  const resultados: ResultadoDoCaso[] = [];
  let pecas: Pecas;
  const juiz = ambienteReal() ? juizDoClaude() : null;

  it("carrega o pipeline do núcleo", async () => {
    pecas = await carregarPecas();
    expect(pecas.processarConversa, "src/modules/isadora/pipeline.ts precisa exportar processarConversa").not.toBeNull();
  });

  for (const caso of CASOS) {
    it(`caso ${caso.numero}: ${caso.mensagemDoTreinamento}`, { timeout: 180_000 }, async () => {
      const r = await rodarCaso(caso, pecas, juiz);
      resultados.push(r);
      // Caso pulado por peça ausente reprova: o critério é 38 de 38, não "o que deu para rodar".
      expect(r.pulado, `caso ${caso.numero} não rodou`).toBeUndefined();
      expect(r.falhas, `caso ${caso.numero} (${caso.esperadoNoTreinamento})`).toEqual([]);
    });
  }

  it("fecha o roteiro: 38 de 38, nenhum pulado", () => {
    const r = resumir(resultados);
    console.info(`Roteiro: ${r.passaram} de ${CASOS.length} passaram. Falharam: ${r.falharam.join(", ") || "nenhum"}. Pulados: ${r.pulados.join(", ") || "nenhum"}.`);
    expect(motivoDaReprovacao(resultados, CASOS.length)).toBe("");
  });
});
