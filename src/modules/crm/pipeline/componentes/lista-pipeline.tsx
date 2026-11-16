import Link from "next/link";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Selo } from "@/components/ui/selo";
import { formatarData } from "@/lib/formatacao";
import type { LinhaPipeline } from "../visoes";

/**
 * Lista do pipeline (item 49): uma linha por família, agrupada por etapa,
 * pensada para o celular (390 px, alvo de toque de 44 px). Cada linha abre a
 * ficha; mover de etapa continua no Kanban e na ficha.
 */
export function ListaPipeline({ linhas }: { linhas: LinhaPipeline[] }) {
  if (linhas.length === 0) {
    return (
      <EstadoVazio
        titulo="Nenhuma família com estes filtros"
        texto="Tire um filtro ou limpe a busca para ver as outras famílias."
        variante="tracejado"
      />
    );
  }
  // Grupos na ordem em que as linhas chegam (já ordenadas por etapa).
  const grupos = new Map<string, LinhaPipeline[]>();
  for (const l of linhas) {
    const g = grupos.get(l.etapa) ?? [];
    g.push(l);
    grupos.set(l.etapa, g);
  }
  return (
    <div className="flex flex-col gap-5" data-testid="lista-pipeline">
      {[...grupos].map(([etapa, itens]) => (
        <section key={etapa} aria-label={etapa} className="flex flex-col gap-2">
          <h2 className="text-apoio text-texto-2 flex items-baseline gap-2 font-semibold">
            {etapa}
            <span className="font-mono font-normal">{itens.length}</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {itens.map((l) => (
              <li key={l.oportunidadeId}>
                <Link
                  href={`/familias/${l.familiaId}`}
                  className="rounded-3 border-linha bg-branco min-h-toque flex flex-col gap-1 border p-3"
                >
                  <span className="text-3 text-texto font-semibold">
                    {l.familia}
                  </span>
                  {l.semanas || l.lugar ? (
                    <span className="text-apoio text-texto-2">
                      {[l.semanas, l.lugar].filter(Boolean).join(" · ")}
                    </span>
                  ) : null}
                  <span className="flex flex-wrap items-center gap-1.5">
                    {l.situacaoSessao ? (
                      <Selo variante="aviso">{l.situacaoSessao}</Selo>
                    ) : null}
                    {l.etiqueta ? <Selo>{l.etiqueta}</Selo> : null}
                    {l.emFreio ? (
                      <Selo variante="sensivel">Em atenção</Selo>
                    ) : null}
                  </span>
                  <span className="text-apoio text-texto-2">
                    {l.proximaAcao
                      ? `Próxima ação em ${formatarData(l.proximaAcao)}`
                      : "Sem próxima ação marcada"}
                    {l.responsavel ? ` · ${l.responsavel}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
