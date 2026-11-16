import "server-only";
import { cache } from "react";
import { obterSessao } from "@/lib/auth/sessao";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { criarRepositoriosDemonstracao } from "./demonstracao";
import { fonteDeNomesDemonstracao } from "./demonstracao/nomes-de-clientes";
import { modoDados, type ModoDados } from "./modo";
import type { OpcoesDeNome } from "./nome-cliente";
import {
  comNomesDeClientes,
  exibirNomes,
  type FonteDeNomes,
} from "./nomes-a-exibir";
import type { Repositorios } from "./repositorios";
import { criarRepositoriosSupabase } from "./supabase";
import { criarFonteDeNomesSupabase } from "./supabase/nomes-de-clientes";

/**
 * Fábrica de servidor dos repositórios. Toda tela chama
 * `await obterRepositorios()` e recebe as mesmas interfaces, com a
 * implementação que o ambiente pede (modo.ts): Supabase com a sessão do
 * usuário (RLS) em qualquer ambiente; demonstração só em desenvolvimento,
 * e com erro, nunca em silêncio, se alguém pedir demonstração fora dele.
 *
 * [v4.8] D-27: o que sai daqui já traz o nome a exibir de cada família (o
 * nome completo da paciente, ou o de cadastro quando não há mãe
 * cadastrada), nas duas implementações. Ver `nomes-a-exibir.ts`.
 */
export async function criarRepositorios(
  modo: ModoDados,
  sessao: SessaoUsuario | null,
): Promise<Repositorios> {
  const { repositorios, fonte } = await criarComFonte(modo, sessao);
  return comNomesDeClientes(repositorios, fonte);
}

async function criarComFonte(
  modo: ModoDados,
  sessao: SessaoUsuario | null,
): Promise<{ repositorios: Repositorios; fonte: FonteDeNomes }> {
  if (modo === "demonstracao") {
    return {
      repositorios: criarRepositoriosDemonstracao({
        usuarioId: sessao?.usuarioId ?? null,
        papeis: sessao?.papeis ?? [],
        aal: sessao?.aal ?? "aal1",
      }),
      fonte: fonteDeNomesDemonstracao,
    };
  }
  const cliente = await criarClienteServidor();
  return {
    repositorios: criarRepositoriosSupabase({
      cliente,
      usuarioId: sessao?.usuarioId ?? null,
    }),
    fonte: criarFonteDeNomesSupabase(cliente),
  };
}

/** Repositórios e fonte de nomes da requisição atual (um conjunto por renderização). */
const obterConjunto = cache(async () => {
  const { repositorios, fonte } = await criarComFonte(
    modoDados(),
    await obterSessao(),
  );
  return { repositorios: comNomesDeClientes(repositorios, fonte), fonte };
});

/** Repositórios da requisição atual (um conjunto por renderização). */
export async function obterRepositorios(): Promise<Repositorios> {
  return (await obterConjunto()).repositorios;
}

/**
 * Para o código de servidor que lê o banco sem passar pelos repositórios:
 * troca o nome de cadastro das famílias pelo nome a exibir, com a mesma
 * regra e a mesma fonte da requisição.
 */
export async function exibirNomesDeClientes<T>(
  valor: T,
  opcoes: OpcoesDeNome = {},
): Promise<T> {
  return exibirNomes(valor, (await obterConjunto()).fonte, opcoes);
}
