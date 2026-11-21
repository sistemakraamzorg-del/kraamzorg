import "server-only";
import {
  calcularEquipe,
  lerCriacaoEquipe,
  lerExclusaoEquipe,
  lerParametrosEquipe,
  montarRespostaEquipe,
  normalizarPedidoEquipe,
  prepararConsultaEquipe,
} from "../../../../n8n/src/code/agenda-equipe.js";
import { chamarBanco, contextoDaAgenda, type ContextoAgenda, type DepsAgenda } from "./contexto";

/**
 * [v4.9] Agenda da equipe (entrada C do fluxo 4, tela "Agenda da Edilaine"),
 * sem o n8n: mesmas regras de `n8n/src/code/agenda-equipe.js`, mesmo formato de
 * resposta do webhook (`{ ok, estado, horarios | evento_id, link, ... }`).
 * Três operações do corpo: `horarios`, `marcar` e `desfazer`. Quem grava a
 * sessão de venda é o app (`api.agendar_sessao_venda`); aqui só o Google e os
 * parâmetros de agenda. Nenhum dado da família entra.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Estado = Record<string, any>;

export async function executarAgendaEquipe(
  corpo: Record<string, unknown>,
  deps: DepsAgenda = {},
): Promise<Record<string, unknown>> {
  const c = contextoDaAgenda(deps);
  try {
    return await rodar(corpo, c);
  } catch {
    return { ok: false, erro: "falha_interna" };
  }
}

async function rodar(corpo: Record<string, unknown>, c: ContextoAgenda): Promise<Record<string, unknown>> {
  const { calendarioReuniao, calendariosOcupacao } = c.google.config;
  const { cliente } = c.google;
  let e: Estado = normalizarPedidoEquipe({ body: corpo }, { agora: c.agora().toISOString() });

  if (e.rota === "parametros") {
    e = lerParametrosEquipe(e, await chamarBanco(c.banco, "parametros_agenda", []));
  }

  if (e.rota === "consultar") {
    const itens: Estado[] = prepararConsultaEquipe(e, { calendarios: calendariosOcupacao });
    const primeiro = itens[0];
    const ocupados = primeiro
      ? await cliente.ocupado(calendariosOcupacao, primeiro.time_min, primeiro.time_max)
      : [{ error: "google_nao_configurado" }];
    // Agenda livre não tem intervalo ocupado; o n8n sempre entregava um item
    // (`alwaysOutputData`), e `calcularEquipe` trata lista vazia como falha.
    e = calcularEquipe(primeiro?.estado ?? e, ocupados.length > 0 ? ocupados : [{}]);
  }

  if (e.rota === "criar") {
    const base = e;
    e = lerCriacaoEquipe(base, await cliente.criarEvento(calendarioReuniao, base.evento));
    if (e.rota === "recuperar") {
      e = lerCriacaoEquipe(e, await cliente.obterEvento(calendarioReuniao, base.evento.evento_id), { recuperando: true });
    }
  }

  // Compensar (o evento que este pedido criou e não se confirmou) e desfazer
  // (pedido do app) apagam por aqui; evento que já não existe conta como apagado.
  if (e.rota === "compensar" || e.rota === "desfazer") {
    const id = e.rota === "desfazer" ? e.evento_id : e.evento.evento_id;
    e = lerExclusaoEquipe(e, await cliente.apagarEvento(calendarioReuniao, id));
  }

  return montarRespostaEquipe(e);
}
