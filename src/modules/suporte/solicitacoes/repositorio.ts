import "server-only";
import { exigirSessao } from "@/lib/auth/sessao";
import { modoDados } from "@/lib/dados/modo";
import {
  abrirDemo,
  comentarDemo,
  detalheDemo,
  listarDemo,
  mudarEstadoDemo,
  type ContextoDemo,
} from "./demonstracao";
import { usaACaixa } from "./regras";
import {
  abrirSupabase,
  comentarSupabase,
  detalheSupabase,
  listarSupabase,
  mudarEstadoSupabase,
} from "./supabase";
import {
  ErroSolicitacao,
  type DetalheSolicitacao,
  type EntradaNovaSolicitacao,
  type EstadoSolicitacao,
  type ListaSolicitacoes,
} from "./tipos";

/**
 * Porta única da caixa de solicitações: a tela nunca sabe se lê do Supabase
 * ou da demonstração. Papel fora da caixa (enfermeira, contadora) é recusado
 * aqui e, de novo, pelo banco.
 */

const CAMINHO = "/mais/solicitacoes";

async function contexto(): Promise<ContextoDemo> {
  const sessao = await exigirSessao(CAMINHO);
  if (!usaACaixa(sessao.papeis)) throw new ErroSolicitacao("sem_permissao");
  return { usuarioId: sessao.usuarioId, papeis: sessao.papeis };
}

const demonstracao = () => modoDados() === "demonstracao";

export async function listarSolicitacoes(
  filtro?: EstadoSolicitacao | null,
): Promise<ListaSolicitacoes> {
  const ctx = await contexto();
  return demonstracao() ? listarDemo(ctx, filtro) : listarSupabase(filtro);
}

/** Nulo quando a solicitação não existe ou não é de quem pede. */
export async function obterSolicitacao(
  id: string,
): Promise<DetalheSolicitacao | null> {
  const ctx = await contexto();
  if (!demonstracao()) return detalheSupabase(id);
  try {
    return detalheDemo(ctx, id);
  } catch (erro) {
    if (erro instanceof ErroSolicitacao && erro.codigo === "nao_encontrada")
      return null;
    throw erro;
  }
}

export async function abrirSolicitacao(
  entrada: EntradaNovaSolicitacao,
): Promise<{ id: string }> {
  const ctx = await contexto();
  return demonstracao() ? abrirDemo(ctx, entrada) : abrirSupabase(entrada);
}

export async function comentarSolicitacao(
  id: string,
  texto: string,
): Promise<void> {
  const ctx = await contexto();
  if (demonstracao()) comentarDemo(ctx, id, texto);
  else await comentarSupabase(id, texto);
}

export async function mudarEstadoSolicitacao(
  id: string,
  estado: EstadoSolicitacao,
  comentario?: string | null,
): Promise<{ alterado: boolean }> {
  const ctx = await contexto();
  return demonstracao()
    ? mudarEstadoDemo(ctx, id, estado, comentario)
    : mudarEstadoSupabase(id, estado, comentario);
}
