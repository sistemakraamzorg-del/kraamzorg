/**
 * [v4.8] D-27 (ação 38 da Revisão 2): o nome a exibir da família.
 *
 * A tela mostra o nome completo da paciente (a pessoa com papel `mae`) no
 * lugar de "Família X". É só exibição: a família continua a entidade raiz
 * (PRD 6.10, item 1) e `familia.nome_exibicao` continua gravado como está.
 * Sem mãe cadastrada, vale o nome de cadastro da família.
 *
 * Este é o ponto único da regra. A fábrica dos repositórios
 * (`nomes-a-exibir.ts`) aplica `comNomesAExibir` a tudo o que as telas
 * recebem, com o banco (`api.nomes_de_clientes`) ou a demonstração como
 * fonte dos nomes. Nenhuma tela monta o nome por conta própria.
 *
 * Sem `server-only`: função pura, usada também em teste.
 */

/** Devolve o nome a exibir de uma família a partir do id e do nome de cadastro. */
export type ResolverNome = (familiaId: string, nomeDeCadastro: string) => string;

/** A regra: o nome da paciente quando existe, senão o nome de cadastro. */
export function nomeAExibir(
  nomeDaPaciente: string | null | undefined,
  nomeDeCadastro: string,
): string {
  return nomeDaPaciente?.trim() || nomeDeCadastro;
}

/** Resolver a partir de um mapa `familia_id -> nome da paciente`. */
export function resolverDoMapa(
  nomes: ReadonlyMap<string, string>,
): ResolverNome {
  return (familiaId, nomeDeCadastro) =>
    nomeAExibir(nomes.get(familiaId), nomeDeCadastro);
}

/**
 * Campos que carregam o nome da família nos tipos de domínio
 * (`src/lib/dados/tipos*.ts`), sempre ao lado de `familiaId`.
 */
const CAMPOS_DE_NOME = ["nomeFamilia", "familiaNome", "nomeExibicao"] as const;
/** Campos de nome do objeto que é a própria família (`{ id, nome }`). */
const CAMPOS_DA_FAMILIA = ["nome", "nomeExibicao"] as const;
/**
 * Texto gravado com o nome de cadastro dentro (ex.: "Enviar o contrato para a
 * Família X"): ao lado de `familiaId`, o nome de cadastro vira o da paciente.
 */
const CAMPOS_DE_TEXTO = ["titulo"] as const;

/** Profundidade máxima da varredura: os tipos de domínio têm poucos níveis. */
const PROFUNDIDADE_MAXIMA = 12;

type Registro = Record<string, unknown>;

function ehRegistro(valor: unknown): valor is Registro {
  if (valor === null || typeof valor !== "object") return false;
  const prototipo = Object.getPrototypeOf(valor);
  return prototipo === Object.prototype || prototipo === null;
}

function ehTexto(valor: unknown): valor is string {
  return typeof valor === "string" && valor !== "";
}

export interface OpcoesDeNome {
  /**
   * O valor devolvido é a própria família, ou uma lista delas
   * (`ResumoFamilia`: `{ id, nome }`), como em `familias.listarFamilias`.
   */
  raizEhFamilia?: boolean;
}

/**
 * Os ids de família que aparecem num valor devolvido pela camada de dados:
 * `familiaId` de qualquer objeto, o `id` do objeto na chave `familia` e, com
 * `raizEhFamilia`, o `id` dos objetos da raiz.
 */
export function idsDeFamilia(
  valor: unknown,
  opcoes: OpcoesDeNome = {},
): string[] {
  const ids = new Set<string>();
  const visitar = (no: unknown, ehFamilia: boolean, nivel: number): void => {
    if (nivel > PROFUNDIDADE_MAXIMA) return;
    if (Array.isArray(no)) {
      for (const item of no) visitar(item, ehFamilia, nivel + 1);
      return;
    }
    if (!ehRegistro(no)) return;
    if (ehFamilia && ehTexto(no.id)) ids.add(no.id);
    if (ehTexto(no.familiaId)) ids.add(no.familiaId);
    for (const [chave, filho] of Object.entries(no)) {
      visitar(filho, chave === "familia", nivel + 1);
    }
  };
  visitar(valor, opcoes.raizEhFamilia === true, 0);
  return [...ids];
}

/**
 * Cópia do valor com o nome de cada família trocado pelo nome a exibir.
 * Não altera o original (a demonstração devolve objetos da própria loja) e
 * só toca objetos simples e listas: datas, mapas e classes passam inteiros.
 */
export function comNomesAExibir<T>(
  valor: T,
  resolver: ResolverNome,
  opcoes: OpcoesDeNome = {},
): T {
  const trocar = (
    registro: Registro,
    copia: Registro,
    familiaId: string,
    campos: readonly string[],
  ): void => {
    for (const campo of campos) {
      const atual = registro[campo];
      if (ehTexto(atual)) copia[campo] = resolver(familiaId, atual);
    }
  };
  const trocarNoTexto = (
    registro: Registro,
    copia: Registro,
    familiaId: string,
  ): void => {
    const cadastro = CAMPOS_DE_NOME.map((campo) => registro[campo]).find(
      ehTexto,
    );
    if (!cadastro) return;
    const exibido = resolver(familiaId, cadastro);
    if (exibido === cadastro) return;
    for (const campo of CAMPOS_DE_TEXTO) {
      const atual = registro[campo];
      if (ehTexto(atual)) copia[campo] = atual.split(cadastro).join(exibido);
    }
  };
  const visitar = (no: unknown, ehFamilia: boolean, nivel: number): unknown => {
    if (nivel > PROFUNDIDADE_MAXIMA) return no;
    if (Array.isArray(no)) {
      return no.map((item) => visitar(item, ehFamilia, nivel + 1));
    }
    if (!ehRegistro(no)) return no;
    const copia: Registro = {};
    for (const [chave, filho] of Object.entries(no)) {
      copia[chave] = visitar(filho, chave === "familia", nivel + 1);
    }
    if (ehFamilia && ehTexto(no.id)) {
      trocar(no, copia, no.id, CAMPOS_DA_FAMILIA);
    }
    if (ehTexto(no.familiaId)) {
      trocar(no, copia, no.familiaId, CAMPOS_DE_NOME);
      trocarNoTexto(no, copia, no.familiaId);
    }
    return copia;
  };
  return visitar(valor, opcoes.raizEhFamilia === true, 0) as T;
}
