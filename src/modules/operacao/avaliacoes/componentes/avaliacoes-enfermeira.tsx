import Link from "next/link";
import { CartaoResumo } from "@/components/ui/cartao-resumo";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Selo } from "@/components/ui/selo";
import type {
  AvaliacoesEnfermeira,
  ResumoAvaliacaoEnfermeira,
} from "@/lib/dados/tipos-ocorrencia";
import { formatarMedia, mesPorExtenso, TEXTOS_AVALIACOES } from "../textos";
import { Star } from "lucide-react";

const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

/** Média, respostas e comentários de uma enfermeira, sem família (0067). */
export function BlocoAvaliacoesDe({
  resumo,
  itens,
}: {
  resumo: ResumoAvaliacaoEnfermeira | undefined;
  itens: AvaliacoesEnfermeira["itens"];
}) {
  if (!resumo || resumo.respostas === 0) {
    return (
      <EstadoVazio
        titulo="Ainda sem avaliações"
        texto={TEXTOS_AVALIACOES.semRespostas}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <CartaoResumo
          tom="dourado"
          icone={<Star />}
          valor={formatarMedia(resumo.media)}
          rotulo="média das notas de 0 a 10"
          contexto={plural(resumo.respostas, "resposta", "respostas")}
        />
        <CartaoResumo
          tom="salvia"
          icone={<Star />}
          valor={resumo.promotores}
          rotulo={resumo.promotores === 1 ? "nota 9 ou 10" : "notas 9 ou 10"}
        />
        <CartaoResumo
          tom="areia"
          icone={<Star />}
          valor={resumo.detratores}
          rotulo={resumo.detratores === 1 ? "nota até 6" : "notas até 6"}
        />
      </div>

      <section aria-labelledby="comentarios" className="flex flex-col gap-3">
        <h2
          id="comentarios"
          className="font-titulo text-1 text-texto font-normal"
        >
          O que as famílias escreveram
        </h2>
        <p className="text-apoio text-texto-2">
          {TEXTOS_AVALIACOES.privacidade}
        </p>
        <ul className="flex flex-col gap-3">
          {itens.map((item, i) => (
            <li
              key={`${item.mes}-${i}`}
              className="rounded-3 bg-areia-clara flex flex-col gap-2 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-apoio text-texto font-semibold">
                  {mesPorExtenso(item.mes)}
                </span>
                <Selo variante="neutro">Nota {item.nota}</Selo>
                {item.papel === "backup" ? (
                  <Selo variante="neutro">Cobertura</Selo>
                ) : null}
              </div>
              {item.destaque ? (
                <p className="text-3 text-texto">{item.destaque}</p>
              ) : null}
              {item.sugestao ? (
                <p className="text-3 text-texto-2">Sugestão: {item.sugestao}</p>
              ) : null}
              {!item.destaque && !item.sugestao ? (
                <p className="text-apoio text-texto-2">
                  {TEXTOS_AVALIACOES.semComentarios}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Resumo de todas as enfermeiras, para coordenação e diretoria; cada nome abre os comentários dela. */
export function ListaAvaliacoesEquipe({
  resumo,
  base,
}: {
  resumo: ResumoAvaliacaoEnfermeira[];
  base: string;
}) {
  if (resumo.length === 0) {
    return (
      <EstadoVazio
        titulo="Ainda sem avaliações"
        texto={TEXTOS_AVALIACOES.semRespostasGestao}
        variante="tracejado"
      />
    );
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {resumo.map((r) => (
        <li key={r.profissionalId}>
          <Link
            href={`${base}?enfermeira=${r.profissionalId}`}
            className="rounded-3 bg-areia-clara hover:bg-areia flex min-h-11 flex-col gap-1 p-4"
          >
            <span className="text-3 text-texto font-semibold">{r.nome}</span>
            <span className="text-apoio text-texto-2">
              {r.respostas === 0
                ? "Sem respostas ainda"
                : `Média ${formatarMedia(r.media)} · ${plural(r.respostas, "resposta", "respostas")}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
