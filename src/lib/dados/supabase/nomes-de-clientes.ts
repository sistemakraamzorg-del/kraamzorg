import "server-only";
import { nomeAExibir } from "../nome-cliente";
import type { FonteDeNomes } from "../nomes-a-exibir";
import type { ContextoSupabase } from "./comum";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [v4.8] D-27: o nome da paciente de cada família, por `api.nomes_de_clientes`
 * (0072b), que confere o papel e devolve só as famílias que a sessão pode
 * ver. Uma fonte por requisição: guarda o que já buscou.
 *
 * Qualquer falha (função ainda não aplicada, papel sem acesso, rede) deixa a
 * tela com o nome de cadastro e para de tentar nesta requisição.
 */
export function criarFonteDeNomesSupabase(
  cliente: ContextoSupabase["cliente"],
): FonteDeNomes {
  const conhecidos = new Map<string, string | null>();
  let indisponivel = false;

  return async (familiaIds) => {
    const faltam = [...new Set(familiaIds)].filter(
      (id) => UUID.test(id) && !conhecidos.has(id),
    );
    if (faltam.length > 0 && !indisponivel) {
      try {
        const { data, error } = await cliente
          .schema("api")
          .rpc("nomes_de_clientes", { p_familias: faltam });
        if (error) {
          indisponivel = true;
        } else {
          for (const id of faltam) conhecidos.set(id, null);
          for (const linha of data ?? []) {
            conhecidos.set(linha.familia_id, linha.nome);
          }
        }
      } catch {
        indisponivel = true;
      }
    }
    return (familiaId, nomeDeCadastro) =>
      nomeAExibir(conhecidos.get(familiaId), nomeDeCadastro);
  };
}

/**
 * Ids das famílias cuja paciente tem o texto no nome, para a busca achar
 * pelo nome que a tela mostra. Lê `pessoa` com a RLS da sessão (a mesma de
 * `familia`); falha ou papel sem leitura devolve lista vazia.
 * ponytail: lê até 200 pacientes por busca (a busca usa os 100 primeiros),
 * em ordem alfabética para o recorte ser sempre o mesmo. Se um termo comum
 * passar disso, levar o filtro para uma função de `api`.
 */
export async function familiasPeloNomeDaPaciente(
  cliente: ContextoSupabase["cliente"],
  busca: string,
): Promise<string[]> {
  try {
    const { data, error } = await cliente
      .from("pessoa")
      .select("familia_id")
      .eq("papel", "mae")
      .ilike("nome", `%${busca}%`)
      .order("nome")
      .order("id")
      .limit(200);
    if (error || !data) return [];
    return [...new Set(data.map((p) => p.familia_id))];
  } catch {
    return [];
  }
}
