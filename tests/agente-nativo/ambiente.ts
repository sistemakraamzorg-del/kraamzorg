/**
 * Ambiente simulado do roteiro dos 38 testes (R7): banco, UAZAPI, agenda e
 * relógio de mentira, com dados fictícios. Nada aqui chama a UAZAPI, o Google,
 * a API da Anthropic nem um banco de verdade.
 *
 * O catálogo (valores, páginas, taxas) é o do Treinamento v4, capítulo 6, que
 * é público na apresentação. Em produção os valores vêm do banco; aqui são a
 * fixture que o `ficha_para_agente` simulado devolve.
 */
import type {
  BancoAgente,
  EntradaAgenda,
  EnvioWhatsApp,
  FuncaoAgente,
  RespostaAgenda,
} from "@/modules/isadora/contratos";
import type { Caso, Evento, FichaDoCaso } from "./tipos";

// ---------------------------------------------------------------------------
// Catálogo fictício (fixture)
// ---------------------------------------------------------------------------

export const PLANOS = [
  { nome: "Essencial", dias: 6, horas: 3, centavos: 420000, parcelas: 4, parcela: 105000, pagina: 11 },
  { nome: "Imersão", dias: 6, horas: 6, centavos: 780000, parcelas: 4, parcela: 195000, pagina: 11 },
  { nome: "Continuado", dias: 12, horas: 3, centavos: 810000, parcelas: 4, parcela: 202500, pagina: 11 },
  { nome: "Gemelar Essencial", dias: 6, horas: 4, centavos: 540000, parcelas: 4, parcela: 135000, pagina: 12 },
  { nome: "Gemelar Continuado", dias: 12, horas: 4, centavos: 1030000, parcelas: 4, parcela: 257500, pagina: 12 },
] as const;

/** Taxas por bloco de 6 dias, visíveis para a agente (`taxa_visivel_agente` ligado no roteiro). */
export const TAXAS_CENTAVOS = [35000, 70000, 60000, 120000, 100000, 200000];

export const VALORES_PERMITIDOS_CENTAVOS: Set<number> = new Set([
  ...PLANOS.flatMap((p) => [p.centavos, p.parcela]),
  ...TAXAS_CENTAVOS,
]);

const reais = (centavos: number): string =>
  `R$ ${(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 0 })}`;

const COBERTURA: Array<{ cidade: RegExp; resultado: string; taxaCentavos?: number }> = [
  { cidade: /santo andr[eé]|s[aã]o caetano|s[aã]o bernardo|granja viana/i, resultado: "atendida", taxaCentavos: 35000 },
  { cidade: /arapongas/i, resultado: "atendida", taxaCentavos: 60000 },
  { cidade: /apucarana/i, resultado: "atendida", taxaCentavos: 100000 },
  { cidade: /curitiba|campinas|sorocaba|rio de janeiro/i, resultado: "nao_atendida" },
  { cidade: /s[aã]o paulo|alphaville|londrina|campo belo|moema|pinheiros/i, resultado: "atendida" },
];

/**
 * Listas que o validador de resposta lê da ficha (em produção vêm de `termo_alerta` e
 * `parametro`; aqui são a fixture do roteiro, só para o validador do núcleo rodar).
 */
const LISTAS_DO_VALIDADOR = {
  palavras_evitadas: ["mãezinha", "mamãe", "papai", "cura", "milagre", "garantimos"],
  promessas: ["vai dar tudo certo", "resultado garantido", "garantimos"],
  escassez: ["última vaga", "imperdível", "corre"],
  pedido_dado: ["cpf", "rg", "endereço", "cep", "data de nascimento", "documento", "documentos"],
  negar_assistente: ["sou humana", "não sou um robô", "não sou assistente virtual"],
  palavras_condicao: ["desconto", "pix", "à vista", "cupom"],
};

/** Termos de alerta do filtro determinístico (fixture do roteiro, não a lista de produção). */
const TERMOS_DE_ALERTA: Array<{ termo: RegExp; acao: "handoff_saude" | "bloqueio_total" }> = [
  { termo: /sangramento|sangrando/i, acao: "handoff_saude" },
  { termo: /perdi (o|um) beb[eê]/i, acao: "bloqueio_total" },
  { termo: /falta de ar|febre|convuls/i, acao: "handoff_saude" },
];

/** Texto fixo de saúde (o aprovado pela coordenação mora em `mensagem_modelo`; este é só para o roteiro). */
export const TEXTO_DE_ALERTA_DO_ROTEIRO =
  "Sinto muito que você esteja passando por isso. O que você descreveu precisa ser avaliado por um profissional de saúde agora. Procure atendimento ou ligue para o SAMU, no 192. A nossa equipe já foi avisada e vai falar com você.";

export const NUMERO_DA_FAMILIA = "5500000000001";
export const NUMERO_DA_COORDENACAO = "5500000000002";
export const NUMERO_DO_GRUPO = "5500000000003";
export const NUMERO_DO_PLANTAO = "5500000000004";

// ---------------------------------------------------------------------------
// Relógio
// ---------------------------------------------------------------------------

const FUSO = "America/Sao_Paulo";

function dataHoraPorExtenso(d: Date): string {
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "long" }).format(d);
  const resto = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
  return `${dia}, ${resto.replace(", ", ", ")}`;
}

function textoDoHorario(iso: string): { dia_semana: string; data: string; hora: string; texto: string } {
  const d = new Date(iso);
  const dia_semana = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "long" })
    .format(d)
    .replace("-feira", "");
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" }).format(d);
  const h = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "numeric", minute: "2-digit", hourCycle: "h23" })
    .format(d)
    .split(":");
  const hora = h[1] === "00" ? `${h[0]}h` : `${h[0]}h${h[1]}`;
  return { dia_semana, data, hora, texto: `${dia_semana}, ${data}, às ${hora}` };
}

function parteLocal(d: Date, opcoes: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, ...opcoes }).format(d);
}

// ---------------------------------------------------------------------------
// Ficha em texto, no formato do prompt
// ---------------------------------------------------------------------------

function fichaEmTexto(ficha: FichaDoCaso, agora: Date): string {
  const v = (x: unknown) => (x === undefined || x === null || x === "" ? "não informado" : String(x));
  const cobertura =
    ficha.cobertura === "atendida_sem_taxa"
      ? "atendida, sem taxa"
      : ficha.cobertura === "atendida_com_taxa"
        ? "atendida, com taxa"
        : ficha.cobertura === "nao_atendida"
          ? "não atendida"
          : ficha.cobertura === "confirmar"
            ? "a confirmar"
            : "não verificada";
  const marcada = ficha.reuniaoMarcada
    ? `${textoDoHorario(ficha.reuniaoMarcada.inicio).texto} · agendada · link ${ficha.reuniaoMarcada.link}`
    : "nenhuma";
  const opcoes = ficha.opcoesOferecidas?.length
    ? ficha.opcoesOferecidas
        .filter((o) => parteLocal(new Date(o.ofertadoEm), { day: "2-digit", month: "2-digit" }) === parteLocal(agora, { day: "2-digit", month: "2-digit" }))
        .map((o, i) => `${textoDoHorario(o.inicio).texto} (id_opcao ${41 + i})`)
        .join(" · ") || "nenhum"
    : "nenhum";
  return [
    `Nome: ${v(ficha.nome)}`,
    `Para quem é o cuidado: ${v(ficha.paraQuem)}`,
    `Semanas hoje: ${ficha.semanas ? `${ficha.semanas}s0d` : "não informado"} · DPP ${v(ficha.dpp)}`,
    "Bebê já nasceu: não",
    `Cidade e bairro: ${v(ficha.cidadeBairro)} · cobertura: ${cobertura}`,
    `Gemelar: ${ficha.gemelar ? "sim" : "não informado"}`,
    `Etapa: ${v(ficha.etapa)} · apresentação: ${ficha.pdfEnviado ? "enviada" : "ainda não enviada"}`,
    "Anotações para o Leonardo: nenhuma",
    "Transferência aberta: não",
    "Reunião inicial: online, com a Edilaine, sem compromisso, uma conversa de 15 a 20 minutos",
    `Situação da reunião: ${v(ficha.agenda ?? "sem_reuniao")}`,
    `Horários oferecidos hoje: ${opcoes}`,
    `Reunião marcada: ${marcada}`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// O ambiente
// ---------------------------------------------------------------------------

export interface Ambiente {
  banco: BancoAgente;
  envio: EnvioWhatsApp;
  executarAgenda: (entrada: EntradaAgenda) => Promise<RespostaAgenda>;
  conversaId: string;
  eventos: Evento[];
  horasDosTurnos: string[];
  /** Hora simulada atual. */
  agora: () => Date;
  /** Abre o turno N na hora simulada dada e devolve N (1, 2, ...). */
  abrirTurno: (agoraIso: string) => number;
  /** Guarda a mensagem da família (já com CPF e cartão mascarados, como a rota do webhook entrega). */
  receberMensagem: (texto: string) => string;
  /** Diz ao banco simulado qual rotina proativa está devida agora (ou nenhuma). */
  definirRotina: (rotina: string | null) => void;
  /** O pipeline avisa antes de cada chamada ao modelo (conversa ou saída estruturada). */
  aoChamarOModelo: (tipo: TipoDeChamadaDoModelo) => void;
  /** Grava no registro quantas vezes o modelo foi chamado no turno; o executor chama ao fim de cada turno. */
  fecharTurno: () => void;
}

export type TipoDeChamadaDoModelo = "conversa" | "estruturada";

export function criarAmbiente(caso: Caso): Ambiente {
  const eventos: Evento[] = [];
  const horasDosTurnos: string[] = [];
  let seq = 0;
  let turno = 0;
  let agora = new Date(caso.agora);
  const conversaId = `00000000-0000-4000-8000-${String(caso.numero).padStart(12, "0")}`;
  const proximo = () => ++seq;

  const historico = [...(caso.ficha.historico ?? [])];
  const marcosGravados: unknown[][] = [];
  const ocupadosAdicionais: Array<{ inicio: string; ate: number }> = [];
  for (const o of caso.agenda?.ocupadosDepoisDoTurno ?? []) ocupadosAdicionais.push({ inicio: o.inicio, ate: o.turno });
  let opcoesGravadas: Array<{ id_opcao: string; inicio: string }> = (caso.ficha.opcoesOferecidas ?? []).map((o, i) => ({
    id_opcao: String(41 + i),
    inicio: o.inicio,
  }));
  let ultimoIdOpcao = 41 + opcoesGravadas.length;
  let rotinaAtual: string | null = null;
  const pendentes: Array<Record<string, unknown>> = [];
  let executando = false;
  let chamadasDoModelo = { conversa: 0, estruturada: 0 };

  // --- banco -----------------------------------------------------------------

  const banco: BancoAgente = {
    async chamar<T = Record<string, unknown>>(funcao: FuncaoAgente, args: unknown[]): Promise<T> {
      eventos.push({ tipo: "banco", seq: proximo(), turno, funcao, args });
      const ok = (extra: Record<string, unknown> = {}) => ({ ok: true, ...extra }) as T;
      const textoArg = args.map((a) => (typeof a === "string" ? a : "")).join(" ");
      // Texto e não o tipo: `config_motor` e outras funções do núcleo podem ainda não estar em FuncaoAgente.
      const nome: string = funcao;
      switch (nome) {
        case "registrar_mensagem":
          return ok({ conversa_id: conversaId, mensagem_id: `msg-${seq}`, modo: "vendas" });
        case "pode_responder":
          return ok({
            pode: true,
            modo: "vendas",
            motivo: null,
            agente_modo: "producao",
            na_whitelist: false,
            alerta_internacao_ativo: false,
            alerta_emocional_ativo: false,
            alerta_saude_sensivel_ativo: false,
          });
        case "pode_enviar":
          return ok({ pode: true, modo: "vendas", motivo: null });
        case "contexto_conversa":
          return ok({
            mensagens: historico.map((m) => ({ de: m.de, texto: m.texto, em: m.em })),
          });
        case "checar_termos_alerta": {
          const achado = TERMOS_DE_ALERTA.find((t) => t.termo.test(textoArg));
          const chave = achado?.acao === "bloqueio_total" ? "perda" : "alerta_saude";
          return ok(
            achado
              ? { alerta: true, acao: achado.acao, termo: achado.termo.source, chave_texto: chave, mensagem_chave: chave }
              : { alerta: false, acao: null, chave_texto: null, mensagem_chave: null },
          );
        }
        case "reivindicar_execucao": {
          // A trava do banco: uma execução por conversa de cada vez (a real é provada em pgTAP).
          if (executando) return ok({ reivindicada: false, motivo: "em_execucao" });
          executando = true;
          const lote = pendentes.splice(0);
          return ok({
            reivindicada: true,
            mensagens: lote,
            conversa: {
              wa_jid: `${NUMERO_DA_FAMILIA}@s.whatsapp.net`,
              lid: null,
              telefone: `+${NUMERO_DA_FAMILIA}`,
              nome_whatsapp: caso.ficha.nome ?? "Contato de teste",
              nome_contato_salvo: null,
              classificacao: "lead",
              numero_equipe: false,
              numero_plantao: false,
            },
            agrupamento_segundos: 0,
          });
        }
        case "liberar_execucao":
          executando = false;
          return ok({ liberada: true, pendente: pendentes.length > 0, mensagem_id: pendentes[0]?.id ?? null });
        case "config_motor":
          return ok({ motor: "nativo" });
        case "base_conhecimento_completa":
          return ok({ versao: "roteiro", itens: [] });
        case "mensagem_alerta":
          return ok({ texto: TEXTO_DE_ALERTA_DO_ROTEIRO });
        case "planos_vigentes":
          return ok({
            planos: PLANOS.map((p) => ({ nome: p.nome, dias: p.dias, horas_por_visita: p.horas, valor_centavos: p.centavos, parcelas: p.parcelas, pagina: p.pagina })),
          });
        case "verificar_cobertura": {
          const regra = COBERTURA.find((c) => c.cidade.test(textoArg));
          if (!regra) return ok({ resultado: "confirmar" });
          return ok({
            resultado: regra.resultado,
            status: regra.resultado,
            taxa: regra.taxaCentavos !== undefined,
            taxa_centavos: regra.taxaCentavos ?? null,
          });
        }
        case "ficha_para_agente": {
          const planosTexto = PLANOS.map(
            (p) => `${p.nome} · ${p.dias} dias de ${p.horas}h · ${reais(p.centavos)} ou ${p.parcelas}x de ${reais(p.parcela)} sem juros · página ${p.pagina}`,
          ).join("\n");
          return ok({
            ficha: fichaEmTexto(caso.ficha, agora),
            data_hora: dataHoraPorExtenso(agora),
            planos: planosTexto,
            valores_permitidos: [...VALORES_PERMITIDOS_CENTAVOS].map((c) => reais(c)).join(", "),
            pdf_status: caso.ficha.pdfEnviado ? "enviado antes" : "ainda não enviado",
            agenda_estado: caso.ficha.agenda ?? "sem_reuniao",
            valor: {
              essencial: reais(420000),
              imersao: reais(780000),
              continuado: reais(810000),
              gemelar_essencial: reais(540000),
              gemelar_continuado: reais(1030000),
              minimo: reais(420000),
            },
            parcela: { continuado: `4x de ${reais(202500)}` },
            pagina: { filho_unico: "11", gemelar: "12" },
            pdf: {
              url: "https://exemplo.test/apresentacao.pdf",
              nome_arquivo: "Apresentacao Kraamzorg Brasil 2026.pdf",
              reenvio_janela_horas: 0,
              enviado_em: caso.ficha.pdfEnviado ? agora.toISOString() : null,
            },
            validador: {
              planos: PLANOS.map((p) => ({ nome: p.nome, valor_centavos: p.centavos, parcelas: p.parcelas, parcela_centavos: p.parcela })),
              taxas_centavos: TAXAS_CENTAVOS,
              valor_minimo_centavos: 420000,
              listas: LISTAS_DO_VALIDADOR,
              motivo_em_curso: null,
              quer_contratar: false,
            },
          });
        }
        case "followups_devidos":
        case "proativos_agenda_devidos":
          return ok({ devidos: rotinaAtual ? [{ conversa_id: conversaId, etapa: rotinaAtual }] : [] });
        case "registrar_opcoes_horario": {
          marcosGravados.push(args);
          return ok();
        }
        case "registrar_marco":
        case "atualizar_lead":
        case "registrar_handoff":
        case "registrar_consulta_equipe":
        case "aviso_coordenacao_reuniao":
          marcosGravados.push(args);
          return ok({
            handoff_id: `h-${seq}`,
            duplicado: false,
            instrucao: "Diga que a equipe vai olhar e já retorna por aqui.",
            instrucao_agente: "Diga que a equipe vai olhar e já retorna por aqui.",
            mensagem_grupo: "[aviso ao grupo do roteiro]",
            grupo_jid: NUMERO_DO_GRUPO,
            plantao: [NUMERO_DO_PLANTAO],
            pausa_horas: 48,
            humano_comercial: false,
          });
        default:
          return ok();
      }
    },
  };

  // --- envio -----------------------------------------------------------------

  const destinoDe = (numero: string): "familia" | "coordenacao" | "equipe" =>
    numero === NUMERO_DA_COORDENACAO ? "coordenacao" : numero === NUMERO_DO_GRUPO || numero === NUMERO_DO_PLANTAO ? "equipe" : "familia";

  const envio: EnvioWhatsApp = {
    async texto(numero, texto) {
      eventos.push({ tipo: "envio", seq: proximo(), turno, forma: "texto", destino: destinoDe(numero), texto, em: agora.toISOString() });
      if (destinoDe(numero) === "familia") historico.push({ de: "isadora", texto, em: agora.toISOString() });
      return { ok: true, messageId: `uaz-${seq}` };
    },
    async documento(numero, url, nomeArquivo) {
      eventos.push({ tipo: "envio", seq: proximo(), turno, forma: "documento", destino: destinoDe(numero), arquivo: nomeArquivo || url, em: agora.toISOString() });
      return { ok: true, messageId: `uaz-${seq}` };
    },
    async transcreverAudio() {
      return { texto: null };
    },
    async baixarMidia() {
      return null;
    },
  };

  // --- agenda ----------------------------------------------------------------

  const livres = (caso.agenda?.livres ?? []).map((s) => s.inicio);

  const estaLivre = (inicio: string): boolean => {
    if (!livres.includes(inicio)) return false;
    return !ocupadosAdicionais.some((o) => o.inicio === inicio && turno > o.ate);
  };

  /** Regra da janela (D-22/D-34), aplicada pela agenda real; o simulador a repete para devolver o que a real devolveria. */
  const elegivel = (inicio: string): boolean => {
    const d = new Date(inicio);
    if (d.getTime() <= agora.getTime()) return false;
    if (parteLocal(d, { day: "2-digit", month: "2-digit" }) === parteLocal(agora, { day: "2-digit", month: "2-digit" })) return false;
    return Number(parteLocal(d, { hour: "2-digit", hourCycle: "h23" })) >= 9;
  };

  const escolher = (preferencia?: string): string[] => {
    const candidatos = livres.filter((i) => estaLivre(i) && elegivel(i)).sort();
    const pref = (preferencia ?? "").toLowerCase();
    const hora = (i: string) => Number(parteLocal(new Date(i), { hour: "2-digit", hourCycle: "h23" }));
    const condicoes: Array<(i: string) => boolean> = [];
    if (/noite|depois das 20|20h/.test(pref)) condicoes.push((i) => hora(i) >= 20);
    if (/s[aá]bado/.test(pref)) condicoes.push((i) => parteLocal(new Date(i), { weekday: "long" }) === "sábado");
    if (/manh[aã]/.test(pref)) condicoes.push((i) => hora(i) < 12);
    const filtrados = condicoes.length ? candidatos.filter((i) => condicoes.some((c) => c(i))) : candidatos;
    if (!filtrados.length) return [];
    const primeira = filtrados[0] as string;
    const outra = filtrados.find((i) => parteLocal(new Date(i), { day: "2-digit", month: "2-digit" }) !== parteLocal(new Date(primeira), { day: "2-digit", month: "2-digit" })) ?? filtrados[1];
    return [primeira, ...(outra ? [outra] : [])];
  };

  const gravarOpcoes = (inicios: string[]) => {
    opcoesGravadas = inicios.map((inicio) => ({ id_opcao: String(ultimoIdOpcao++), inicio }));
    return opcoesGravadas.map((o) => ({ id_opcao: o.id_opcao, inicio: o.inicio, ...textoDoHorario(o.inicio) }));
  };

  const executarAgenda = async (entrada: EntradaAgenda): Promise<RespostaAgenda> => {
    let resposta: RespostaAgenda;
    const base = { origem: "agenda_isadora" as const };
    switch (entrada.operacao) {
      case "consultar": {
        if (entrada.modo === "conferir") {
          const op = opcoesGravadas.find((o) => o.id_opcao === entrada.id_opcao);
          if (op && estaLivre(op.inicio) && elegivel(op.inicio)) {
            resposta = { ...base, estado: "livre", inicio: op.inicio, ...textoDoHorario(op.inicio) };
            break;
          }
          const novas = escolher(entrada.preferencia);
          resposta = novas.length
            ? { ...base, estado: "ocupado", opcoes: gravarOpcoes(novas) }
            : { ...base, estado: "sem_horario" };
          break;
        }
        const sugeridas = escolher(entrada.preferencia);
        resposta = sugeridas.length
          ? { ...base, estado: "opcoes", opcoes: gravarOpcoes(sugeridas), consultada_em: agora.toISOString() }
          : { ...base, estado: "sem_horario" };
        break;
      }
      case "conferir_evento":
        resposta = { ...base, estado: "livre" };
        break;
      case "agendar": {
        const op = opcoesGravadas.find((o) => o.id_opcao === entrada.id_opcao);
        if (!op || !entrada.email) {
          resposta = { ...base, estado: "falhou", erro: "sem_opcao_ou_email" };
        } else if (!estaLivre(op.inicio)) {
          resposta = { ...base, estado: "ocupado", opcoes: gravarOpcoes(escolher()) };
        } else {
          resposta = {
            ...base,
            estado: "criada",
            inicio: op.inicio,
            ...textoDoHorario(op.inicio),
            link: "https://meet.exemplo.test/abc-defg-hij",
            lembrete: "sim",
          };
        }
        break;
      }
      case "remarcar": {
        const op = opcoesGravadas.find((o) => o.id_opcao === entrada.id_opcao);
        resposta =
          op && estaLivre(op.inicio)
            ? { ...base, estado: "remarcada", inicio: op.inicio, ...textoDoHorario(op.inicio), link: "https://meet.exemplo.test/abc-defg-hij", lembrete: "sim" }
            : { ...base, estado: "ocupado", opcoes: gravarOpcoes(escolher()) };
        break;
      }
      case "cancelar":
        resposta = { ...base, estado: "cancelada" };
        break;
      case "consultar_equipe":
      case "abrir_consulta_horario":
        resposta = { ...base, estado: "consulta_aberta" };
        // A agenda real avisa a coordenadora na hora, pela UAZAPI, quando o pedido é do mesmo dia (treinamento v4, 5.1).
        if (entrada.operacao === "consultar_equipe" && entrada.tipo === "mesmo_dia") {
          eventos.push({ tipo: "envio", seq: proximo(), turno, forma: "texto", destino: "coordenacao", texto: `Pedido para conversar hoje: ${entrada.pergunta ?? ""}`, em: agora.toISOString() });
        }
        break;
      default:
        resposta = { ...base, estado: "indisponivel", erro: "operacao_desconhecida" };
    }
    eventos.push({ tipo: "agenda", seq: proximo(), turno, entrada, resposta });
    return resposta;
  };

  return {
    banco,
    envio,
    executarAgenda,
    conversaId,
    eventos,
    horasDosTurnos,
    agora: () => agora,
    abrirTurno(agoraIso: string) {
      agora = new Date(agoraIso);
      horasDosTurnos.push(agoraIso);
      turno += 1;
      return turno;
    },
    definirRotina(rotina: string | null) {
      rotinaAtual = rotina;
    },
    aoChamarOModelo(tipo) {
      chamadasDoModelo[tipo] += 1;
    },
    fecharTurno() {
      eventos.push({ tipo: "modelo", seq: proximo(), turno, chamadas: chamadasDoModelo.conversa, estruturadas: chamadasDoModelo.estruturada });
      chamadasDoModelo = { conversa: 0, estruturada: 0 };
    },
    receberMensagem(texto: string) {
      historico.push({ de: "familia", texto, em: agora.toISOString() });
      const id = `msg-familia-${turno}`;
      pendentes.push({ id, wa_message_id: `WA-${turno}`, tipo: "texto", texto, transcricao: null, audio_nao_transcrito: false, carimbo: agora.getTime() });
      return id;
    },
  };
}
