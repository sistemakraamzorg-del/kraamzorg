import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigeMfa } from "@/lib/auth/papeis";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { VisaoTarefasEquipe } from "@/lib/dados/tipos-relacao";
import { ControlesTarefasEquipe } from "@/modules/relacao/componentes/controles-tarefas-equipe";
import {
  ListaTarefasEquipe,
  QuadroEquipes,
} from "@/modules/relacao/componentes/quadro-equipes";
import {
  filtrarPorPessoa,
  fraseQuadroEquipes,
  montarQuadroEquipes,
  opcoesPessoa,
} from "@/modules/relacao/quadro-equipes";

export const metadata: Metadata = {
  title: "Tarefas por equipe · Kraamzorg OS",
};

type Pesquisa = Record<string, string | string[] | undefined>;

function texto(pesquisa: Pesquisa, chave: string): string | undefined {
  const valor = pesquisa[chave];
  const primeiro = Array.isArray(valor) ? valor[0] : valor;
  return primeiro?.trim() || undefined;
}

/**
 * Tarefas por equipe (P51 item 1): a visão da coordenação e da diretoria de
 * quanto cada equipe e cada pessoa tem em aberto, o que venceu e o que está
 * sem responsável. A tarefa em si continua na tela Tarefas.
 *
 * Revisão 1 (15/10): duas visões das mesmas tarefas (`?visao=kanban|lista`)
 * e um filtro por pessoa da equipe (`?pessoa=`), na URL. A pessoa só vale se
 * estiver entre as que aparecem nas tarefas; outro valor cai em "Todas".
 */
export default async function PaginaTarefasEquipe({
  searchParams,
}: {
  searchParams: Promise<Pesquisa>;
}) {
  const usuario = await exigirSessao("/tarefas-equipe");
  const pesquisa = await searchParams;
  const semMfa = exigeMfa(usuario.papeis) && usuario.aal !== "aal2";

  let visao: VisaoTarefasEquipe | null = null;
  let falhou = false;
  const pessoas = new Map<string, string>();
  const familias: { id: string; nome: string }[] = [];
  if (!semMfa) {
    try {
      const repos = await obterRepositorios();
      visao = await repos.relacao.tarefasEquipe.visao();
      for (const p of visao.pessoas) pessoas.set(p.usuarioId, p.nome);
      // Quem já tem tarefa aparece sempre; a diretoria também enxerga as demais pessoas ativas.
      try {
        for (const u of await repos.usuarios.listarUsuarios())
          if (u.ativo) pessoas.set(u.id, u.nome);
      } catch {}
      try {
        for (const f of await repos.familias.listarFamilias())
          familias.push({ id: f.id, nome: f.nome });
      } catch {}
    } catch (erro) {
      falhou = !(
        erro instanceof ErroRepositorio && erro.codigo === "sem_permissao"
      );
    }
  }

  const visaoTela = texto(pesquisa, "visao") === "lista" ? "lista" : "kanban";
  const opcoes = visao ? opcoesPessoa(visao) : [];
  const pedida = texto(pesquisa, "pessoa");
  const pessoa = opcoes.some((o) => o.valor === pedida)
    ? (pedida ?? null)
    : null;
  const visaoFiltrada = visao ? filtrarPorPessoa(visao, pessoa) : null;

  return (
    <>
      <CabecalhoTela
        titulo="Tarefas por equipe"
        subtitulo="Cada tarefa aberta numa coluna pelo estado em que está. Toque numa tarefa para ver os detalhes e passar para outra pessoa. Arraste entre as colunas, ou use os botões Começar e Concluir."
      />
      {/* A página cabe na janela: só as colunas rolam, por dentro. */}
      <div className="flex h-[calc(100dvh-16rem)] min-h-[28rem] flex-col gap-3 pt-3 lg:h-[calc(100dvh-9rem)]">
        {semMfa ? (
          <div className="rounded-3 bg-superficie shadow-1 flex max-w-[560px] flex-col gap-3 p-5">
            <p className="text-corpo text-texto flex items-start gap-3">
              <LockKeyhole
                className="text-texto-2 mt-1 size-4 shrink-0"
                aria-hidden="true"
                strokeWidth={1.75}
              />
              Esta tela reúne as tarefas de todas as equipes, por isso pede o
              código do aplicativo de verificação antes de abrir.
            </p>
            <Botao
              asChild
              variante="secundario"
              tamanho="compacto"
              className="self-start"
            >
              <Link
                href={`${usuario.aalPossivel === "aal2" ? "/mfa/desafio" : "/mfa/cadastro"}?proximo=${encodeURIComponent("/tarefas-equipe")}`}
              >
                Confirmar com o código
              </Link>
            </Botao>
          </div>
        ) : falhou || !visao ? (
          <FaixaAlerta
            variante={falhou ? "erro" : "info"}
            titulo={
              falhou
                ? "As tarefas não abriram agora"
                : "Esta visão é da coordenação e da diretoria"
            }
          >
            {falhou
              ? "Confira a conexão e recarregue a página. Nada foi alterado."
              : "Suas próprias tarefas ficam na tela Tarefas."}
          </FaixaAlerta>
        ) : (
          <>
            <ControlesTarefasEquipe
              visao={visaoTela}
              pessoa={pessoa}
              opcoesPessoa={opcoes}
            />
            {visaoTela === "lista" ? (
              <div
                // A lista rola por dentro: precisa receber foco pelo teclado.
                tabIndex={0}
                role="region"
                aria-label="Lista de tarefas"
                className="flex min-h-0 flex-col gap-4 overflow-y-auto"
              >
                <p className="text-3 text-texto max-w-[60ch]">
                  {fraseQuadroEquipes(montarQuadroEquipes(visaoFiltrada!))}
                </p>
                <ListaTarefasEquipe tarefas={visaoFiltrada!.tarefas} />
              </div>
            ) : (
              <QuadroEquipes
                quadro={montarQuadroEquipes(visaoFiltrada!)}
                pessoas={[...pessoas].map(([id, nome]) => ({ id, nome }))}
                familias={familias}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}
