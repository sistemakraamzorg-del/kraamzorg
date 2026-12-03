import "server-only";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import type { SemRespostaIsadora } from "./tipos";

/**
 * Por que a Isadora não responde a uma conversa, pela regra do banco
 * (`api.modo_agente_lista` e `api.modo_agente_conversa`, 0103, item 9). A tela
 * usa isto para não dizer "Isadora conduzindo" onde o banco diz outra coisa.
 *
 * Enquanto a 0103 não estiver aplicada (ou sem papel para ler), a função não
 * existe e a leitura devolve null: a tela fica como antes, sem derrubar nada.
 * Demonstração não tem banco, então também devolve null.
 */

function semFuncaoOuSemAcesso(erro: unknown): boolean {
  return (
    erro instanceof ErroRepositorio &&
    (erro.codigo === "funcao_pendente" || erro.codigo === "sem_permissao")
  );
}

/** `modo` de `privado.agente_estado_conversa` que a tela trata como "não responde". */
const MODO_PARA_SEM_RESPOSTA: Record<string, SemRespostaIsadora> = {
  silencio: "silencio",
  desligado: "desligada",
  teste: "fora_da_lista",
};

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

/** Lê o retorno de `api.modo_agente_lista`; null se não vier no formato esperado. */
export function semRespostaDaLista(
  json: unknown,
): Record<string, SemRespostaIsadora> | null {
  if (!ehObjeto(json) || json.ok !== true || !Array.isArray(json.itens)) {
    return null;
  }
  const porConversa: Record<string, SemRespostaIsadora> = {};
  for (const item of json.itens) {
    if (!ehObjeto(item) || typeof item.conversa_id !== "string") continue;
    const motivo: SemRespostaIsadora | null =
      item.silencio === true
        ? "silencio"
        : item.desligada === true
          ? "desligada"
          : item.fora_da_lista === true
            ? "fora_da_lista"
            : null;
    if (motivo) porConversa[item.conversa_id] = motivo;
  }
  return porConversa;
}

/** Lê o retorno de `api.modo_agente_conversa`: o modo do banco, traduzido. */
export function semRespostaDaConversa(
  json: unknown,
): SemRespostaIsadora | null {
  if (!ehObjeto(json) || json.ok !== true) return null;
  const modo = typeof json.modo === "string" ? json.modo : "";
  return MODO_PARA_SEM_RESPOSTA[modo] ?? null;
}

/**
 * Para cada conversa pedida, o motivo de a Isadora não responder (só as que
 * têm um). Null: a leitura não está disponível.
 */
export async function obterSemRespostaDaLista(
  conversaIds: readonly string[],
): Promise<Record<string, SemRespostaIsadora> | null> {
  if (modoDados() === "demonstracao" || conversaIds.length === 0) return null;
  try {
    const cliente = await criarClienteServidor();
    const json = await rpcPendente(cliente, "modo_agente_lista", {
      conversa_ids: conversaIds,
    });
    return semRespostaDaLista(json);
  } catch (erro) {
    if (semFuncaoOuSemAcesso(erro)) return null;
    throw erro;
  }
}

/** Motivo de a Isadora não responder a esta conversa; null se ela responde (ou não há leitura). */
export async function obterSemRespostaDaConversa(
  conversaId: string,
): Promise<SemRespostaIsadora | null> {
  if (modoDados() === "demonstracao") return null;
  try {
    const cliente = await criarClienteServidor();
    const json = await rpcPendente(cliente, "modo_agente_conversa", {
      conversa_id: conversaId,
    });
    return semRespostaDaConversa(json);
  } catch (erro) {
    if (semFuncaoOuSemAcesso(erro)) return null;
    throw erro;
  }
}
