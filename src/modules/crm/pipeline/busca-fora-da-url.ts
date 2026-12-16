/**
 * LGPD-03: o termo da busca (nome de paciente ou telefone) nunca vai para a
 * URL. O formulário de filtros envia por POST (`filtrarPipeline`), o termo
 * fica num cookie httpOnly de sessão, preso a `/pipeline`, e o endereço leva
 * só os outros filtros e uma chave opaca (`?b=`). A tela só usa o termo do
 * cookie quando a chave do endereço bate com a dele: assim "Limpar", trocar
 * de etapa ou voltar à tela outro dia abrem sem busca, como antes, e a troca
 * de visão e a ordem da tabela (que repetem os parâmetros) mantêm a busca.
 *
 * ponytail: um termo por navegador. Duas abas com buscas diferentes, ou o
 * botão voltar para uma busca anterior, abrem sem busca (o campo aparece
 * vazio). Guardar várias chaves no cookie se isso atrapalhar.
 */

export const COOKIE_BUSCA_PIPELINE = "kz_busca_pipeline";
export const PARAMETRO_CHAVE_BUSCA = "b";
/** Teto do termo, usado também pela busca de famílias. */
export const BUSCA_MAXIMO = 120;

/** Os filtros que podem aparecer no endereço. A busca não está aqui. */
const CAMPOS_DO_ENDERECO = [
  "pipeline",
  "visao",
  "regiaoId",
  "classificacao",
  "situacaoSessao",
  "minhas",
  "semanasMin",
  "semanasMax",
] as const;

/** Para onde o formulário de filtros leva, e o que vai no cookie (ou nada). */
export function destinoDoFiltro(
  formulario: FormData,
  novaChave: () => string,
): { caminho: string; cookie: string | null } {
  const params = new URLSearchParams();
  for (const campo of CAMPOS_DO_ENDERECO) {
    const valor = formulario.get(campo);
    if (typeof valor === "string" && valor.trim())
      params.set(campo, valor.trim().slice(0, 64));
  }
  const bruto = formulario.get("busca");
  const termo =
    typeof bruto === "string" ? bruto.trim().slice(0, BUSCA_MAXIMO) : "";
  let cookie: string | null = null;
  if (termo) {
    const chave = novaChave();
    params.set(PARAMETRO_CHAVE_BUSCA, chave);
    cookie = JSON.stringify({ c: chave, t: termo });
  }
  return { caminho: `/pipeline?${params.toString()}`, cookie };
}

/** O termo guardado, só quando a chave do endereço é a do cookie. */
export function buscaDoCookie(
  cookie: string | undefined,
  chave: string | undefined,
): string | undefined {
  if (!cookie || !chave) return undefined;
  try {
    const lido: unknown = JSON.parse(cookie);
    if (typeof lido !== "object" || lido === null) return undefined;
    const { c, t } = lido as { c?: unknown; t?: unknown };
    if (c !== chave || typeof t !== "string") return undefined;
    return t.trim().slice(0, BUSCA_MAXIMO) || undefined;
  } catch {
    return undefined;
  }
}
