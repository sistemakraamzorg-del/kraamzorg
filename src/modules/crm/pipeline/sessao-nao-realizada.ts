import type { EstagioP1, NumeroPipeline } from "@/lib/dados/tipos";
import type { SessaoVenda } from "@/lib/dados/tipos-venda";

/**
 * Sessões de venda que não chegaram a uma reunião realizada (P15, pedido da
 * reunião de 15/10). O desfecho cancelada e não compareceu devolve o P1 para
 * `qualificado` (0018, `api.registrar_desfecho_sessao_venda`), e remarcar
 * mantém `sessao_venda_agendada`: sem olhar o histórico de sessões, essas
 * famílias se misturam com as outras na coluna. Este arquivo deriva a
 * situação a partir de `api.sessoes_venda` (o mesmo que a agenda usa), sem
 * migration e sem campo novo no banco.
 */

export const SITUACOES_SESSAO_NAO_REALIZADA = [
  "cancelada",
  "nao_compareceu",
  "reagendada",
] as const;

export type SituacaoSessaoNaoRealizada =
  (typeof SITUACOES_SESSAO_NAO_REALIZADA)[number];

export const ROTULO_SITUACAO_SESSAO: Record<
  SituacaoSessaoNaoRealizada,
  string
> = {
  cancelada: "Cancelada",
  nao_compareceu: "Não compareceu",
  reagendada: "Reagendada",
};

export const ROTULO_COLUNA_SESSAO_NAO_REALIZADA = "Sessão não realizada";

/**
 * Estágios P1 em que a família fica depois de uma sessão que não virou
 * reunião (qualificado) e enquanto a próxima ainda está marcada
 * (sessao_venda_agendada). Fora deles (nutrição, perdido, em conversa) a
 * família segue o estágio dela e não entra na coluna.
 */
const ESTAGIOS_COM_SESSAO: readonly EstagioP1[] = [
  "qualificado",
  "sessao_venda_agendada",
];

type SessaoParaSituacao = Pick<SessaoVenda, "status" | "criadoEm">;

/** Situação da família pela sessão mais recente. null quando a última reunião
 * foi realizada, quando não há sessão, ou quando a sessão marcada agora é um
 * agendamento novo (o anterior não foi remarcado). */
export function situacaoSessaoNaoRealizada(
  sessoes: readonly SessaoParaSituacao[],
): SituacaoSessaoNaoRealizada | null {
  const ordenadas = [...sessoes].sort(
    (a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm),
  );
  const ultima = ordenadas[0];
  if (!ultima) return null;
  switch (ultima.status) {
    case "cancelada":
      return "cancelada";
    case "nao_compareceu":
      return "nao_compareceu";
    case "remarcada":
      return "reagendada";
    case "agendada":
      // Remarcar marca a sessão antiga como remarcada e cria a nova logo
      // depois: a nova segue "reagendada" até acontecer ou ser desfeita.
      return ordenadas[1]?.status === "remarcada" ? "reagendada" : null;
    default:
      return null;
  }
}

/** Liga a situação só nas oportunidades do P1 que estão na coluna. Quem não
 * está nela recebe null, então coluna e filtro usam a mesma regra. */
export function anexarSituacaoSessao<
  T extends {
    familiaId: string;
    pipeline: NumeroPipeline;
    estagioP1: EstagioP1 | null;
  },
>(
  cartoes: readonly T[],
  sessoes: readonly (SessaoParaSituacao & { familiaId: string })[],
): (T & { situacaoSessao: SituacaoSessaoNaoRealizada | null })[] {
  const porFamilia = new Map<string, SessaoParaSituacao[]>();
  for (const sessao of sessoes) {
    const lista = porFamilia.get(sessao.familiaId) ?? [];
    lista.push(sessao);
    porFamilia.set(sessao.familiaId, lista);
  }
  return cartoes.map((cartao) => {
    const naColuna =
      cartao.pipeline === 1 &&
      cartao.estagioP1 !== null &&
      ESTAGIOS_COM_SESSAO.includes(cartao.estagioP1);
    const situacaoSessao = naColuna
      ? situacaoSessaoNaoRealizada(porFamilia.get(cartao.familiaId) ?? [])
      : null;
    return { ...cartao, situacaoSessao };
  });
}

export function situacaoSessaoValida(
  valor: string | undefined,
): SituacaoSessaoNaoRealizada | undefined {
  return SITUACOES_SESSAO_NAO_REALIZADA.find((s) => s === valor);
}
