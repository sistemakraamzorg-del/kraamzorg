import "server-only";
import {
  comNomesAExibir,
  idsDeFamilia,
  type OpcoesDeNome,
  type ResolverNome,
} from "./nome-cliente";

/**
 * [v4.8] D-27 (ação 38 da Revisão 2): aplica o nome a exibir a tudo o que os
 * repositórios devolvem às telas. Fica na fábrica, por cima das duas
 * implementações (Supabase e demonstração), para a regra existir num lugar
 * só (PRD 6.10, item 1) e nenhuma tela montar o nome por conta própria.
 *
 * O que entra nos repositórios não muda: busca, gravação e o modelo
 * continuam usando `familia.nome_exibicao`.
 */

/** Dado um conjunto de ids de família, devolve quem resolve o nome a exibir. */
export type FonteDeNomes = (familiaIds: string[]) => Promise<ResolverNome>;

/** Métodos que devolvem a própria família na raiz (`ResumoFamilia`). */
const RAIZ_E_FAMILIA: ReadonlySet<string> = new Set([
  "familias.listarFamilias",
]);

/**
 * Listas que as duas implementações devolvem em ordem alfabética pelo nome
 * de cadastro (`familias.listarFamilias` e a do portal). Depois da troca a
 * ordem passa a ser pelo nome que a tela mostra (PRD 20.4, D-27).
 * ponytail: ordena o que veio; com mais famílias que o limite da consulta o
 * recorte ainda é pelo nome de cadastro. Se um dia pesar, ordenar no banco.
 */
const ORDENADO_POR_NOME = "listarFamilias";

function ordenarPeloNome<T>(valor: T): T {
  if (!Array.isArray(valor)) return valor;
  const nome = (item: unknown): string => {
    const r = (item ?? {}) as Record<string, unknown>;
    return String(r.nome ?? r.nomeExibicao ?? "");
  };
  return [...valor].sort((a, b) =>
    nome(a).localeCompare(nome(b), "pt-BR"),
  ) as T;
}

/** Troca os nomes de um valor qualquer vindo da camada de dados. */
export async function exibirNomes<T>(
  valor: T,
  fonte: FonteDeNomes,
  opcoes: OpcoesDeNome = {},
): Promise<T> {
  const ids = idsDeFamilia(valor, opcoes);
  if (ids.length === 0) return valor;
  try {
    return comNomesAExibir(valor, await fonte(ids), opcoes);
  } catch {
    // Sem a fonte dos nomes a tela continua com o nome de cadastro.
    return valor;
  }
}

function ehObjetoSimples(valor: unknown): valor is object {
  return (
    valor !== null &&
    typeof valor === "object" &&
    Object.getPrototypeOf(valor) === Object.prototype
  );
}

/**
 * Devolve os mesmos repositórios, com o resultado de cada método assíncrono
 * passando por `exibirNomes`. Os repositórios aninhados (`relacao.medicos`)
 * também entram.
 */
export function comNomesDeClientes<T extends object>(
  repositorios: T,
  fonte: FonteDeNomes,
): T {
  const embrulhar = <A extends object>(alvo: A, caminho: string): A =>
    new Proxy(alvo, {
      get(objeto, chave, receptor) {
        const valor: unknown = Reflect.get(objeto, chave, receptor);
        if (typeof chave !== "string") return valor;
        const rota = caminho ? `${caminho}.${chave}` : chave;
        if (typeof valor === "function") {
          return (...argumentos: unknown[]) => {
            const saida: unknown = valor.apply(objeto, argumentos);
            return saida instanceof Promise
              ? saida
                  .then((dado) =>
                    exibirNomes(dado, fonte, {
                      raizEhFamilia: RAIZ_E_FAMILIA.has(rota),
                    }),
                  )
                  .then((dado) =>
                    chave === ORDENADO_POR_NOME ? ordenarPeloNome(dado) : dado,
                  )
              : saida;
          };
        }
        return ehObjetoSimples(valor) ? embrulhar(valor, rota) : valor;
      },
    });
  return embrulhar(repositorios, "");
}
