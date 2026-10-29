import "server-only";
import { modoDados } from "./modo";
import type { LinkEvolucaoRepositorio } from "./tipos-evolucao";

/**
 * Fábrica do link curto do relatório ([15/10]): sem sessão de usuário, por
 * isso fora de obterRepositorios(), como a pesquisa pública.
 */
export async function obterRepositorioLinkEvolucao(): Promise<LinkEvolucaoRepositorio> {
  if (modoDados() === "demonstracao") {
    const { abrirLinkEvolucaoDemonstracao } = await import(
      "./demonstracao/evolucao"
    );
    return { abrir: async (token) => abrirLinkEvolucaoDemonstracao(token) };
  }
  const { criarLinkEvolucaoSupabase } = await import(
    "./supabase/link-evolucao"
  );
  return criarLinkEvolucaoSupabase();
}
