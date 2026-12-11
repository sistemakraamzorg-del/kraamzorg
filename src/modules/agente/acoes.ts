"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { EstadoAcaoAgente } from "./estado-acoes";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import {
  assumirConversa,
  assumirTransferencia,
  marcarNaoLead,
  pausarConversa,
  reenviarNotificacaoHandoff,
  resolverTransferencia,
  retomarAgenteComercial,
  retomarPausaManual,
} from "./repositorio";
import { CLASSIFICACOES_NAO_LEAD } from "./loja-extra";
import { refrescarIsadora, type ResultadoRefresh } from "@/modules/isadora/refresh";
import { DESFECHOS_TRANSFERENCIA } from "./tipos";

/**
 * Ações do agente no CRM (P27 item 1 e 2, protótipos `comercial-conversas`,
 * `comercial-conversa` e `comercial-inicio`): assumir e resolver
 * transferência, pausar e retomar a Isadora, marcar como não lead. Uma
 * sessão só (`"use server"`) para as três telas (`conversas`,
 * `transferencias` e a rota `[id]`), porque a mesma ação nasce em mais de
 * um lugar (por exemplo "Assumir conversa" está na fila e na lista).
 */

function mensagemErro(erro: unknown, contexto: string): string {
  if (erro instanceof ErroRepositorio) {
    if (erro.codigo === "sem_permissao") {
      return "Seu acesso não permite fazer isso. Se deveria permitir, entre de novo com o código do aplicativo de verificação e tente outra vez.";
    }
    if (erro.codigo === "nao_encontrado") {
      return "Essa conversa não está mais disponível. Atualize a tela.";
    }
    if (erro.codigo === "recusado") {
      return `Não deu para ${contexto}. Atualize a tela e confira o estado atual.`;
    }
    if (erro.codigo === "funcao_pendente") {
      return "Esta ação ainda não está disponível no sistema. Nada foi alterado; avise a equipe técnica.";
    }
  }
  return `Não foi possível ${contexto} agora. Tente de novo em instantes.`;
}

function revalidarTelas(conversaId?: string) {
  revalidatePath("/conversas");
  revalidatePath("/transferencias");
  revalidatePath("/inicio");
  if (conversaId) revalidatePath(`/conversas/${conversaId}`);
}

const campoTransferenciaId = z
  .string()
  .min(1, "Falta saber qual transferência é essa.");
const campoConversaId = z.string().min(1, "Falta saber qual conversa é essa.");

/**
 * "Assumir conversa" na fila de transferências (fluxos.md, fluxo E, item
 * 3): grava quem assumiu e a hora e abre a conversa. Assumiu, a Isadora sai
 * de vez (Auditoria 2, item 40): o gatilho do banco põe a conversa em
 * `humano_comercial` na mesma escrita, e só "Devolver à Isadora" a traz de
 * volta. Com `abrirConversa=1` (vindo da fila), leva direto para a conversa.
 */
export async function acaoAssumirTransferencia(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/transferencias");
  const id = campoTransferenciaId.safeParse(formulario.get("transferenciaId"));
  if (!id.success) return { erro: id.error.issues[0]?.message };
  const conversaId = String(formulario.get("conversaId") ?? "");

  try {
    await assumirTransferencia(id.data);
  } catch (erro) {
    return { erro: mensagemErro(erro, "assumir a conversa") };
  }

  revalidarTelas(conversaId);
  if (conversaId && formulario.get("abrirConversa") === "1") {
    redirect(`/conversas/${conversaId}`);
  }
  return { sucesso: TEXTO_ASSUMIU };
}

const TEXTO_ASSUMIU =
  "Você assumiu a conversa. A Isadora não volta a responder aqui, a não ser que você toque em Devolver à Isadora.";

const esquemaPausar = z.object({
  conversaId: campoConversaId,
  origem: z.enum(["assumir", "pausar"]),
});

/**
 * "Assumir conversa" (sem handoff aberto) e "Pausar a Isadora" (C5):
 * assumir tira a Isadora de vez (`api.assumir_conversa`); pausar é com
 * prazo (`api.pausar_conversa`).
 */
export async function acaoPausarConversa(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/conversas");
  const dados = esquemaPausar.safeParse({
    conversaId: formulario.get("conversaId"),
    origem: formulario.get("origem"),
  });
  if (!dados.success) return { erro: dados.error.issues[0]?.message };
  const assumir = dados.data.origem === "assumir";

  try {
    if (assumir) await assumirConversa(dados.data.conversaId);
    else await pausarConversa(dados.data.conversaId);
  } catch (erro) {
    return {
      erro: mensagemErro(
        erro,
        assumir ? "assumir a conversa" : "pausar a Isadora",
      ),
    };
  }

  revalidarTelas(dados.data.conversaId);
  return {
    sucesso: assumir ? TEXTO_ASSUMIU : "Isadora pausada nesta conversa.",
  };
}

/** "Devolver agora" de uma pausa manual (lead ainda não qualificado). */
export async function acaoRetomarPausaManual(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/conversas");
  const id = campoConversaId.safeParse(formulario.get("conversaId"));
  if (!id.success) return { erro: id.error.issues[0]?.message };

  try {
    await retomarPausaManual(id.data);
  } catch (erro) {
    return { erro: mensagemErro(erro, "devolver a conversa para a Isadora") };
  }

  const refresh = await refrescarIsadora(id.data);
  revalidarTelas(id.data);
  return { sucesso: textoDevolucao(refresh) };
}

/** [v5 7.6] O que a equipe lê depois de devolver: se a Isadora já vai responder ou se espera a família. */
function textoDevolucao(refresh: ResultadoRefresh): string {
  return refresh === "vai_responder"
    ? "Você devolveu a conversa. A Isadora já está respondendo a última mensagem da família."
    : "Você devolveu a conversa. A Isadora responde a partir da próxima mensagem da família.";
}

/**
 * "Devolver à Isadora" (PRD 11.7, D-17): só sai de `humano_comercial` por
 * aqui, nunca por "Marcar como resolvida". Confirmação fica na tela
 * (folha), o texto já avisa que a Isadora só responde a partir da próxima
 * mensagem da família.
 */
export async function acaoRetomarAgenteComercial(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/conversas");
  const id = campoConversaId.safeParse(formulario.get("conversaId"));
  if (!id.success) return { erro: id.error.issues[0]?.message };

  try {
    await retomarAgenteComercial(id.data);
  } catch (erro) {
    return { erro: mensagemErro(erro, "devolver a conversa para a Isadora") };
  }

  const refresh = await refrescarIsadora(id.data);
  revalidarTelas(id.data);
  return { sucesso: textoDevolucao(refresh) };
}

const esquemaNaoLead = z.object({
  conversaId: campoConversaId,
  classificacao: z.enum(
    CLASSIFICACOES_NAO_LEAD as unknown as [string, ...string[]],
  ),
});

/** "Marcar como não lead" (P27 item 1). */
export async function acaoMarcarNaoLead(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/conversas");
  const dados = esquemaNaoLead.safeParse({
    conversaId: formulario.get("conversaId"),
    classificacao: formulario.get("classificacao"),
  });
  if (!dados.success) {
    return { erro: dados.error.issues[0]?.message ?? "Escolha uma opção." };
  }

  try {
    await marcarNaoLead(
      dados.data.conversaId,
      dados.data.classificacao as (typeof CLASSIFICACOES_NAO_LEAD)[number],
    );
  } catch (erro) {
    return { erro: mensagemErro(erro, "marcar como não lead") };
  }

  revalidarTelas(dados.data.conversaId);
  return { sucesso: "Conversa marcada como não lead." };
}

const esquemaResolver = z.object({
  transferenciaId: campoTransferenciaId,
  desfecho: z.enum(DESFECHOS_TRANSFERENCIA, {
    error: "Escolha como terminou. Isso entra no relatório de transferências.",
  }),
});

/**
 * "Marcar como resolvida" (fluxos.md, fluxo E): encerra a transferência
 * com o desfecho. Não devolve a conversa à Isadora por conta própria: a
 * devolução é `acaoRetomarAgenteComercial`, separado. Mas a regra do banco
 * (0053) deixa a pausa vencida valer só enquanto há transferência aberta;
 * ao resolver a última, a pausa já terminada faz a Isadora voltar a
 * responder. A faixa avisa isso antes de confirmar.
 */
export async function acaoResolverTransferencia(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/conversas");
  const dados = esquemaResolver.safeParse({
    transferenciaId: formulario.get("transferenciaId"),
    desfecho: formulario.get("desfecho"),
  });
  if (!dados.success) {
    return {
      erro:
        dados.error.issues[0]?.message ??
        "Escolha como terminou. Isso entra no relatório de transferências.",
    };
  }

  try {
    await resolverTransferencia(
      dados.data.transferenciaId,
      dados.data.desfecho,
    );
  } catch (erro) {
    return { erro: mensagemErro(erro, "marcar como resolvida") };
  }

  revalidarTelas(String(formulario.get("conversaId") ?? ""));
  return { sucesso: "Transferência marcada como resolvida." };
}

/** "Reenviar aviso" quando a faixa vermelha aparece (aviso ao grupo falhou). */
export async function acaoReenviarNotificacao(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/transferencias");
  const id = campoTransferenciaId.safeParse(formulario.get("transferenciaId"));
  if (!id.success) return { erro: id.error.issues[0]?.message };

  try {
    await reenviarNotificacaoHandoff(id.data);
  } catch (erro) {
    return { erro: mensagemErro(erro, "reenviar o aviso") };
  }

  revalidarTelas();
  return { sucesso: "Aviso ao grupo reenviado." };
}
