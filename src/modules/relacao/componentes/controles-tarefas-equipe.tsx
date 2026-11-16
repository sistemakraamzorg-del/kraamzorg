import Link from "next/link";
import { AbasPilula } from "@/components/ui/abas-pilula";
import { Botao } from "@/components/ui/botao";
import { CampoSelecao } from "@/modules/crm/pipeline/componentes/campo-selecao";
import type { OpcaoPessoa } from "../quadro-equipes";

export type VisaoTarefasEquipeTela = "kanban" | "lista";

/**
 * Alternador Kanban / Lista e filtro por pessoa da tela Tarefas por equipe.
 * Formulário GET simples, sem JavaScript: a visão e a pessoa ficam na URL
 * (`?visao=lista&pessoa=...`) e o link volta igual ao ser compartilhado.
 */
export function ControlesTarefasEquipe({
  visao,
  pessoa,
  opcoesPessoa,
}: {
  visao: VisaoTarefasEquipeTela;
  pessoa: string | null;
  opcoesPessoa: OpcaoPessoa[];
}) {
  const link = (v: VisaoTarefasEquipeTela) => {
    const params = new URLSearchParams({ visao: v });
    if (pessoa) params.set("pessoa", pessoa);
    return `/tarefas-equipe?${params.toString()}`;
  };

  return (
    <div className="flex flex-col gap-4">
      <AbasPilula
        rotulo="Visão das tarefas"
        ativa={visao}
        larga="celular"
        abas={[
          { valor: "kanban", rotulo: "Kanban", href: link("kanban") },
          { valor: "lista", rotulo: "Lista", href: link("lista") },
        ]}
      />
      <form
        method="get"
        action="/tarefas-equipe"
        className="rounded-3 bg-areia-clara flex flex-col gap-4 p-4 sm:flex-row sm:flex-wrap sm:items-end"
      >
        <input type="hidden" name="visao" value={visao} />
        <CampoSelecao
          rotulo="Pessoa"
          name="pessoa"
          opcaoVazia="Todas as pessoas"
          defaultValue={pessoa ?? ""}
          opcoes={opcoesPessoa}
          className="min-w-48"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Botao type="submit" variante="secundario" tamanho="compacto">
            Filtrar
          </Botao>
          {pessoa ? (
            <Link
              href={`/tarefas-equipe?visao=${visao}`}
              className="text-apoio text-texto-2 min-h-toque inline-flex items-center underline underline-offset-2 hover:no-underline"
            >
              Limpar filtro
            </Link>
          ) : null}
        </div>
      </form>
    </div>
  );
}
