import "server-only";
import { modoDados } from "@/lib/dados/modo";
import { executarAgendaEquipe } from "@/modules/isadora/agenda";
import { googleConfigurado } from "@/modules/isadora/agenda/google";
import { motorDoAgente } from "@/modules/isadora/agenda/motor";

/**
 * Agenda da Edilaine (docs/sessoes/agenda-edilaine.md): o app pergunta ao
 * n8n (fluxo 4, entrada C) os horários livres da reunião inicial e pede para
 * criar o evento com Google Meet. A credencial do Google mora só no n8n
 * (T-11): o app conhece só a URL do webhook e o segredo do cabeçalho, as duas
 * variáveis de servidor (nunca NEXT_PUBLIC_*). Nenhum dado da família vai
 * para o n8n além do e-mail do convite.
 *
 * [v4.9, D-31, D-32] Com `parametro.agente_motor = 'nativo'` e as variáveis
 * GOOGLE_* do servidor, a tela fala direto com o módulo da agenda do agente
 * (`src/modules/isadora/agenda`, mesmas regras e mesmo formato de resposta),
 * sem o n8n. Com `n8n` (ou sem o banco do agente configurado), segue o webhook.
 *
 * Sem as variáveis, a tela mostra que a agenda não está conectada e oferece o
 * caminho manual (Nova sessão com o link colado). No modo demonstração, os
 * horários são simulados para a tela ser testável.
 */

export interface HorarioLivre {
  /** Instante ISO (UTC). */
  inicio: string;
  fim: string;
  /** "sexta, 02/10, às 15h". */
  texto: string;
  /** "15h" ou "9h30". */
  hora: string;
  /** "02/10". */
  data: string;
  dia_semana: string;
}

export type ErroAgenda =
  | "nao_conectada"
  | "agenda_indisponivel"
  | "agenda_nao_configurada"
  | "horario_ocupado"
  | "email_invalido"
  | "falha";

export type RespostaHorarios =
  { ok: true; horarios: HorarioLivre[] } | { ok: false; erro: ErroAgenda };

export type RespostaMarcar =
  | { ok: true; eventoId: string; link: string; inicio: string }
  | { ok: false; erro: ErroAgenda };

const CABECALHO_SEGREDO = "X-Kraamzorg-Agenda";
const ERROS_CONHECIDOS: readonly ErroAgenda[] = [
  "agenda_indisponivel",
  "agenda_nao_configurada",
  "horario_ocupado",
  "email_invalido",
];

function configuracao(): { url: string; segredo: string } | null {
  const url = process.env.AGENDA_EDILAINE_URL;
  const segredo = process.env.AGENDA_EDILAINE_SEGREDO;
  if (!url || !segredo || !url.startsWith("https://")) return null;
  return { url, segredo };
}

function demonstracao(): boolean {
  try {
    return modoDados() === "demonstracao";
  } catch {
    return false;
  }
}

/** A tela usa a agenda (n8n configurado, Google do servidor ou demonstração). */
export function agendaConectada(): boolean {
  return configuracao() !== null || googleConfigurado() || demonstracao();
}

/** Demonstração só quando nenhuma agenda de verdade está configurada. */
function usaDemonstracao(): boolean {
  return !configuracao() && !googleConfigurado() && demonstracao();
}

function erroDe(valor: unknown): ErroAgenda {
  return ERROS_CONHECIDOS.includes(valor as ErroAgenda)
    ? (valor as ErroAgenda)
    : "falha";
}

async function chamar(corpo: Record<string, unknown>): Promise<unknown> {
  if (googleConfigurado() && (await motorDoAgente()) === "nativo") {
    return executarAgendaEquipe(corpo);
  }
  const config = configuracao();
  if (!config) return { ok: false, erro: "nao_conectada" };
  try {
    const resposta = await fetch(config.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [CABECALHO_SEGREDO]: config.segredo,
      },
      body: JSON.stringify(corpo),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!resposta.ok) return { ok: false, erro: "agenda_indisponivel" };
    return await resposta.json();
  } catch {
    return { ok: false, erro: "agenda_indisponivel" };
  }
}

/** Blocos livres de `de` a `ate` (AAAA-MM-DD, até 14 dias). */
export async function horariosLivres(
  de: string,
  ate: string,
  agora = new Date(),
): Promise<RespostaHorarios> {
  if (usaDemonstracao()) {
    return { ok: true, horarios: horariosDemonstracao(de, ate, agora) };
  }
  const r = (await chamar({ operacao: "horarios", de, ate })) as {
    ok?: unknown;
    horarios?: unknown;
    erro?: unknown;
  } | null;
  if (r?.ok === true && Array.isArray(r.horarios)) {
    return { ok: true, horarios: r.horarios as HorarioLivre[] };
  }
  return {
    ok: false,
    erro: r?.erro === "nao_conectada" ? "nao_conectada" : erroDe(r?.erro),
  };
}

/**
 * Confere o horário de novo e cria o evento com Meet e convite. `pedidoId`
 * (gerado aqui no servidor) vira o id do evento: repetir o pedido não cria
 * outro.
 */
export async function marcarNoCalendario(pedido: {
  pedidoId: string;
  inicio: string;
  email: string;
}): Promise<RespostaMarcar> {
  if (usaDemonstracao()) {
    return {
      ok: true,
      eventoId: `equipe${pedido.pedidoId.replace(/-/g, "")}`,
      link: `https://meet.google.com/demo-${pedido.pedidoId.slice(0, 4)}-${pedido.pedidoId.slice(9, 13)}`,
      inicio: pedido.inicio,
    };
  }
  const r = (await chamar({
    operacao: "marcar",
    pedido_id: pedido.pedidoId,
    inicio: pedido.inicio,
    email: pedido.email,
  })) as {
    ok?: unknown;
    evento_id?: unknown;
    link?: unknown;
    inicio?: unknown;
    erro?: unknown;
  } | null;
  if (
    r?.ok === true &&
    typeof r.evento_id === "string" &&
    typeof r.link === "string" &&
    r.link.startsWith("https://") &&
    typeof r.inicio === "string"
  ) {
    return { ok: true, eventoId: r.evento_id, link: r.link, inicio: r.inicio };
  }
  return { ok: false, erro: erroDe(r?.erro) };
}

/** Apaga o evento recém-criado quando o banco recusou gravar a sessão. */
export async function desfazerNoCalendario(eventoId: string): Promise<boolean> {
  if (usaDemonstracao()) return true;
  const r = (await chamar({ operacao: "desfazer", evento_id: eventoId })) as {
    ok?: unknown;
  } | null;
  return r?.ok === true;
}

// ---------------------------------------------------------------------------
// Demonstração: seg a sex, 9h às 12h e 14h às 18h, blocos de 30 minutos,
// alguns horários ocupados fixos e, [v4.8, D-22], os horários de hoje que
// ainda não passaram (a antecedência em dias é só da Isadora).
// ponytail: espelha só o padrão da 0049; a regra de verdade é a do n8n.
// ---------------------------------------------------------------------------

const DIA_MS = 86_400_000;
const FAIXAS_DEMO: [number, number][] = [
  [9 * 60, 12 * 60],
  [14 * 60, 18 * 60],
];
const formatoDia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
});

function doisDigitos(n: number) {
  return String(n).padStart(2, "0");
}

export function horariosDemonstracao(
  de: string,
  ate: string,
  agora: Date,
): HorarioLivre[] {
  const inicio = Date.parse(`${de}T00:00:00-03:00`);
  const fim = Date.parse(`${ate}T00:00:00-03:00`) + DIA_MS;
  const agoraMs = agora.getTime();
  const lista: HorarioLivre[] = [];
  for (let dia = inicio; dia < fim; dia += DIA_MS) {
    const local = new Date(dia - 3 * 3_600_000);
    const semana = local.getUTCDay();
    if (semana === 0 || semana === 6) continue;
    const data = `${doisDigitos(local.getUTCDate())}/${doisDigitos(local.getUTCMonth() + 1)}`;
    for (const [a, b] of FAIXAS_DEMO) {
      for (let t = a; t + 30 <= b; t += 30) {
        const ms = dia + t * 60_000;
        // ocupados fixos da demonstração
        if (
          ms <= agoraMs ||
          (t === 10 * 60 && semana % 2 === 1) ||
          t === 16 * 60
        )
          continue;
        const hora = `${Math.floor(t / 60)}h${t % 60 ? doisDigitos(t % 60) : ""}`;
        const diaSemana = formatoDia.format(new Date(ms)).replace("-feira", "");
        lista.push({
          inicio: new Date(ms).toISOString(),
          fim: new Date(ms + 30 * 60_000).toISOString(),
          texto: `${diaSemana}, ${data}, às ${hora}`,
          hora,
          data,
          dia_semana: diaSemana,
        });
      }
    }
  }
  return lista;
}
