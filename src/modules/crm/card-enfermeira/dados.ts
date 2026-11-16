import "server-only";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { montarCard, type CardEnfermeira, type TextosCard } from "./regras";

const CHAVES = {
  titulo: "card_enfermeira_titulo",
  apresentacaoPadrao: "card_enfermeira_apresentacao_padrao",
  // A assinatura é a mesma da arte de boas-vindas (0054).
  marca: "arte_boas_vindas_marca",
  slogan: "arte_boas_vindas_slogan",
} as const satisfies Record<keyof Omit<TextosCard, "rascunho">, string>;

/**
 * Textos do card (mensagem_modelo, migration 0090). Falta de qualquer chave
 * ou falha de leitura devolve null: card com texto pela metade não sai.
 */
async function obterTextosCard(): Promise<TextosCard | null> {
  const { configuracoes } = await obterRepositorios();
  const entradas = await Promise.all(
    Object.entries(CHAVES).map(
      async ([campo, chave]) =>
        [campo, await configuracoes.obterMensagemModelo(chave)] as const,
    ),
  );
  if (entradas.some(([, m]) => !m)) return null;
  return {
    ...(Object.fromEntries(entradas.map(([c, m]) => [c, m!.texto])) as Omit<
      TextosCard,
      "rascunho"
    >),
    rascunho: entradas.some(([, m]) => m!.status !== "aprovado"),
  };
}

/**
 * O card da enfermeira titular da família, ou null quando não há titular
 * aceita, o freio está puxado, faltam textos, o papel não lê a equipe ou a
 * leitura falha. A página só oferece o botão com o card montado.
 */
export async function obterCardEnfermeira(
  familiaId: string,
): Promise<CardEnfermeira | null> {
  try {
    const { operacao } = await obterRepositorios();
    const [titular, textos] = await Promise.all([
      operacao.titularDoCard(familiaId),
      obterTextosCard(),
    ]);
    return montarCard(titular, textos, familiaId);
  } catch {
    return null;
  }
}
