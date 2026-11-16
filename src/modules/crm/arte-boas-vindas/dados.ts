import "server-only";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { TextosArte } from "./desenho";

const CHAVES = {
  nome: "arte_boas_vindas_nome",
  titulo: "arte_boas_vindas_titulo",
  texto: "arte_boas_vindas_texto",
  textoGemeos: "arte_boas_vindas_texto_gemeos",
  destaque: "arte_boas_vindas_destaque",
  marca: "arte_boas_vindas_marca",
  slogan: "arte_boas_vindas_slogan",
} as const satisfies Record<keyof Omit<TextosArte, "gemeosRascunho">, string>;

/**
 * Textos da arte de boas-vindas (mensagem_modelo, migration 0054). Falta de
 * qualquer chave ou falha de leitura devolve null e a tela não oferece o
 * botão: arte com texto pela metade não sai.
 */
export async function obterTextosArte(): Promise<TextosArte | null> {
  try {
    const { configuracoes } = await obterRepositorios();
    const entradas = await Promise.all(
      Object.entries(CHAVES).map(
        async ([campo, chave]) =>
          [campo, await configuracoes.obterMensagemModelo(chave)] as const,
      ),
    );
    if (entradas.some(([, m]) => !m)) return null;
    const mapa = Object.fromEntries(entradas.map(([c, m]) => [c, m!.texto]));
    const gemeos = entradas.find(([c]) => c === "textoGemeos")![1]!;
    return {
      ...(mapa as Omit<TextosArte, "gemeosRascunho">),
      gemeosRascunho: gemeos.status !== "aprovado",
    };
  } catch {
    return null;
  }
}
