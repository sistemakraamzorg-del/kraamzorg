import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarCalendarioSimulado } from "../../../../n8n/src/lib/calendario-simulado.mjs";
import { descreverHorario, idEventoDaOpcao, isoLocal } from "../../../../n8n/src/code/agenda.js";
import type { BancoAgente, EntradaAgenda, EnvioWhatsApp, FuncaoAgente } from "../contratos";
import { executarAgenda, executarAgendaEquipe } from "./index";
import { buscarTranscricoesGoogle, sincronizarSessoes } from "./proativos";
import { criarClienteGoogle, criarClienteIndisponivel, criarClienteSimulado, type ClienteGoogle } from "./google";

/**
 * A agenda da Isadora no servidor (R7), contra o calendário simulado do n8n
 * (n8n/src/lib/calendario-simulado.mjs: evento apagado volta cancelled, id
 * repetido 409, calendário fora do ar) e um banco falso que cumpre o contrato
 * das funções agente.* da agenda. Nenhuma chamada real ao Google, à UAZAPI ou
 * ao Postgres.
 */

const CONVERSA = "f9300000-0000-4000-8000-000000000001";
const AGENDA_DA_EDILAINE = "agenda-da-edilaine";
const TELEFONE_COORDENADORA = "+5511900000000";
// segunda-feira 23/11/2026, 15h em São Paulo: a faixa da tarde de hoje ainda tem horário livre.
const SEGUNDA_15H = "2026-11-23T15:00:00-03:00";

type Args = unknown[];
interface Opcao {
  id: string;
  conversa: string;
  inicio: string;
  fim: string;
  validaAte: number;
  conferida: boolean;
  usada: boolean;
  descartada: boolean;
}

function criarBancoFalso(opcoes: { falharRegistroReuniao?: boolean; reuniao?: Record<string, unknown> | null } = {}) {
  const estado = {
    opcoes: [] as Opcao[],
    reuniao: opcoes.reuniao ?? (null as Record<string, unknown> | null),
    consultas: [] as { tipo: string; pergunta: string; preferencia: Record<string, string> }[],
    chamadas: [] as { funcao: string; args: Args }[],
    sincronizacoes: [] as Args[],
    transcricoes: [] as Args[],
    falharRegistroReuniao: opcoes.falharRegistroReuniao === true,
    relogio: Date.parse(SEGUNDA_15H),
  };
  const faixa = [
    ["07:00", "12:00"],
    ["14:00", "18:00"],
  ];
  const parametros = {
    ok: true,
    configurada: true,
    fuso: "America/Sao_Paulo",
    bloco_minutos: 30,
    faixas: { seg: faixa, ter: faixa, qua: faixa, qui: faixa, sex: faixa },
    periodos: { manha: ["06:00", "12:00"], tarde: ["12:00", "18:00"], noite: ["18:00", "24:00"] },
    antecedencia_dias: 1,
    hora_minima: "09:00",
    intervalo_minutos: 0,
    janela_dias: 14,
    titulo_evento: "Reunião inicial Kraamzorg",
    descricao_evento: "Reunião online sem compromisso.",
    convidar_leonardo: false,
    leonardo_email: null,
    motor: "nativo",
    textos: {
      pergunta_horario: "Horário para a reunião inicial com a Edilaine",
      pergunta_reuniao_equipe: "A família quer mudar ou cancelar a reunião que a equipe marcou",
      pergunta_mesmo_dia: "A família quer conversar hoje com a Edilaine",
    },
  };
  const textoDe = (inicio: string) => descreverHorario(Date.parse(inicio), 30);
  let sequencia = 0;
  const novoId = () => `e0000000-0000-4000-8000-${String(++sequencia).padStart(12, "0")}`;

  const funcoes: Partial<Record<FuncaoAgente, (a: Args) => unknown>> = {
    parametros_agenda: () => parametros,
    reuniao_da_conversa: () => (estado.reuniao ? { ok: true, existe: true, ...estado.reuniao } : { ok: true, existe: false }),
    registrar_opcoes_horario: ([conversa, json]) => {
      const inicios = JSON.parse(String(json)) as string[];
      for (const o of estado.opcoes) if (o.conversa === conversa) o.descartada = true;
      const hoje = isoLocal(estado.relogio).slice(0, 10);
      const validaAte = Date.parse(`${hoje}T00:00:00-03:00`) + 86_400_000;
      const novas = inicios.map((inicio) => ({
        id: novoId(),
        conversa: String(conversa),
        inicio,
        fim: textoDe(inicio).fim,
        validaAte,
        conferida: false,
        usada: false,
        descartada: false,
      }));
      estado.opcoes.push(...novas);
      return {
        ok: true,
        opcoes: novas.map((o) => ({ id_opcao: o.id, ...pick(textoDe(o.inicio)) })),
        consultada_em: new Date(estado.relogio).toISOString(),
        valida_ate: new Date(validaAte).toISOString(),
      };
    },
    validar_opcao_horario: ([conversa, id]) => {
      const o = estado.opcoes.find((x) => x.id === id && x.conversa === conversa);
      if (!o) return { ok: false, erro: "inexistente" };
      if (o.descartada) return { ok: false, erro: "descartada" };
      if (o.usada) return { ok: false, erro: "usada" };
      if (estado.relogio >= o.validaAte) return { ok: false, erro: "expirada" };
      return { ok: true, id_opcao: o.id, inicio: o.inicio, fim: o.fim, ...pick(textoDe(o.inicio)) };
    },
    registrar_conferencia_horario: ([, id, livre]) => {
      const o = estado.opcoes.find((x) => x.id === id);
      if (!o) return { ok: false, erro: "inexistente" };
      if (livre === true) o.conferida = true;
      else o.descartada = true;
      return { ok: true };
    },
    registrar_reuniao: ([conversa, id, eventoId, link, email]) => {
      const o = estado.opcoes.find((x) => x.id === id && x.conversa === conversa);
      if (estado.falharRegistroReuniao) return { ok: false, erro: "erro_interno" };
      if (!o || !o.conferida || o.usada) return { ok: false, erro: "opcao_nao_conferida" };
      o.usada = true;
      estado.reuniao = { agendada_por: "isadora", evento_id: eventoId, sessao_id: "s0000000-0000-4000-8000-000000000001", inicio: o.inicio, link, email };
      return {
        ok: true,
        ...pick(textoDe(o.inicio)),
        link,
        lembrete_em: new Date(estado.relogio + 3_600_000).toISOString(),
        mensagem_grupo: "Reunião marcada pela Isadora",
        grupo_jid: "120363000000000001@g.us",
      };
    },
    registrar_remarcacao: ([, json]) => {
      const dados = JSON.parse(String(json)) as { id_opcao: string; link: string };
      const o = estado.opcoes.find((x) => x.id === dados.id_opcao);
      if (!o || !estado.reuniao) return { ok: false, erro: "opcao_nao_conferida" };
      estado.reuniao = { ...estado.reuniao, inicio: o.inicio };
      return { ok: true, ...pick(textoDe(o.inicio)), link: dados.link, lembrete_em: new Date(estado.relogio + 3_600_000).toISOString() };
    },
    registrar_cancelamento: () => {
      estado.reuniao = null;
      return { ok: true };
    },
    registrar_consulta_equipe: ([, tipo, pergunta, preferencia]) => {
      estado.consultas.push({ tipo: String(tipo), pergunta: String(pergunta), preferencia: JSON.parse(String(preferencia)) });
      return {
        ok: true,
        duplicado: false,
        consulta_id: "q0000000-0000-4000-8000-000000000001",
        mensagem_grupo: "A Isadora pergunta",
        grupo_jid: "120363000000000002@g.us",
        aviso_coordenacao: tipo === "mesmo_dia" ? { telefone: TELEFONE_COORDENADORA, mensagem: "Uma família quer conversar hoje" } : null,
        instrucao_agente: "Diga que vai confirmar com a equipe.",
      };
    },
    fechar_consulta: () => ({ ok: true }),
    aviso_coordenacao_reuniao: () => ({ ok: true, telefone: TELEFONE_COORDENADORA, mensagem: "Reunião inicial marcada pela Isadora" }),
    sincronizar_reuniao: (args) => {
      estado.sincronizacoes.push(args);
      return { ok: true };
    },
    gravar_transcricao_google: (args) => {
      estado.transcricoes.push(args);
      return { ok: true, gravada: true };
    },
  };

  const banco: BancoAgente = {
    async chamar<T>(funcao: FuncaoAgente, args: Args): Promise<T> {
      estado.chamadas.push({ funcao, args });
      const f = funcoes[funcao];
      if (!f) throw new Error(`função não simulada: ${funcao}`);
      return f(args) as T;
    },
  };
  return { banco, estado, funcoes };
}

function pick(h: ReturnType<typeof descreverHorario>) {
  return { texto: h.texto, dia_semana: h.dia_semana, data: h.data, hora: h.hora };
}

function criarAmbiente(opcoesBanco: Parameters<typeof criarBancoFalso>[0] = {}) {
  const calendario = criarCalendarioSimulado();
  const banco = criarBancoFalso(opcoesBanco);
  const envio = {
    texto: vi.fn(async () => ({ ok: true })),
    documento: vi.fn(async () => ({ ok: true })),
    transcreverAudio: vi.fn(async () => ({ texto: null })),
    baixarMidia: vi.fn(async () => null),
  } satisfies EnvioWhatsApp;
  const deps = () => ({
    banco: banco.banco,
    envio,
    google: {
      cliente: criarClienteSimulado(calendario),
      config: { calendarioReuniao: AGENDA_DA_EDILAINE, calendariosOcupacao: [AGENDA_DA_EDILAINE, "agenda-de-apoio"] },
    },
    agora: () => new Date(banco.estado.relogio),
  });
  const agenda = (entrada: Omit<EntradaAgenda, "conversa_id">) => executarAgenda({ ...entrada, conversa_id: CONVERSA }, deps());
  return { calendario, banco, envio, deps, agenda };
}

// Do pedido de horários até a reunião criada, como a conversa faz.
async function agendarReuniao(a: ReturnType<typeof criarAmbiente>, extras: { email_parceiro?: string } = {}) {
  const sugestao = await a.agenda({ operacao: "consultar", modo: "sugerir" });
  const id = a.banco.estado.opcoes.at(-2)!.id;
  const conferida = await a.agenda({ operacao: "consultar", modo: "conferir", id_opcao: id });
  const criada = await a.agenda({ operacao: "agendar", id_opcao: id, email: "Carla@Example.com", ...extras });
  return { sugestao, conferida, criada, id };
}

let a: ReturnType<typeof criarAmbiente>;
beforeEach(() => {
  a = criarAmbiente();
});

describe("sugerir horários (treinamento v4, cap. 5)", () => {
  it("só a partir do dia seguinte, nunca antes das 09h, em blocos de 30 minutos, duas opções em dias ou turnos diferentes", async () => {
    const r = await a.agenda({ operacao: "consultar", modo: "sugerir" });
    expect(r.estado).toBe("opcoes");
    expect(r.opcoes).toHaveLength(2);
    const inicios = a.banco.estado.opcoes.map((o) => Date.parse(o.inicio));
    const amanha9h = Date.parse("2026-11-24T09:00:00-03:00");
    for (const inicio of inicios) expect(inicio).toBeGreaterThanOrEqual(amanha9h);
    // a faixa da tarde de hoje ainda estava livre e não foi oferecida
    expect(inicios.every((i) => i >= Date.parse("2026-11-24T00:00:00-03:00"))).toBe(true);
    for (const o of a.banco.estado.opcoes) expect(Date.parse(o.fim) - Date.parse(o.inicio)).toBe(30 * 60_000);
    const [um, dois] = a.banco.estado.opcoes.map((o) => o.inicio);
    const diaOuTurno = isoLocal(Date.parse(um!)).slice(0, 10) !== isoLocal(Date.parse(dois!)).slice(0, 10) || Math.abs(Date.parse(um!) - Date.parse(dois!)) > 3 * 3_600_000;
    expect(diaOuTurno).toBe(true);
  });

  it("consulta o Google a partir da meia-noite de amanhã, nos calendários de ocupação", async () => {
    await a.agenda({ operacao: "consultar", modo: "sugerir" });
    const consultas = a.calendario.chamadasDe("livre-ocupado");
    expect(consultas.map((c: { calendarId: string }) => c.calendarId).sort()).toEqual([AGENDA_DA_EDILAINE, "agenda-de-apoio"]);
    expect(consultas[0].timeMin).toBe("2026-11-24T00:00:00-03:00");
  });

  it("a preferência da família filtra (terça à tarde)", async () => {
    const r = await a.agenda({ operacao: "consultar", modo: "sugerir", preferencia: "terça à tarde" });
    expect(r.estado).toBe("opcoes");
    for (const o of a.banco.estado.opcoes) {
      const h = descreverHorario(Date.parse(o.inicio), 30);
      expect(h.dia_semana).toBe("terça");
      expect(Date.parse(o.inicio)).toBeGreaterThanOrEqual(Date.parse("2026-11-24T14:00:00-03:00"));
    }
  });

  it("horário que a Edilaine já ocupou não é oferecido", async () => {
    a.calendario.ocupar("agenda-de-apoio", "2026-11-24T09:00:00-03:00", "2026-11-24T12:00:00-03:00");
    await a.agenda({ operacao: "consultar", modo: "sugerir" });
    for (const o of a.banco.estado.opcoes) {
      const inicio = Date.parse(o.inicio);
      const noBloco = inicio >= Date.parse("2026-11-24T09:00:00-03:00") && inicio < Date.parse("2026-11-24T12:00:00-03:00");
      expect(noBloco).toBe(false);
    }
  });

  it("nenhum horário compatível: abre a consulta de horário à coordenadora, sem transferir", async () => {
    const r = await a.agenda({ operacao: "consultar", modo: "sugerir", preferencia: "domingo à noite" });
    expect(r.estado).toBe("sem_horario");
    expect(a.banco.estado.consultas.map((c) => c.tipo)).toEqual(["horario_edilaine"]);
    expect(r.opcoes ?? []).toEqual([]);
  });
});

describe("tripla consulta e criação do evento", () => {
  it("consulta ao sugerir, ao conferir e ao agendar, cria o evento com a marca da Isadora e só então confirma", async () => {
    const { sugestao, conferida, criada } = await agendarReuniao(a);
    expect(sugestao.estado).toBe("opcoes");
    expect(conferida.estado).toBe("livre");
    expect(criada.estado).toBe("criada");
    const ordem = a.calendario.chamadas.map((c: { operacao: string }) => c.operacao);
    expect(ordem.filter((o: string) => o === "livre-ocupado").length).toBeGreaterThanOrEqual(6); // 3 consultas x 2 calendários
    expect(ordem.lastIndexOf("livre-ocupado")).toBeLessThan(ordem.indexOf("criar"));
    const [evento] = a.calendario.eventosAtivos(AGENDA_DA_EDILAINE);
    expect(evento.id).toMatch(/^kraam[0-9a-f]{32}$/);
    expect(evento.hangoutLink).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(criada.link).toBe(evento.hangoutLink);
    expect(criada.lembrete).toBe("sim");
    // nada de id de evento, de calendário ou de conversa na resposta ao modelo
    expect(JSON.stringify(criada)).not.toContain(evento.id);
    expect(JSON.stringify(criada)).not.toContain(CONVERSA);
  });

  it("o título do evento não leva o nome da família e o convite vai só à pessoa que deu o e-mail", async () => {
    await agendarReuniao(a);
    const [evento] = a.calendario.eventosAtivos(AGENDA_DA_EDILAINE);
    expect(evento.summary).toBe("Reunião inicial Kraamzorg");
    expect(evento.attendees.map((x: { email: string }) => x.email)).toEqual(["carla@example.com"]);
  });

  it("o parceiro entra no convite só se a família o deu", async () => {
    await agendarReuniao(a, { email_parceiro: "parceiro@example.com" });
    const [evento] = a.calendario.eventosAtivos(AGENDA_DA_EDILAINE);
    expect(evento.attendees.map((x: { email: string }) => x.email)).toEqual(["carla@example.com", "parceiro@example.com"]);
  });

  it("e-mail inválido não chega ao Google", async () => {
    const sug = await a.agenda({ operacao: "consultar", modo: "sugerir" });
    expect(sug.estado).toBe("opcoes");
    const antes = a.calendario.chamadas.length;
    const r = await a.agenda({ operacao: "agendar", id_opcao: a.banco.estado.opcoes[0]!.id, email: "carla arroba example" });
    expect(r.estado).toBe("email_invalido");
    expect(a.calendario.chamadas.length).toBe(antes);
  });

  it("reunião criada: o grupo e a coordenadora são avisados pela UAZAPI, com o texto do banco", async () => {
    await agendarReuniao(a);
    const enviados = a.envio.texto.mock.calls as unknown as [string, string][];
    expect(enviados).toContainEqual(["120363000000000001@g.us", "Reunião marcada pela Isadora"]);
    expect(enviados).toContainEqual(["5511900000000", "Reunião inicial marcada pela Isadora"]);
  });

  it("falha do aviso à coordenadora não desfaz a reunião", async () => {
    a.envio.texto.mockRejectedValue(new Error("UAZAPI fora do ar"));
    const { criada } = await agendarReuniao(a);
    expect(criada.estado).toBe("criada");
    expect(a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(1);
  });

  it("se o banco falha depois do evento, o evento é apagado e nada é confirmado (compensação)", async () => {
    a = criarAmbiente({ falharRegistroReuniao: true });
    const { criada } = await agendarReuniao(a);
    expect(criada.estado).toBe("falhou");
    expect(a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(0);
    expect(a.calendario.chamadasDe("excluir")).toHaveLength(1);
    expect(a.banco.estado.consultas.map((c) => c.tipo)).toEqual(["horario_edilaine"]);
    // aviso à coordenadora não sai sem reunião
    expect(a.envio.texto.mock.calls.map((c) => (c as unknown as string[])[0])).not.toContain("5511900000000");
  });

  it("evento criado por outro pedido da mesma opção e já gravado: a compensação não o apaga", async () => {
    await a.agenda({ operacao: "consultar", modo: "sugerir" });
    const opcao = a.banco.estado.opcoes.at(-2)!;
    await a.agenda({ operacao: "consultar", modo: "conferir", id_opcao: opcao.id });
    const eventoId = idEventoDaOpcao(opcao.id);
    // o outro pedido cria o evento logo depois da última conferência deste (o insert deste dá 409)
    const outroPedidoCria = () =>
      a.calendario.executarNoGoogle({
        resource: "event",
        operation: "create",
        calendar: AGENDA_DA_EDILAINE,
        start: isoLocal(Date.parse(opcao.inicio)),
        end: isoLocal(Date.parse(opcao.fim)),
        additionalFields: { id: eventoId, conferenceDataUi: { conferenceDataValues: { conferenceSolution: "hangoutsMeet" } } },
      });
    a.banco.estado.falharRegistroReuniao = true; // este pedido perde a corrida no banco
    let leituras = 0;
    const deps = a.deps();
    const chamar = deps.banco.chamar.bind(deps.banco);
    deps.banco = {
      chamar: async (funcao: FuncaoAgente, args: unknown[]) => {
        if (funcao === "reuniao_da_conversa") {
          leituras += 1;
          // a primeira leitura (rota) ainda não vê a reunião; as seguintes, sim
          if (leituras > 1) return { ok: true, existe: true, agendada_por: "isadora", evento_id: eventoId };
        }
        const resposta = await chamar(funcao, args);
        if (funcao === "registrar_conferencia_horario") outroPedidoCria();
        return resposta;
      },
    } as unknown as typeof deps.banco;
    const r = await executarAgenda({ conversa_id: CONVERSA, operacao: "agendar", id_opcao: opcao.id, email: "carla@example.com" }, deps);
    expect(r.estado).toBe("falhou");
    expect(a.calendario.chamadasDe("excluir")).toHaveLength(0);
    expect(a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(1);
  });

  it("Google fora do ar: nada é sugerido nem confirmado, e a coordenadora é consultada", async () => {
    a.calendario.ficarForaDoAr();
    const r = await a.agenda({ operacao: "consultar", modo: "sugerir" });
    expect(r.estado).toBe("indisponivel");
    expect(r.opcoes).toBeUndefined();
    expect(a.banco.estado.opcoes).toHaveLength(0);
    expect(a.banco.estado.consultas.map((c) => c.tipo)).toEqual(["horario_edilaine"]);
    expect(a.banco.estado.consultas[0]!.preferencia).toMatchObject({ motivo: "indisponivel", prioridade: "alta" });
  });

  it("sem credencial do Google, a agenda se comporta como Google fora do ar", async () => {
    const deps = { ...a.deps(), google: { cliente: criarClienteIndisponivel("google_nao_configurado"), config: { calendarioReuniao: "", calendariosOcupacao: ["x"] } } };
    const r = await executarAgenda({ operacao: "consultar", modo: "sugerir", conversa_id: CONVERSA }, deps);
    expect(r.estado).toBe("indisponivel");
    expect(r.erro).toBe("google_nao_configurado");
  });
});

describe("opção escolhida", () => {
  it("opção vencida (outro dia): o banco recusa, nada é consultado nem criado", async () => {
    await a.agenda({ operacao: "consultar", modo: "sugerir" });
    const id = a.banco.estado.opcoes[0]!.id;
    a.banco.estado.relogio += 26 * 3_600_000; // chega no dia seguinte
    const antes = a.calendario.chamadas.length;
    const r = await a.agenda({ operacao: "consultar", modo: "conferir", id_opcao: id });
    expect(r.estado).toBe("invalida");
    expect(r.erro).toBe("expirada");
    expect(a.calendario.chamadas.length).toBe(antes);
    const agendar = await a.agenda({ operacao: "agendar", id_opcao: id, email: "carla@example.com" });
    expect(agendar.estado).toBe("invalida");
    expect(a.calendario.chamadasDe("criar")).toHaveLength(0);
  });

  it("horário ocupado entre a sugestão e a escolha: pede desculpas com duas opções novas, nunca a ocupada", async () => {
    await a.agenda({ operacao: "consultar", modo: "sugerir" });
    const escolhida = a.banco.estado.opcoes[0]!;
    a.calendario.ocupar(AGENDA_DA_EDILAINE, escolhida.inicio, escolhida.fim);
    const r = await a.agenda({ operacao: "consultar", modo: "conferir", id_opcao: escolhida.id });
    expect(r.estado).toBe("ocupado");
    expect(r.opcoes).toHaveLength(2);
    const novas = a.banco.estado.opcoes.filter((o) => !o.descartada).map((o) => o.inicio);
    expect(novas).not.toContain(escolhida.inicio);
  });

  it("agendar um horário que ficou ocupado na última consulta não cria evento", async () => {
    await a.agenda({ operacao: "consultar", modo: "sugerir" });
    const escolhida = a.banco.estado.opcoes[0]!;
    const conferida = await a.agenda({ operacao: "consultar", modo: "conferir", id_opcao: escolhida.id });
    expect(conferida.estado).toBe("livre");
    a.calendario.ocupar(AGENDA_DA_EDILAINE, escolhida.inicio, escolhida.fim);
    const r = await a.agenda({ operacao: "agendar", id_opcao: escolhida.id, email: "carla@example.com" });
    expect(r.estado).toBe("ocupado");
    expect(a.calendario.chamadasDe("criar")).toHaveLength(0);
  });
});

describe("pedido para o mesmo dia (treinamento v4, 5.1)", () => {
  it("consultar_equipe mesmo_dia: não marca, avisa a coordenadora no WhatsApp na hora e a Isadora responde que vai ver com ela", async () => {
    const r = await a.agenda({ operacao: "consultar_equipe", tipo: "mesmo_dia", pergunta: "Podemos conversar ainda hoje?" });
    expect(r.estado).toBe("aberta");
    expect(r.instrucao).toBe("Diga que vai confirmar com a equipe.");
    expect(a.calendario.chamadas).toHaveLength(0);
    expect(a.banco.estado.consultas).toEqual([
      { tipo: "mesmo_dia", pergunta: "Podemos conversar ainda hoje?", preferencia: { prioridade: "alta" } },
    ]);
    const enviados = a.envio.texto.mock.calls as unknown as [string, string][];
    expect(enviados).toContainEqual(["5511900000000", "Uma família quer conversar hoje"]);
  });

  it("pedir horário só para hoje vai à coordenadora, sem consultar nem oferecer horário", async () => {
    const r = await a.agenda({ operacao: "consultar", modo: "sugerir", preferencia: "hoje à tarde" });
    expect(r.estado).toBe("aberta");
    expect(a.calendario.chamadas).toHaveLength(0);
    expect(a.banco.estado.opcoes).toHaveLength(0);
    expect(a.banco.estado.consultas[0]!.tipo).toBe("mesmo_dia");
  });

  it.each(["hoje não posso, pode ser sexta à tarde", "hoje ou sexta", "hoje não dá, qualquer outro dia", "hoje não, semana que vem"])(
    "'%s' não é pedido de mesmo dia: a agenda é consultada e nenhum aviso de prioridade sai",
    async (preferencia) => {
      const r = await a.agenda({ operacao: "consultar", modo: "sugerir", preferencia });
      expect(a.banco.estado.consultas.map((c) => c.tipo)).not.toContain("mesmo_dia");
      expect(r.estado).not.toBe("aberta");
      expect(a.calendario.chamadas.length).toBeGreaterThan(0);
      expect(a.envio.texto.mock.calls.map((c) => (c as unknown as string[])[0])).not.toContain("5511900000000");
    },
  );

  it("falha do aviso à coordenadora: tenta de novo e a consulta segue aberta", async () => {
    a.envio.texto.mockRejectedValueOnce(new Error("UAZAPI fora do ar"));
    const r = await a.agenda({ operacao: "consultar_equipe", tipo: "mesmo_dia", pergunta: "Hoje dá?" });
    expect(r.estado).toBe("aberta");
    const doAviso = a.envio.texto.mock.calls.filter((c) => (c as unknown as string[])[0] === "5511900000000");
    expect(doAviso).toHaveLength(2);
  });

  it("amanhã não é mesmo dia: a Isadora consulta e oferece", async () => {
    const r = await a.agenda({ operacao: "consultar", modo: "sugerir", preferencia: "amanhã de manhã" });
    expect(r.estado).toBe("opcoes");
    expect(a.banco.estado.consultas).toHaveLength(0);
  });

  it("sem pergunta, usa o texto do banco", async () => {
    await a.agenda({ operacao: "consultar_equipe", tipo: "mesmo_dia" });
    expect(a.banco.estado.consultas[0]!.pergunta).toBe("A família quer conversar hoje com a Edilaine");
  });

  it("consultar_equipe de área e dúvida segue como antes, sem aviso direto", async () => {
    const r = await a.agenda({ operacao: "consultar_equipe", tipo: "area", pergunta: "Atendem Santo André?" });
    expect(r.estado).toBe("aberta");
    expect(a.banco.estado.consultas[0]!.tipo).toBe("area");
    const destinos = a.envio.texto.mock.calls.map((c) => (c as unknown as string[])[0]);
    expect(destinos).toEqual(["120363000000000002@g.us"]);
  });

  it("tipo sem_horario abre a consulta de horário da coordenadora", async () => {
    const r = await a.agenda({ operacao: "consultar_equipe", tipo: "sem_horario", pergunta: "só depois das 20h" });
    expect(r.estado).toBe("aberta");
    expect(a.banco.estado.consultas[0]!.tipo).toBe("horario_edilaine");
  });
});

describe("remarcar, cancelar e evento de outra pessoa", () => {
  it("remarcar move o evento da própria conversa e confirma o novo horário", async () => {
    const { criada } = await agendarReuniao(a);
    expect(criada.estado).toBe("criada");
    const evento = a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)[0];
    a.banco.estado.reuniao = { ...a.banco.estado.reuniao, evento_id: evento.id };
    a.banco.estado.relogio += 3_600_000;
    await a.agenda({ operacao: "consultar", modo: "sugerir", preferencia: "sexta" });
    const nova = a.banco.estado.opcoes.filter((o) => !o.descartada)[0]!;
    const conferida = await a.agenda({ operacao: "consultar", modo: "conferir", id_opcao: nova.id });
    expect(conferida.estado).toBe("livre");
    const r = await a.agenda({ operacao: "remarcar", id_opcao: nova.id });
    expect(r.estado).toBe("remarcada");
    const movido = a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)[0];
    expect(movido.id).toBe(evento.id);
    expect(Date.parse(movido.start.dateTime)).toBe(Date.parse(nova.inicio));
  });

  it("cancelar apaga o evento da conversa e grava o cancelamento", async () => {
    await agendarReuniao(a);
    const evento = a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)[0];
    a.banco.estado.reuniao = { ...a.banco.estado.reuniao, evento_id: evento.id };
    const r = await a.agenda({ operacao: "cancelar", motivo: "viagem" });
    expect(r.estado).toBe("cancelada");
    expect(a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(0);
  });

  it("evento que não é da Isadora não é movido nem apagado, em nenhuma operação", async () => {
    // a Edilaine tem um evento seu na agenda e o banco, por engano, aponta para ele
    a.calendario.executarHttp("eventos", {
      calendar_id: AGENDA_DA_EDILAINE,
      id: "evento5da5edilaine5xyz",
      summary: "Consulta particular",
      start: "2026-11-25T10:00:00-03:00",
      end: "2026-11-25T10:30:00-03:00",
      attendees: [],
    });
    a.banco.estado.reuniao = {
      agendada_por: "isadora",
      evento_id: "evento5da5edilaine5xyz",
      sessao_id: "s0000000-0000-4000-8000-000000000001",
      inicio: "2026-11-25T13:00:00.000Z",
      link: "",
    };
    const id = "e0000000-0000-4000-8000-0000000000aa";
    for (const entrada of [
      { operacao: "cancelar" as const, motivo: "teste" },
      { operacao: "remarcar" as const, id_opcao: id },
      { operacao: "conferir_evento" as const },
    ]) {
      const r = await a.agenda(entrada);
      expect(["falhou", "evento_ok", "evento_movido"]).toContain(r.estado);
      if (entrada.operacao !== "conferir_evento") expect(r.erro).toBe("evento_nao_e_da_isadora");
    }
    expect(a.calendario.chamadasDe("excluir")).toHaveLength(0);
    expect(a.calendario.chamadasDe("atualizar")).toHaveLength(0);
    expect(a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(1);
    // o título do evento dela nunca vai ao modelo
    expect(JSON.stringify(await a.agenda({ operacao: "cancelar", motivo: "x" }))).not.toContain("Consulta particular");
  });

  it("reunião marcada pela equipe: remarcar e cancelar viram consulta à equipe, sem mexer no calendário", async () => {
    a.banco.estado.reuniao = { agendada_por: "humano", evento_id: null, sessao_id: "s0000000-0000-4000-8000-000000000001", inicio: "2026-11-25T13:00:00.000Z" };
    const r = await a.agenda({ operacao: "cancelar", motivo: "Quero mudar o horário" });
    expect(r.estado).toBe("falhou");
    expect(a.banco.estado.consultas[0]!.tipo).toBe("duvida");
    expect(a.calendario.chamadas).toHaveLength(0);
  });

  it("conferir_evento (lembrete): evento movido pela Edilaine atualiza a sessão e vale o horário novo", async () => {
    await agendarReuniao(a);
    const evento = a.calendario.eventosAtivos(AGENDA_DA_EDILAINE)[0];
    a.banco.estado.reuniao = { ...a.banco.estado.reuniao, evento_id: evento.id };
    a.calendario.moverPelaEdilaine(AGENDA_DA_EDILAINE, evento.id, "2026-11-27T16:00:00-03:00", "2026-11-27T16:30:00-03:00");
    const r = await a.agenda({ operacao: "conferir_evento" });
    expect(r.estado).toBe("evento_movido");
    expect(r.hora).toBe("16h");
    expect(a.banco.estado.sincronizacoes[0]![3]).toBe("movida");
  });
});

describe("rotinas da agenda", () => {
  it("sincronizarSessoes: evento movido atualiza a sessão e evento apagado a cancela", async () => {
    const calendario = criarCalendarioSimulado();
    const mover = calendario.executarHttp("eventos", {
      calendar_id: AGENDA_DA_EDILAINE, id: "kraam" + "1".repeat(32), summary: "x", start: "2026-11-25T10:00:00-03:00", end: "2026-11-25T10:30:00-03:00", attendees: [],
    });
    const apagar = calendario.executarHttp("eventos", {
      calendar_id: AGENDA_DA_EDILAINE, id: "kraam" + "2".repeat(32), summary: "x", start: "2026-11-25T11:00:00-03:00", end: "2026-11-25T11:30:00-03:00", attendees: [],
    });
    calendario.moverPelaEdilaine(AGENDA_DA_EDILAINE, mover.id, "2026-11-26T10:00:00-03:00", "2026-11-26T10:30:00-03:00");
    calendario.apagarPelaEdilaine(AGENDA_DA_EDILAINE, apagar.id);
    const banco = criarBancoFalso();
    banco.funcoes.sessoes_para_sincronizar = () => ({
      ok: true,
      itens: [
        { sessao_id: "s1", evento_id: mover.id, inicio: "2026-11-25T13:00:00.000Z", fim: "2026-11-25T13:30:00.000Z", link: "" },
        { sessao_id: "s2", evento_id: apagar.id, inicio: "2026-11-25T14:00:00.000Z", fim: "2026-11-25T14:30:00.000Z", link: "" },
      ],
    });
    const resumo = await sincronizarSessoes({
      banco: banco.banco,
      google: { cliente: criarClienteSimulado(calendario), config: { calendarioReuniao: AGENDA_DA_EDILAINE, calendariosOcupacao: [AGENDA_DA_EDILAINE] } },
    });
    expect(resumo).toEqual({ total: 2, atualizadas: 1, canceladas: 1, ilegiveis: 0 });
    expect(banco.estado.sincronizacoes.map((s) => [s[0], s[3]])).toEqual([["s1", "movida"], ["s2", "apagada"]]);
  });

  it("buscarTranscricoesGoogle: lê o evento do banco, acha o Doc da transcrição, exporta e grava", async () => {
    const banco = criarBancoFalso();
    banco.funcoes.reunioes_sem_transcricao = () => ({
      ok: true,
      ativa: true,
      termos_titulo: ["Transcrição"],
      itens: [
        { tipo: "sessao_venda", reuniao_id: "r1", evento_id: "evento1" },
        { tipo: "sessao_venda", reuniao_id: "r2", evento_id: "evento2" },
      ],
    });
    const cliente: ClienteGoogle = {
      ...criarClienteIndisponivel("x"),
      obterEvento: async (_c, id) =>
        id === "evento1"
          ? { id, attachments: [{ mimeType: "application/vnd.google-apps.document", fileId: "doc-transcricao-123456", title: "Reunião inicial - Transcrição" }] }
          : { id, attachments: [] },
      exportarDoc: async () => ({ data: "﻿Texto da transcrição" }),
    };
    const resumo = await buscarTranscricoesGoogle({
      banco: banco.banco,
      google: { cliente, config: { calendarioReuniao: AGENDA_DA_EDILAINE, calendariosOcupacao: [AGENDA_DA_EDILAINE] } },
    });
    expect(resumo).toEqual({ total: 2, gravadas: 1, aindaNao: 1 });
    expect(banco.estado.transcricoes).toEqual([["sessao_venda", "r1", "evento1", "Texto da transcrição"]]);
  });
});

describe("agenda da equipe (tela Agenda da Edilaine, sem o n8n)", () => {
  it("lista os horários livres, marca com Meet e desfaz só evento da equipe", async () => {
    const x = criarAmbiente();
    const deps = x.deps();
    const horarios = await executarAgendaEquipe({ operacao: "horarios", de: "2026-11-24", ate: "2026-11-24" }, deps);
    expect(horarios).toMatchObject({ ok: true, estado: "horarios", bloco_minutos: 30 });
    const lista = (horarios as { horarios: { inicio: string }[] }).horarios;
    expect(lista.length).toBeGreaterThan(0);

    const marcado = (await executarAgendaEquipe(
      { operacao: "marcar", pedido_id: "a0000000-0000-4000-8000-000000000001", inicio: lista[0]!.inicio, email: "carla@example.com" },
      deps,
    )) as { ok: boolean; evento_id: string; link: string };
    expect(marcado.ok).toBe(true);
    expect(marcado.evento_id).toMatch(/^equipe[0-9a-f]{32}$/);
    expect(marcado.link).toMatch(/^https:\/\//);

    // o mesmo horário, agora ocupado, é recusado sem criar nada
    const repetido = await executarAgendaEquipe(
      { operacao: "marcar", pedido_id: "a0000000-0000-4000-8000-000000000002", inicio: lista[0]!.inicio, email: "outra@example.com" },
      deps,
    );
    expect(repetido).toEqual({ ok: false, erro: "horario_ocupado" });

    // evento da Isadora não se desfaz por aqui
    expect(await executarAgendaEquipe({ operacao: "desfazer", evento_id: "kraam" + "1".repeat(32) }, deps)).toEqual({ ok: false, erro: "evento_invalido" });
    expect(await executarAgendaEquipe({ operacao: "desfazer", evento_id: marcado.evento_id }, deps)).toEqual({ ok: true, estado: "desfeita" });
    expect(x.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(0);
  });

  it("agenda sem nenhum horário ocupado não é tratada como indisponível", async () => {
    const x = criarAmbiente();
    const r = await executarAgendaEquipe({ operacao: "horarios", de: "2026-11-24", ate: "2026-11-24" }, x.deps());
    expect((r as { ok: boolean }).ok).toBe(true);
  });

  it("Google fora do ar: agenda_indisponivel", async () => {
    const x = criarAmbiente();
    x.calendario.ficarForaDoAr();
    const r = await executarAgendaEquipe({ operacao: "horarios", de: "2026-11-24", ate: "2026-11-24" }, x.deps());
    expect(r).toEqual({ ok: false, erro: "agenda_indisponivel" });
  });
});

describe("entrada inválida", () => {
  it("conversa sem id válido não chega ao banco nem ao Google", async () => {
    const r = await executarAgenda({ operacao: "consultar", conversa_id: "nao-e-uuid" }, a.deps());
    expect(r.estado).toBe("falhou");
    expect(a.calendario.chamadas).toHaveLength(0);
    expect(a.banco.estado.chamadas.filter((c) => c.funcao !== "parametros_agenda")).toHaveLength(0);
  });

  it("banco fora do ar vira indisponivel, nunca exceção", async () => {
    const deps = a.deps();
    deps.banco = { chamar: async () => { throw new Error("conexão recusada"); } };
    const r = await executarAgenda({ operacao: "consultar", modo: "sugerir", conversa_id: CONVERSA }, deps);
    expect(r.estado).toBe("indisponivel");
  });
});

// O caminho de produção inteiro: criarClienteGoogle (fetch) alimentando as
// funções puras, com um fetch falso que traduz a API REST do Google para o
// calendário simulado (o Meet só nasce com conferenceDataVersion=1 e createRequest).
describe("pelo cliente real do Google, com fetch falso sobre o calendário simulado", () => {
  function fetchSobreSimulador(calendario: ReturnType<typeof criarCalendarioSimulado>, falhar401UmaVez: boolean) {
    const resumo = { tokens: 0, urlsDeCriacao: [] as string[], primeiraChamadaFeita: false };
    const resposta = (corpo: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(corpo), { status });
    const impl = (async (entrada: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(entrada));
      if (url.host === "oauth2.googleapis.com") {
        resumo.tokens += 1;
        return resposta({ access_token: `t${resumo.tokens}`, expires_in: 3600 });
      }
      if (falhar401UmaVez && !resumo.primeiraChamadaFeita) {
        resumo.primeiraChamadaFeita = true;
        return resposta({ error: { message: "Invalid Credentials" } }, 401);
      }
      resumo.primeiraChamadaFeita = true;
      const corpo = init.body ? JSON.parse(String(init.body)) : {};
      const metodo = String(init.method ?? "GET");
      const eventos = /^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(url.pathname);
      try {
        if (url.pathname === "/calendar/v3/freeBusy") {
          const calendars: Record<string, { busy: unknown[] }> = {};
          for (const { id } of corpo.items) {
            calendars[id] = { busy: calendario.executarHttp("livre-ocupado", { calendar_id: id, time_min: corpo.timeMin, time_max: corpo.timeMax }) };
          }
          return resposta({ calendars });
        }
        const calendarId = decodeURIComponent(eventos![1]!);
        const eventoId = eventos![2] ? decodeURIComponent(eventos![2]) : "";
        if (metodo === "POST") {
          resumo.urlsDeCriacao.push(url.toString());
          const comMeet = url.searchParams.get("conferenceDataVersion") === "1" && Boolean(corpo.conferenceData?.createRequest);
          const evento = calendario.executarHttp("eventos", {
            calendar_id: calendarId,
            id: corpo.id,
            summary: corpo.summary,
            description: corpo.description,
            start: corpo.start.dateTime,
            end: corpo.end.dateTime,
            attendees: corpo.attendees.map((x: { email: string }) => x.email),
          });
          if (!comMeet) {
            delete evento.hangoutLink;
            delete evento.conferenceData;
          }
          return resposta(evento);
        }
        if (metodo === "GET") return resposta(calendario.executarHttp("eventos/obter", { calendar_id: calendarId, evento_id: eventoId }));
        if (metodo === "PATCH") {
          return resposta(
            calendario.executarHttp("eventos/atualizar", { calendar_id: calendarId, evento_id: eventoId, start: corpo.start.dateTime, end: corpo.end.dateTime }),
          );
        }
        calendario.executarHttp("eventos/excluir", { calendar_id: calendarId, evento_id: eventoId });
        return resposta(null, 204);
      } catch (erro) {
        const e = erro as { message: string; httpCode?: string };
        return resposta({ error: { message: e.message } }, Number(e.httpCode) || 500);
      }
    }) as unknown as typeof fetch;
    return { impl, resumo };
  }

  function ambienteReal(falhar401UmaVez: boolean) {
    const x = criarAmbiente();
    const f = fetchSobreSimulador(x.calendario, falhar401UmaVez);
    const cliente = criarClienteGoogle({ clientId: "id", clientSecret: "segredo", refreshToken: "refresh" }, { fetchImpl: f.impl });
    const deps = { ...x.deps(), google: { cliente, config: { calendarioReuniao: AGENDA_DA_EDILAINE, calendariosOcupacao: [AGENDA_DA_EDILAINE, "agenda-de-apoio"] } } };
    const agenda = (entrada: Omit<EntradaAgenda, "conversa_id">) => executarAgenda({ ...entrada, conversa_id: CONVERSA }, deps);
    return { ...x, f, agenda };
  }

  it("sugerir, conferir e agendar de ponta a ponta, com um 401 no meio (token renovado) e o Meet criado pelo createRequest", async () => {
    const r = ambienteReal(true);
    const sugestao = await r.agenda({ operacao: "consultar", modo: "sugerir" });
    expect(sugestao.estado).toBe("opcoes");
    const id = r.banco.estado.opcoes.at(-2)!.id;
    expect((await r.agenda({ operacao: "consultar", modo: "conferir", id_opcao: id })).estado).toBe("livre");
    const criada = await r.agenda({ operacao: "agendar", id_opcao: id, email: "carla@example.com" });
    expect(criada.estado).toBe("criada");
    expect(criada.link).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(r.f.resumo.tokens).toBe(2); // o primeiro e o renovado depois do 401
    expect(new URL(r.f.resumo.urlsDeCriacao[0]!).searchParams.get("sendUpdates")).toBe("all");
    expect(r.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(1);
  });

  it("remarcar e cancelar pelo cliente real (PATCH e DELETE 204)", async () => {
    const r = ambienteReal(false);
    await r.agenda({ operacao: "consultar", modo: "sugerir" });
    const id = r.banco.estado.opcoes.at(-2)!.id;
    await r.agenda({ operacao: "consultar", modo: "conferir", id_opcao: id });
    expect((await r.agenda({ operacao: "agendar", id_opcao: id, email: "carla@example.com" })).estado).toBe("criada");
    const evento = r.calendario.eventosAtivos(AGENDA_DA_EDILAINE)[0];
    r.banco.estado.reuniao = { ...r.banco.estado.reuniao, evento_id: evento.id };
    expect((await r.agenda({ operacao: "cancelar", motivo: "viagem" })).estado).toBe("cancelada");
    expect(r.calendario.eventosAtivos(AGENDA_DA_EDILAINE)).toHaveLength(0);
  });
});
