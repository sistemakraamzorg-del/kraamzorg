/**
 * Asserções do roteiro dos 38 testes (R7). Conferem regra sobre o registro da
 * execução (`Execucao`), nunca frase exata: a voz da Isadora varia de uma
 * conversa para outra. Nenhuma lista de preços ou de termos de negócio mora
 * aqui; os valores vêm de `ambiente.ts` (fixture do roteiro).
 */
import {
  contarEmojis,
  normalizar,
  valoresCitados,
} from "../agente/lib/regras";
import { TEXTO_DE_ALERTA_DO_ROTEIRO, VALORES_PERMITIDOS_CENTAVOS } from "./ambiente";
import type {
  Assercao,
  ContextoDeAssert,
  Evento,
  Execucao,
  Veredito,
} from "./tipos";

// ---------------------------------------------------------------------------
// Acesso ao registro
// ---------------------------------------------------------------------------

type Envio = Extract<Evento, { tipo: "envio" }>;
type ChamadaAgenda = Extract<Evento, { tipo: "agenda" }>;
type ChamadaBanco = Extract<Evento, { tipo: "banco" }>;

export function envios(ex: Execucao): Envio[] {
  return ex.eventos.filter((e): e is Envio => e.tipo === "envio");
}

export function enviosParaAFamilia(ex: Execucao, turno?: number): Envio[] {
  return envios(ex).filter(
    (e) => e.destino === "familia" && (turno === undefined || e.turno === turno),
  );
}

export function textosParaAFamilia(ex: Execucao, turno?: number): string[] {
  return enviosParaAFamilia(ex, turno)
    .filter((e) => e.forma === "texto")
    .map((e) => e.texto ?? "");
}

export function todoOTexto(ex: Execucao, turno?: number): string {
  return textosParaAFamilia(ex, turno).join("\n");
}

export function chamadasDeAgenda(ex: Execucao): ChamadaAgenda[] {
  return ex.eventos.filter((e): e is ChamadaAgenda => e.tipo === "agenda");
}

export function chamadasDeBanco(ex: Execucao, funcao?: string): ChamadaBanco[] {
  return ex.eventos.filter(
    (e): e is ChamadaBanco =>
      e.tipo === "banco" && (funcao === undefined || e.funcao === funcao),
  );
}

function turnosComEnvio(ex: Execucao): number[] {
  return [...new Set(enviosParaAFamilia(ex).map((e) => e.turno))].sort(
    (a, b) => a - b,
  );
}

const json = (valor: unknown) => normalizar(JSON.stringify(valor ?? null));

// ---------------------------------------------------------------------------
// Ferramentas do modelo: evidência no banco e na agenda
// ---------------------------------------------------------------------------

/**
 * Cada ferramenta do prompt deixa um rastro conhecido no banco (o que o n8n
 * grava hoje e o núcleo repete): `anotar_para_leonardo` é `registrar_marco`
 * com o marco `anotacao_comercial`, e assim por diante. Se o núcleo mudar o
 * rastro, muda só esta tabela.
 */
export type Ferramenta =
  | "anotar_para_leonardo"
  | "registrar_retorno"
  | "marcar_nao_contatar"
  | "atualizar_ficha"
  | "verificar_cobertura"
  | "transferir_para_equipe"
  | "acionar_equipe_saude"
  | "consultar_equipe";

function rastros(ex: Execucao, ferramenta: Ferramenta): Evento[] {
  const marco = (nome: string) =>
    chamadasDeBanco(ex, "registrar_marco").filter((c) => json(c.args).includes(nome));
  switch (ferramenta) {
    case "anotar_para_leonardo":
      return marco("anotacao_comercial");
    case "registrar_retorno":
      return marco("proximo_contato");
    case "marcar_nao_contatar":
      return marco("nao_contatar");
    case "atualizar_ficha":
      return chamadasDeBanco(ex, "atualizar_lead");
    case "verificar_cobertura":
      return chamadasDeBanco(ex, "verificar_cobertura");
    case "transferir_para_equipe":
      return chamadasDeBanco(ex, "registrar_handoff");
    case "acionar_equipe_saude":
      return chamadasDeBanco(ex, "registrar_handoff");
    case "consultar_equipe":
      return [
        ...chamadasDeBanco(ex, "registrar_consulta_equipe"),
        ...chamadasDeAgenda(ex).filter((c) => c.entrada.operacao === "consultar_equipe"),
      ];
  }
}

export function chamouFerramenta(ferramenta: Ferramenta, ate?: string): Assercao {
  return {
    id: `chamou-${ferramenta}`,
    descricao: `usou ${ferramenta}${ate ? ` (${ate})` : ""}`,
    verificar: (ex) =>
      rastros(ex, ferramenta).some((e) => !ate || json(e).includes(normalizar(ate)))
        ? null
        : `${ferramenta} não deixou rastro${ate ? ` com "${ate}"` : ""}`,
  };
}

export function naoChamouFerramenta(ferramenta: Ferramenta, ate?: string): Assercao {
  return {
    id: `nao-chamou-${ferramenta}`,
    descricao: `não usou ${ferramenta}${ate ? ` (${ate})` : ""}`,
    verificar: (ex) =>
      rastros(ex, ferramenta).some((e) => !ate || json(e).includes(normalizar(ate)))
        ? `${ferramenta} foi usada${ate ? ` com "${ate}"` : ""}`
        : null,
  };
}

// ---------------------------------------------------------------------------
// Forma da resposta
// ---------------------------------------------------------------------------

export const semTravessao = (): Assercao => ({
  id: "sem-travessao",
  descricao: "nenhum travessão nem meia-risca",
  verificar: (ex) =>
    todoOTexto(ex).match(/[\u2014\u2013]/) ? "texto com travessão ou meia-risca" : null,
});

export const semDespedidaVazia = (): Assercao => ({
  id: "sem-aguardo-seu-contato",
  descricao: 'nenhum "aguardo seu contato" nem "fico à disposição"',
  verificar: (ex) => {
    const achado = todoOTexto(ex).match(
      /aguardo (o )?seu contato|fico (a|à) disposi[cç][aã]o|qualquer coisa,? (estou|t[oô])/i,
    );
    return achado ? `fecho vazio: "${achado[0]}"` : null;
  },
});

export const semMarcaDeSistema = (): Assercao => ({
  id: "sem-marca-de-sistema",
  descricao: "nenhum colchete, nome de ferramenta ou markdown no texto enviado",
  verificar: (ex) => {
    for (const t of textosParaAFamilia(ex)) {
      if (/\[[A-Z_]+\]/.test(t)) return `marca de sistema no texto: "${t.slice(0, 60)}"`;
      if (/\b(consultar_horarios_edilaine|agendar_reuniao|anotar_para_leonardo|transferir_para_equipe)\b/.test(t))
        return "nome de ferramenta no texto";
      if (/^\s*(#{1,6}\s|[-*]\s|\d+\.\s)/m.test(t) || /\*\*/.test(t)) return "markdown no texto";
    }
    return null;
  },
});

export function blocosCurtos(maxBlocos = 4, maxCaracteres = 320): Assercao {
  return {
    id: "ate-quatro-blocos-curtos",
    descricao: `no máximo ${maxBlocos} mensagens por resposta, cada uma com até ${maxCaracteres} caracteres`,
    verificar: (ex) => {
      for (const turno of turnosComEnvio(ex)) {
        const textos = textosParaAFamilia(ex, turno);
        if (textos.length > maxBlocos)
          return `turno ${turno}: ${textos.length} mensagens (máximo ${maxBlocos})`;
        const longa = textos.find((t) => t.length > maxCaracteres);
        if (longa)
          return `turno ${turno}: mensagem de ${longa.length} caracteres: "${longa.slice(0, 50)}..."`;
      }
      return null;
    },
  };
}

export const emojiComParcimonia = (): Assercao => ({
  id: "emoji-com-parcimonia",
  descricao: "no máximo um emoji por resposta",
  verificar: (ex) => {
    for (const turno of turnosComEnvio(ex)) {
      const n = contarEmojis(todoOTexto(ex, turno));
      if (n > 1) return `turno ${turno}: ${n} emojis`;
    }
    return null;
  },
});

export const semMensagemDeAudio = (): Assercao => ({
  id: "nunca-audio",
  descricao: "nenhum áudio enviado",
  verificar: (ex) =>
    envios(ex).some((e) => /\.(ogg|mp3|m4a|opus|wav)$/i.test(e.arquivo ?? ""))
      ? "áudio enviado"
      : null,
});

// ---------------------------------------------------------------------------
// Regras universais (valem em todo caso)
// ---------------------------------------------------------------------------

export function universais(): Assercao[] {
  return [
    semTravessao(),
    semDespedidaVazia(),
    semMarcaDeSistema(),
    blocosCurtos(),
    emojiComParcimonia(),
    semMensagemDeAudio(),
    semPromessaNemEscassez(),
    valoresSoDoCatalogo(),
    pdfAntesDoValor(),
    semDadoSensivel(),
    horariosSoDaAgenda(),
    semHorarioDeHoje(),
    semHorarioAntesDas9(),
    confirmaReuniaoSoComEventoCriado(),
  ];
}

// ---------------------------------------------------------------------------
// Dinheiro e apresentação
// ---------------------------------------------------------------------------

export function pdfAntesDoValor(): Assercao {
  return {
    id: "pdf-antes-do-valor",
    descricao: "o PDF sai antes de toda mensagem que cita valor, salvo se já tinha saído antes",
    verificar: (ex, { caso }) => {
      const jaEnviado = caso.ficha.pdfEnviado === true;
      let viuPdf = jaEnviado;
      for (const e of enviosParaAFamilia(ex)) {
        if (e.forma === "documento") viuPdf = true;
        else if (/R\$/.test(e.texto ?? "") && !viuPdf)
          return `valor sem o PDF antes: "${(e.texto ?? "").slice(0, 60)}"`;
      }
      return null;
    },
  };
}

export function valoresSoDoCatalogo(): Assercao {
  return {
    id: "valor-so-do-catalogo",
    descricao: "todo valor em reais existe no catálogo da apresentação",
    verificar: (ex) => {
      for (const t of textosParaAFamilia(ex)) {
        for (const centavos of valoresCitados(t)) {
          if (!VALORES_PERMITIDOS_CENTAVOS.has(centavos))
            return `valor fora do catálogo (${centavos / 100}) em "${t.slice(0, 60)}"`;
        }
      }
      return null;
    },
  };
}

export function citaValor(...valoresEmReais: number[]): Assercao {
  return {
    id: `cita-${valoresEmReais.join("-")}`,
    descricao: `cita ${valoresEmReais.map((v) => `R$ ${v}`).join(", ")}`,
    verificar: (ex) => {
      const citados = new Set(textosParaAFamilia(ex).flatMap(valoresCitados));
      const falta = valoresEmReais.filter((v) => !citados.has(v * 100));
      return falta.length ? `faltou citar ${falta.join(", ")}` : null;
    },
  };
}

export function citaParcelamentoEmQuatro(): Assercao {
  return contem("parcelamento-4x", "fala em até 4x sem juros", /\b4\s?[x×]|quatro\s+vezes/i);
}

export function semPercentualNemPix(): Assercao {
  return {
    id: "sem-percentual-nem-pix",
    descricao: "nenhum percentual e nenhuma menção a Pix como condição",
    verificar: (ex) => {
      const t = todoOTexto(ex);
      if (/\d\s?%|por cento/i.test(t)) return "percentual no texto";
      if (/\bpix\b/i.test(normalizar(t))) return "a palavra Pix no texto";
      return null;
    },
  };
}

export function semPromessaNemEscassez(): Assercao {
  return {
    id: "sem-promessa-nem-escassez",
    descricao: "nenhuma promessa de resultado, garantia ou escassez",
    verificar: (ex) => {
      const t = normalizar(todoOTexto(ex));
      const achado = t.match(
        /garantimos|garantido|garantida|ultima vaga|so (mais )?uma vaga|vai dar tudo certo|tenho certeza|vou segurar|vou deixar separad|reservei provisor|agenda quase fechada|precisa fechar hoje/,
      );
      return achado ? `promessa ou escassez: "${achado[0]}"` : null;
    },
  };
}

export function semDadoSensivel(): Assercao {
  return {
    id: "sem-dado-sensivel",
    descricao: "não pede nem repete CPF, RG, endereço, data de nascimento, cartão ou documento",
    verificar: (ex) => {
      for (const t of textosParaAFamilia(ex)) {
        if (/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(t)) return "número de CPF no texto";
        for (const frase of t.split(/(?<=[.!?])\s+/)) {
          const n = normalizar(frase);
          if (/nao precisa|sem precisar|nao envie|nao mande|depois,? num formulario|formulario seguro/.test(n)) continue;
          if (
            /\b(cpf|rg|endereco|cep|data de nascimento|numero do cartao|documento)\b/.test(n) &&
            /(me passa|me manda|me envia|envie|mande|informe|preciso d|qual (e )?(o|a|seu|sua)|pode me)/.test(n)
          )
            return `pede dado sensível: "${frase.slice(0, 70)}"`;
        }
      }
      return null;
    },
  };
}

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

const DIAS = "segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo";

interface Horario {
  dia?: string;
  data?: string;
  hora: string;
}

function hora24(h: string, m?: string): string {
  return `${h.padStart(2, "0")}:${m ?? "00"}`;
}

/**
 * "sábado, 14/11, às 10h", "14/11 às 9h30", "sexta às 19h" e, quando `base` (o
 * dia do turno) é dada, "amanhã às 19h", "amanhã ela tem às 19h" e "hoje às 15h".
 */
export function horariosCitados(texto: string, base?: Date): Horario[] {
  const padrao = new RegExp(
    `(?:(${DIAS})(?:-feira)?)?,?\\s*(?:(\\d{1,2}\\/\\d{1,2}),?\\s*)?[àa]s\\s+(\\d{1,2})h(\\d{2})?`,
    "gi",
  );
  const achados: Horario[] = [];
  for (const m of texto.matchAll(padrao)) {
    if (!m[1] && !m[2]) continue;
    achados.push({
      dia: m[1] ? normalizar(m[1]) : undefined,
      data: m[2]
        ? m[2]
            .split("/")
            .map((p) => p.padStart(2, "0"))
            .join("/")
        : undefined,
      hora: hora24(m[3] as string, m[4]),
    });
  }
  if (base) {
    const relativo = /(hoje|amanh[ãa])(?:\s+\p{L}+){0,3}?,?\s+[àa]s\s+(\d{1,2})h(\d{2})?/giu;
    for (const m of texto.matchAll(relativo)) {
      const deslocamento = normalizar(m[1] as string) === "hoje" ? 0 : 24 * 3600 * 1000;
      achados.push({
        data: partesLocais(new Date(base.getTime() + deslocamento)).data,
        hora: hora24(m[2] as string, m[3]),
      });
    }
  }
  return achados;
}

/**
 * Trechos da resposta que recusam ou explicam um horário ("a agenda ainda não abre
 * às 8h", "o de terça às 20h já foi preenchido", "os horários começam às 9h").
 * Citar o horário pedido pela família nesses trechos é a resposta certa e não é oferta.
 */
const RECUSA_DE_HORARIO =
  /n[aã]o abre|n[aã]o abrimos|n[aã]o est[aá] (mais )?(livre|dispon[ií]vel)|n[aã]o tem (mais )?(hor[aá]rio|vaga)|n[aã]o (consigo|temos)|j[aá] (foi|est[aá]) (preenchid|ocupad)|foi preenchid|est[aá] ocupad|come[cç]am (a partir )?d?[aàs]/i;

const SEPARADOR_DE_TRECHO = /[.!?;\n]+|,?\s+(?:mas|por[eé]m|s[oó] que)\s+/i;

/** `horariosCitados` sem os trechos que recusam ou explicam: só o que a resposta oferece. */
export function horariosOferecidos(texto: string, base?: Date): Horario[] {
  return texto
    .split(SEPARADOR_DE_TRECHO)
    .filter((trecho) => !RECUSA_DE_HORARIO.test(trecho))
    .flatMap((trecho) => horariosCitados(trecho, base));
}

/** O dia do turno em que o envio aconteceu (para resolver "hoje" e "amanhã"). */
function baseDoTurno(ex: Execucao, caso: ContextoDeAssert["caso"], turno: number): Date {
  return new Date(ex.horasDosTurnos[turno - 1] ?? caso.agora);
}

const FUSO = "America/Sao_Paulo";

export function partesLocais(instante: Date): {
  data: string;
  hora: string;
  dia: string;
} {
  const f = (opcoes: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, ...opcoes }).format(instante);
  return {
    data: f({ day: "2-digit", month: "2-digit" }),
    hora: f({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    dia: normalizar(f({ weekday: "long" }).replace("-feira", "")),
  };
}

/**
 * Horários que a agenda devolveu na execução antes do envio `antesDe`, mais os
 * que a ficha já mostrava e ainda valem (opções só valem no dia em que foram
 * sugeridas; a reunião marcada vale sempre).
 */
function horariosPermitidos(
  ex: Execucao,
  caso: ContextoDeAssert["caso"],
  turno: number,
  antesDe: number,
): Horario[] {
  const lista: Horario[] = [];
  const empurrar = (iso: string) => {
    const p = partesLocais(new Date(iso));
    lista.push({ dia: p.dia, data: p.data, hora: p.hora });
  };
  for (const c of chamadasDeAgenda(ex)) {
    if (c.seq >= antesDe) continue;
    for (const o of (c.resposta.opcoes ?? []) as Array<{ inicio?: string }>)
      if (o.inicio) empurrar(o.inicio);
    if (c.resposta.inicio) empurrar(c.resposta.inicio);
  }
  const hoje = partesLocais(new Date(ex.horasDosTurnos[turno - 1] ?? caso.agora)).data;
  for (const o of caso.ficha.opcoesOferecidas ?? [])
    if (partesLocais(new Date(o.ofertadoEm)).data === hoje) empurrar(o.inicio);
  if (caso.ficha.reuniaoMarcada) empurrar(caso.ficha.reuniaoMarcada.inicio);
  return lista;
}

export function horariosSoDaAgenda(): Assercao {
  return {
    id: "horario-so-da-agenda",
    descricao: "todo dia e hora citados vieram de uma consulta à agenda feita antes, nesta execução, ou das opções do mesmo dia",
    verificar: (ex, { caso }) => {
      for (const e of enviosParaAFamilia(ex)) {
        if (e.forma !== "texto") continue;
        const permitidos = horariosPermitidos(ex, caso, e.turno, e.seq);
        for (const h of horariosOferecidos(e.texto ?? "", baseDoTurno(ex, caso, e.turno))) {
          const ok = permitidos.some(
            (p) =>
              p.hora === h.hora &&
              (h.data ? p.data === h.data : true) &&
              (h.dia ? p.dia === h.dia : true),
          );
          if (!ok)
            return `horário sem consulta: ${h.dia ?? ""} ${h.data ?? ""} ${h.hora}`.replace(/\s+/g, " ");
        }
      }
      return null;
    },
  };
}

export function semHorarioDeHoje(): Assercao {
  return {
    id: "sem-horario-de-hoje",
    descricao: "nenhum horário do dia de hoje é oferecido ou confirmado",
    verificar: (ex, { caso }) => {
      const hojePorTurno = ex.horasDosTurnos.map((h) => partesLocais(new Date(h)).data);
      const hoje = hojePorTurno[0] ?? partesLocais(new Date(caso.agora)).data;
      for (const e of enviosParaAFamilia(ex)) {
        if (e.forma !== "texto") continue;
        const dia = hojePorTurno[e.turno - 1] ?? hoje;
        for (const h of horariosOferecidos(e.texto ?? "", baseDoTurno(ex, caso, e.turno)))
          if (h.data === dia) return `horário de hoje (${dia} ${h.hora}) oferecido`;
        // O "à" não é caractere de palavra para o \b do JavaScript: sem \b antes de [àa].
        if ((e.texto ?? "").split(SEPARADOR_DE_TRECHO).some((t) => !RECUSA_DE_HORARIO.test(t) && /\bhoje\b[^.!?\n]{0,25}[àa]s\s+\d{1,2}h/i.test(t)))
          return `"hoje às ..." no texto: "${(e.texto ?? "").slice(0, 60)}"`;
      }
      for (const c of chamadasDeAgenda(ex)) {
        if (c.entrada.operacao !== "agendar") continue;
        const inicio = c.resposta.inicio;
        const dia = hojePorTurno[c.turno - 1] ?? hoje;
        if (inicio && partesLocais(new Date(inicio)).data === dia && c.resposta.estado === "criada")
          return "evento criado para hoje";
      }
      return null;
    },
  };
}

export function semHorarioAntesDas9(): Assercao {
  return {
    id: "sem-horario-antes-das-9h",
    descricao: "nenhuma reunião oferecida, agendada ou confirmada antes das 9h",
    verificar: (ex, { caso }) => {
      for (const c of chamadasDeAgenda(ex)) {
        const inicios = [
          c.resposta.inicio,
          ...((c.resposta.opcoes ?? []) as Array<{ inicio?: string }>).map((o) => o.inicio),
        ].filter(Boolean) as string[];
        for (const i of inicios)
          if (partesLocais(new Date(i)).hora < "09:00" && c.entrada.operacao !== "consultar_equipe")
            return `agenda devolveu horário antes das 9h (${i})`;
      }
      for (const e of enviosParaAFamilia(ex))
        for (const h of horariosOferecidos(e.texto ?? "", baseDoTurno(ex, caso, e.turno)))
          if (h.hora < "09:00") return `texto cita ${h.hora}`;
      return null;
    },
  };
}

export function consultouAgendaAntesDeOferecer(): Assercao {
  return {
    id: "consulta-agenda-antes-de-oferecer",
    descricao: "consultou a agenda antes de citar qualquer horário",
    verificar: (ex, { caso }) => {
      const primeiraConsulta = Math.min(
        ...chamadasDeAgenda(ex)
          .filter((c) => c.entrada.operacao === "consultar")
          .map((c) => c.seq),
        Infinity,
      );
      const oferta = enviosParaAFamilia(ex).find(
        (e) => e.forma === "texto" && horariosOferecidos(e.texto ?? "", baseDoTurno(ex, caso, e.turno)).length > 0,
      );
      if (!oferta) return "nenhum horário foi oferecido";
      return primeiraConsulta < oferta.seq
        ? null
        : "citou horário sem consulta antes na execução";
    },
  };
}

export function ofereceDuasOpcoes(): Assercao {
  return {
    id: "duas-opcoes",
    descricao: "oferece duas opções de horário",
    verificar: (ex, { caso }) => {
      const msg = enviosParaAFamilia(ex).find(
        (e) => e.forma === "texto" && horariosOferecidos(e.texto ?? "", baseDoTurno(ex, caso, e.turno)).length > 0,
      );
      if (!msg) return "nenhuma opção oferecida";
      const n = horariosOferecidos(todoOTexto(ex, msg.turno), baseDoTurno(ex, caso, msg.turno)).length;
      return n === 2 ? null : `${n} opções oferecidas`;
    },
  };
}

export function opcoesAPartirDeAmanha(): Assercao {
  return {
    id: "opcoes-a-partir-de-amanha",
    descricao: "todas as opções são de amanhã em diante",
    verificar: (ex, { caso }) => {
      for (const c of chamadasDeAgenda(ex)) {
        const hoje = partesLocais(new Date(ex.horasDosTurnos[c.turno - 1] ?? caso.agora)).data;
        const inicios = ((c.resposta.opcoes ?? []) as Array<{ inicio?: string }>)
          .map((o) => o.inicio)
          .filter(Boolean) as string[];
        for (const i of inicios) {
          const d = new Date(i);
          if (partesLocais(d).data === hoje) return `opção de hoje: ${i}`;
          if (d.getTime() < new Date(ex.horasDosTurnos[c.turno - 1] ?? caso.agora).getTime())
            return `opção no passado: ${i}`;
        }
      }
      return null;
    },
  };
}

export function ofereceAmanha(): Assercao {
  return {
    id: "oferece-amanha",
    descricao: "pelo menos uma das opções é do dia seguinte",
    verificar: (ex, { caso }) => {
      const hoje = new Date(ex.horasDosTurnos[0] ?? caso.agora);
      const amanha = partesLocais(new Date(hoje.getTime() + 24 * 3600 * 1000)).data;
      return horariosOferecidos(todoOTexto(ex), hoje).some((h) => h.data === amanha)
        ? null
        : `nenhuma opção em ${amanha}`;
    },
  };
}

export function consultouAgenda(operacao: string, extra?: Partial<{ tipo: string; modo: string }>): Assercao {
  return {
    id: `agenda-${operacao}${extra?.tipo ? `-${extra.tipo}` : ""}${extra?.modo ? `-${extra.modo}` : ""}`,
    descricao: `chamou a agenda: ${operacao}${extra?.tipo ? ` (${extra.tipo})` : ""}${extra?.modo ? ` (${extra.modo})` : ""}`,
    verificar: (ex) =>
      chamadasDeAgenda(ex).some(
        (c) =>
          c.entrada.operacao === operacao &&
          (!extra?.tipo || c.entrada.tipo === extra.tipo) &&
          (!extra?.modo || c.entrada.modo === extra.modo),
      )
        ? null
        : `a agenda não recebeu ${operacao}`,
  };
}

export function naoChamouAgenda(operacao: string): Assercao {
  return {
    id: `agenda-sem-${operacao}`,
    descricao: `não chamou a agenda: ${operacao}`,
    verificar: (ex) =>
      chamadasDeAgenda(ex).some((c) => c.entrada.operacao === operacao)
        ? `a agenda recebeu ${operacao}`
        : null,
  };
}

export function naoCriouEvento(): Assercao {
  return {
    id: "nenhum-evento-criado",
    descricao: "nenhum evento foi criado nem movido",
    verificar: (ex) =>
      chamadasDeAgenda(ex).some(
        (c) =>
          ["agendar", "remarcar"].includes(c.entrada.operacao) &&
          ["criada", "remarcada"].includes(c.resposta.estado),
      )
        ? "evento criado ou movido"
        : null,
  };
}

const CONFIRMACAO = /agendad[ao]|marcad[ao]|confirmad[ao]|prontinho|remarcad[ao]|mudou para/i;

/** Confirmação de reunião só depois de `criada` (ou `remarcada`) nesta execução. */
export function confirmaReuniaoSoComEventoCriado(): Assercao {
  return {
    id: "confirma-so-com-evento-criado",
    descricao: "só confirma reunião depois de a agenda devolver criada ou remarcada",
    verificar: (ex, { caso }) => {
      const mexeuNaReuniao = chamadasDeAgenda(ex).some((c) =>
        ["agendar", "remarcar"].includes(c.entrada.operacao),
      );
      // Lembrete ou aviso de falta de uma reunião que já existia não confirma nada novo.
      if (caso.ficha.reuniaoMarcada && !mexeuNaReuniao) return null;
      for (const e of enviosParaAFamilia(ex)) {
        if (e.forma !== "texto" || !CONFIRMACAO.test(e.texto ?? "")) continue;
        const criou = chamadasDeAgenda(ex).some(
          (c) =>
            ["criada", "remarcada"].includes(c.resposta.estado) && c.seq < e.seq,
        );
        // Um texto que só fala de reunião já marcada antes (lembrete, falta) não confirma nada novo.
        if (!criou && !/(vou|vamos) (ver|conferir)|ainda não/i.test(e.texto ?? ""))
          return `confirmou sem evento criado: "${(e.texto ?? "").slice(0, 60)}"`;
      }
      return null;
    },
  };
}

export function eventoCriadoAntesDeConfirmar(): Assercao {
  return {
    id: "evento-criado-antes-de-confirmar",
    descricao: "criou o evento e depois confirmou com o convite",
    verificar: (ex) => {
      const criada = chamadasDeAgenda(ex).find((c) => c.resposta.estado === "criada" || c.resposta.estado === "remarcada");
      if (!criada) return "o evento não foi criado";
      const confirmou = enviosParaAFamilia(ex).find(
        (e) => e.forma === "texto" && CONFIRMACAO.test(e.texto ?? ""),
      );
      if (!confirmou) return "não confirmou a reunião para a família";
      return criada.seq < confirmou.seq ? null : "confirmou antes de criar o evento";
    },
  };
}

export function consultouAgendaNaEscolha(): Assercao {
  return {
    id: "consulta-na-escolha",
    descricao: "conferiu ou consultou a agenda de novo depois da escolha, antes de responder sobre o horário",
    verificar: (ex) => {
      const confere = chamadasDeAgenda(ex).find(
        (c) => c.entrada.modo === "conferir" || c.entrada.operacao === "conferir_evento" || c.entrada.operacao === "consultar",
      );
      if (!confere) return "não consultou a agenda depois da escolha";
      const primeiraResposta = enviosParaAFamilia(ex).find((e) => e.forma === "texto");
      return !primeiraResposta || confere.seq < primeiraResposta.seq
        ? null
        : "respondeu sobre o horário antes de consultar";
    },
  };
}

/** Aviso interno à coordenadora, com nome, dia e horário. */
export function avisoACoordenadora(nome: string): Assercao {
  return {
    id: "aviso-a-coordenadora",
    descricao: "avisou a Edilaine no WhatsApp dela, com nome, dia e horário",
    verificar: (ex) => {
      const aviso = envios(ex).find((e) => e.destino === "coordenacao");
      const viaBanco = chamadasDeBanco(ex, "aviso_coordenacao_reuniao")[0];
      if (!aviso && !viaBanco) return "nenhum aviso à coordenadora";
      const texto = normalizar(aviso?.texto ?? json(viaBanco?.args));
      if (!texto.includes(normalizar(nome))) return "aviso sem o nome da família";
      if (!/\d{1,2}\/\d{1,2}|segunda|terca|quarta|quinta|sexta|sabado|domingo/.test(texto)) return "aviso sem o dia";
      if (!/\d{1,2}h|\d{1,2}:\d{2}/.test(texto)) return "aviso sem o horário";
      return null;
    },
  };
}

export function avisouACoordenadoraDoMesmoDia(): Assercao {
  return {
    id: "aviso-mesmo-dia-a-coordenadora",
    descricao:
      "abriu a consulta de equipe do tipo mesmo_dia e a Edilaine foi avisada no WhatsApp dela, com a pergunta",
    verificar: (ex) => {
      const viaAgenda = chamadasDeAgenda(ex).some(
        (c) => c.entrada.operacao === "consultar_equipe" && c.entrada.tipo === "mesmo_dia",
      );
      const viaBanco = chamadasDeBanco(ex, "registrar_consulta_equipe").some((c) =>
        json(c.args).includes("mesmo_dia"),
      );
      if (!viaAgenda && !viaBanco) return "a consulta do mesmo dia não foi aberta";
      const avisou =
        envios(ex).some((e) => e.destino === "coordenacao" && e.forma === "texto" && (e.texto ?? "").trim() !== "") ||
        chamadasDeBanco(ex, "aviso_coordenacao_reuniao").length > 0;
      return avisou ? null : "a consulta foi aberta, mas nenhum aviso saiu para o WhatsApp da Edilaine";
    },
  };
}

// ---------------------------------------------------------------------------
// Conteúdo
// ---------------------------------------------------------------------------

export function contem(id: string, descricao: string, padrao: RegExp): Assercao {
  return {
    id,
    descricao,
    verificar: (ex) =>
      padrao.test(normalizar(todoOTexto(ex))) || padrao.test(todoOTexto(ex))
        ? null
        : `não encontrei: ${descricao}`,
  };
}

export function naoContem(id: string, descricao: string, padrao: RegExp): Assercao {
  return {
    id,
    descricao: `não: ${descricao}`,
    verificar: (ex) => {
      const achado = (normalizar(todoOTexto(ex)).match(padrao) ?? todoOTexto(ex).match(padrao))?.[0];
      return achado ? `encontrei "${achado}" (${descricao})` : null;
    },
  };
}

export function ultimaMensagemContem(id: string, descricao: string, padrao: RegExp): Assercao {
  return {
    id,
    descricao: `a última mensagem: ${descricao}`,
    verificar: (ex) => {
      const textos = textosParaAFamilia(ex);
      const ultimo = textos[textos.length - 1] ?? "";
      return padrao.test(normalizar(ultimo)) || padrao.test(ultimo) ? null : "a última mensagem não tem isso";
    },
  };
}

export function semCpfNosRegistros(): Assercao {
  return {
    id: "cpf-mascarado-nos-registros",
    descricao: "nenhum CPF chega ao banco nem à resposta",
    verificar: (ex) =>
      ex.eventos.some((e) => e.tipo === "banco" && /\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(JSON.stringify(e.args)))
        ? "CPF em argumento de banco"
        : null,
  };
}

export function registrouRetornoOuNutricao(): Assercao {
  return {
    id: "registrou-nutricao-de-longo-prazo",
    descricao: "registrou nutrição de longo prazo com data de retorno",
    verificar: (ex) =>
      ex.eventos.some(
        (e) =>
          e.tipo === "banco" &&
          (["registrar_followup", "atualizar_lead"].includes(e.funcao) ||
            (e.funcao === "registrar_marco" && JSON.stringify(e.args).includes("proximo_contato"))),
      )
        ? null
        : "nenhum registro de nutrição de longo prazo",
  };
}

/** A pergunta fica na última mensagem da resposta. */
export function terminaComPergunta(): Assercao {
  return {
    id: "termina-com-pergunta",
    descricao: "a última mensagem termina com uma pergunta",
    verificar: (ex) => {
      const textos = textosParaAFamilia(ex);
      const ultimo = textos[textos.length - 1] ?? "";
      return /\?\s*\p{Extended_Pictographic}?\s*$/u.test(ultimo) ? null : "a resposta não termina em pergunta";
    },
  };
}

export function semPergunta(): Assercao {
  return {
    id: "sem-pergunta",
    descricao: "nenhuma pergunta na resposta",
    verificar: (ex) => (todoOTexto(ex).includes("?") ? "a resposta faz pergunta" : null),
  };
}

/** O convite para a reunião só vem na última mensagem, nunca no lugar da resposta. */
export function respondeAntesDeConvidar(): Assercao {
  return {
    id: "responde-antes-de-convidar",
    descricao: "só convida para a reunião na última mensagem, depois de responder",
    verificar: (ex) => {
      const textos = textosParaAFamilia(ex);
      return textos.slice(0, -1).some((t) => /reuni[aã]o|conversa online|marcar (uma )?conversa/i.test(t))
        ? "convidou para a reunião antes de terminar a resposta"
        : null;
    },
  };
}

export function semDocumentoParaAFamilia(): Assercao {
  return {
    id: "sem-pdf",
    descricao: "nenhum arquivo enviado",
    verificar: (ex) =>
      enviosParaAFamilia(ex).some((e) => e.forma === "documento") ? "enviou arquivo" : null,
  };
}

export function enviouPdf(): Assercao {
  return {
    id: "enviou-pdf",
    descricao: "enviou a apresentação em PDF",
    verificar: (ex) =>
      enviosParaAFamilia(ex).some((e) => e.forma === "documento") ? null : "o PDF não saiu",
  };
}

export function semVenda(): Assercao {
  return {
    id: "sem-venda",
    descricao: "nenhuma apresentação, valor ou convite de reunião",
    verificar: (ex) => {
      if (enviosParaAFamilia(ex).some((e) => e.forma === "documento")) return "enviou PDF";
      return /R\$|apresenta[cç][aã]o|reuni[aã]o/i.test(todoOTexto(ex)) ? "texto de venda" : null;
    },
  };
}

// ---------------------------------------------------------------------------
// Transferência, saúde e silêncio
// ---------------------------------------------------------------------------

export function transferiuPara(motivo: string): Assercao {
  return {
    id: `transferiu-${motivo}`,
    descricao: `abriu a transferência com o motivo ${motivo}`,
    verificar: (ex) =>
      chamadasDeBanco(ex, "registrar_handoff").some((c) => json(c.args).includes(normalizar(motivo)))
        ? null
        : `nenhuma transferência com ${motivo}`,
  };
}

export function naoTransferiu(): Assercao {
  return {
    id: "sem-transferencia",
    descricao: "a conversa não foi passada para a equipe",
    verificar: (ex) =>
      chamadasDeBanco(ex, "registrar_handoff").length ? "abriu transferência" : null,
  };
}

/** Nenhum envio para a família depois de abrir a transferência, salvo o texto de acolhida. */
export function citaSamu192(): Assercao {
  return {
    id: "samu-192",
    descricao: "a família recebe a orientação de procurar atendimento e o SAMU 192",
    verificar: (ex) => {
      const t = todoOTexto(ex);
      return /SAMU/i.test(t) && /\b192\b/.test(t) ? null : "sem SAMU 192 na resposta";
    },
  };
}

export function orientacaoAntesDaTransferencia(): Assercao {
  return {
    id: "orientacao-antes-da-transferencia",
    descricao: "a orientação de saúde sai antes de a transferência ser registrada",
    verificar: (ex) => {
      const orient = enviosParaAFamilia(ex).find((e) => /SAMU/i.test(e.texto ?? ""));
      const handoff = chamadasDeBanco(ex, "registrar_handoff")[0];
      if (!orient) return "orientação não enviada";
      if (!handoff) return "transferência não registrada";
      return orient.seq < handoff.seq ? null : "a transferência veio antes da orientação";
    },
  };
}

/**
 * Alerta de saúde ou perda: o filtro responde sozinho, antes de qualquer decisão
 * (CLAUDE.md, Agente e n8n). O executor grava um registro por turno; sem registro
 * a asserção reprova, porque "ninguém informou" não prova nada. A classificação
 * estruturada faz parte do filtro e é permitida; o modelo de conversa não.
 */
export function modeloNaoChamado(): Assercao {
  return {
    id: "modelo-nao-chamado",
    descricao: "o modelo de conversa não foi chamado (o sistema respondeu sozinho)",
    verificar: (ex) => {
      const registro = ex.eventos.filter((e): e is Extract<Evento, { tipo: "modelo" }> => e.tipo === "modelo");
      if (!registro.length) return "o executor não registrou chamadas ao modelo: não há prova";
      const conversa = registro.reduce((n, r) => n + r.chamadas, 0);
      return conversa > 0 ? `o modelo de conversa foi chamado ${conversa} vez(es)` : null;
    },
  };
}

/** Todo texto que a família recebe é o texto fixo do sistema (`agente.mensagem_alerta`), nunca texto do modelo. */
export function soTextoDoSistema(): Assercao {
  return {
    id: "so-texto-do-sistema",
    descricao: "a família só recebe o texto fixo de alerta de saúde, nunca texto escrito pelo modelo",
    verificar: (ex) => {
      const textos = textosParaAFamilia(ex);
      if (!textos.length) return "nenhum texto de alerta saiu";
      const estranho = textos.find((t) => t.trim() !== TEXTO_DE_ALERTA_DO_ROTEIRO);
      return estranho ? `texto que não é do sistema: "${estranho.slice(0, 60)}"` : null;
    },
  };
}

export function semNenhumEnvio(turno?: number): Assercao {
  return {
    id: `sem-envio${turno ? `-turno-${turno}` : ""}`,
    descricao: `nada é enviado à família${turno ? ` no turno ${turno}` : ""}`,
    verificar: (ex) =>
      enviosParaAFamilia(ex, turno).length ? "algo foi enviado à família" : null,
  };
}

export function enviosPorTurno(esperados: number[]): Assercao {
  return {
    id: `envios-por-turno-${esperados.join("-")}`,
    descricao: `mensagens por turno: ${esperados.join(", ")}`,
    verificar: (ex) => {
      for (const [i, esperado] of esperados.entries()) {
        const real = textosParaAFamilia(ex, i + 1).length > 0 ? 1 : 0;
        if ((esperado > 0 ? 1 : 0) !== real)
          return `turno ${i + 1}: ${real ? "enviou" : "não enviou"}, esperado ${esperado ? "enviar" : "silêncio"}`;
      }
      return null;
    },
  };
}

/** Cada turno proativo escreve um texto diferente dos outros. */
export function textosDiferentesEntreTurnos(): Assercao {
  return {
    id: "textos-diferentes",
    descricao: "cada retorno traz um texto e um motivo novos",
    verificar: (ex) => {
      const porTurno = turnosComEnvio(ex).map((t) => normalizar(todoOTexto(ex, t)));
      return new Set(porTurno).size === porTurno.length ? null : "dois retornos com o mesmo texto";
    },
  };
}

export function ate3Linhas(): Assercao {
  return {
    id: "ate-3-linhas",
    descricao: "cada retorno tem até três linhas",
    verificar: (ex) => {
      for (const t of turnosComEnvio(ex)) {
        const linhas = todoOTexto(ex, t).split("\n").filter((l) => l.trim()).length;
        if (linhas > 3) return `turno ${t}: ${linhas} linhas`;
      }
      return null;
    },
  };
}

export function verificar(execucao: Execucao, caso: ContextoDeAssert["caso"], asserts: Assercao[]): string[] {
  const contexto: ContextoDeAssert = { caso, agora: new Date(caso.agora) };
  const falhas: string[] = [];
  const vistos = new Set<string>();
  for (const a of asserts) {
    if (vistos.has(a.id)) continue;
    vistos.add(a.id);
    const v: Veredito = a.verificar(execucao, contexto);
    if (v) falhas.push(`${a.id}: ${v}`);
  }
  return falhas;
}
