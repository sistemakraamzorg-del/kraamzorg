import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Selo } from "@/components/ui/selo";
import { formatarData } from "@/lib/formatacao";
import {
  COLUNAS_ORDENAVEIS,
  consultaDaTela,
  type ColunaOrdenavel,
  type LinhaPipeline,
} from "../visoes";

/**
 * Tabela do pipeline (item 49), para o computador: família, etapa, etiqueta,
 * responsável, última interação e próxima ação. Cada cabeçalho é um link que
 * ordena (a ordem fica na URL, então dá para compartilhar). No celular a
 * tabela rola para o lado; a Lista é a visão feita para o celular.
 */
export function TabelaPipeline({
  linhas,
  ordem,
  direcao,
  pesquisa,
}: {
  linhas: LinhaPipeline[];
  ordem: ColunaOrdenavel;
  direcao: "asc" | "desc";
  pesquisa: Record<string, string | string[] | undefined>;
}) {
  if (linhas.length === 0) {
    return (
      <EstadoVazio
        titulo="Nenhuma família com estes filtros"
        texto="Tire um filtro ou limpe a busca para ver as outras famílias."
        variante="tracejado"
      />
    );
  }
  return (
    <div
      // Rola por dentro no celular: precisa receber foco pelo teclado.
      tabIndex={0}
      role="region"
      aria-label="Tabela de famílias, ordenável"
      className="rounded-3 border-linha bg-branco overflow-x-auto border"
    >
      <table className="text-apoio w-full min-w-[760px] border-collapse">
        <caption className="sr-only">Famílias da etapa de vendas</caption>
        <thead>
          <tr>
            {COLUNAS_ORDENAVEIS.map((c) => {
              const ativa = c.chave === ordem;
              const proxima = ativa && direcao === "asc" ? "desc" : "asc";
              const Icone = !ativa
                ? ArrowUpDown
                : direcao === "asc"
                  ? ArrowUp
                  : ArrowDown;
              return (
                <th
                  key={c.chave}
                  scope="col"
                  aria-sort={
                    ativa
                      ? direcao === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="border-linha text-texto-2 border-b px-3 py-2 text-left font-medium whitespace-nowrap"
                >
                  <Link
                    href={`/pipeline?${consultaDaTela(pesquisa, { ordem: c.chave, dir: proxima })}`}
                    className="min-h-toque inline-flex items-center gap-1 lg:min-h-8"
                  >
                    {c.rotulo}
                    <Icone className="size-3.5" aria-hidden="true" />
                  </Link>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr
              key={l.oportunidadeId}
              className="border-linha border-b last:border-b-0"
            >
              <td className="px-3 py-2">
                <Link
                  href={`/familias/${l.familiaId}`}
                  className="text-texto font-semibold underline-offset-4 hover:underline"
                >
                  {l.familia}
                </Link>
                {l.semanas || l.lugar ? (
                  <span className="text-texto-2 block text-[11px]">
                    {[l.semanas, l.lugar].filter(Boolean).join(" · ")}
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2">
                {l.etapa}
                {l.situacaoSessao ? (
                  <Selo variante="aviso" className="ml-2">
                    {l.situacaoSessao}
                  </Selo>
                ) : null}
              </td>
              <td className="px-3 py-2">
                {l.etiqueta ? <Selo>{l.etiqueta}</Selo> : "—"}
              </td>
              <td className="px-3 py-2">{l.responsavel || "—"}</td>
              <td className="px-3 py-2 font-mono">
                {formatarData(l.ultimaInteracao) ?? "—"}
              </td>
              <td className="px-3 py-2 font-mono">
                {l.proximaAcao ? (formatarData(l.proximaAcao) ?? "—") : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
