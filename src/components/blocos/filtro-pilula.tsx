import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Filtros de uma lista na trilha em pílula da direção "Colo" (DESIGN.md,
 * 2.9): trilha areia, o filtro ativo numa pílula branca de sombra leve, a
 * contagem em mono ao lado do rótulo. O mesmo desenho de `AbasPilula`, mas
 * cada filtro continua um link de navegação (`nav` com `aria-current`),
 * porque troca a busca da URL e não um painel da mesma tela.
 */
export interface ItemFiltroPilula {
  rotulo: string;
  /** Link de navegação; sem `href`, o item vira botão e chama `aoEscolher`. */
  href?: string;
  aoEscolher?: () => void;
  ativo: boolean;
  /** Quantos itens o filtro mostra, quando a tela já sabe. */
  contagem?: number;
}

export function FiltroPilula({
  rotulo,
  itens,
  className,
  idTour,
  aparencia = "trilha",
}: {
  /** Nome acessível da navegação ("Filtrar notas"). */
  rotulo: string;
  itens: ItemFiltroPilula[];
  className?: string;
  /**
   * "abas": o desenho de `AbasPilula` (ativo marinho com texto creme,
   * inativo com borda `fio-2`), usado na barra de período das métricas.
   */
  aparencia?: "trilha" | "abas";
  /** Marca do tour guiado (`data-tour`). */
  idTour?: string;
}) {
  return (
    <nav
      aria-label={rotulo}
      data-tour={idTour}
      className={cn(
        "flex w-fit max-w-full [scrollbar-width:none] gap-1 overflow-x-auto",
        aparencia === "trilha" ? "rounded-pilula bg-areia p-1" : "gap-1.5",
        className,
      )}
    >
      {itens.map((item) => {
        const classes = cn(
          "min-h-toque ease-estado inline-flex shrink-0 items-center gap-2 font-semibold whitespace-nowrap no-underline transition-[background-color,box-shadow,color] duration-140",
          aparencia === "trilha"
            ? cn(
                "rounded-pilula text-apoio px-4",
                item.ativo
                  ? "bg-superficie text-texto shadow-1"
                  : "text-texto-2 hover:bg-areia-clara hover:text-texto",
              )
            : cn(
                "rounded-[7px] border px-3 text-[12.5px] font-normal",
                item.ativo
                  ? "border-marinho bg-marinho text-texto-inverso font-medium"
                  : "border-fio-2 bg-superficie text-tinta-70 hover:bg-creme-2",
              ),
        );
        const conteudo = (
          <>
            {item.rotulo}
            {item.contagem !== undefined ? (
              <span className="text-mini font-mono font-medium tabular-nums">
                {item.contagem}
              </span>
            ) : null}
          </>
        );
        return item.href ? (
          <Link
            key={item.rotulo}
            href={item.href}
            aria-current={item.ativo ? "page" : undefined}
            className={classes}
          >
            {conteudo}
          </Link>
        ) : (
          <button
            key={item.rotulo}
            type="button"
            onClick={item.aoEscolher}
            aria-current={item.ativo ? "page" : undefined}
            className={classes}
          >
            {conteudo}
          </button>
        );
      })}
    </nav>
  );
}
