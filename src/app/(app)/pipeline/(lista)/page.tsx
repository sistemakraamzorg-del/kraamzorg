import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Users } from "lucide-react";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { AbasPilula } from "@/components/ui/abas-pilula";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { ClassificacaoLead, NumeroPipeline } from "@/lib/dados/tipos";
import { Nota } from "@/components/mockup";
import { GraficosPipeline } from "@/modules/crm/pipeline/componentes/graficos-pipeline";
import { ListaPipeline } from "@/modules/crm/pipeline/componentes/lista-pipeline";
import { TabelaPipeline } from "@/modules/crm/pipeline/componentes/tabela-pipeline";
import {
  VISOES,
  colunaValida,
  consultaDaTela,
  montarLinhas,
  ordenarLinhas,
  visaoValida,
} from "@/modules/crm/pipeline/visoes";
import { localidade } from "@/lib/formatacao";
import { BarraPeriodo } from "@/components/blocos/barra-periodo";
import { resolverPeriodo } from "@/lib/periodo";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import {
  buscaDoCookie,
  COOKIE_BUSCA_PIPELINE,
  PARAMETRO_CHAVE_BUSCA,
} from "@/modules/crm/pipeline/busca-fora-da-url";
import { FiltrosPipeline } from "@/modules/crm/pipeline/componentes/filtros-pipeline";
import { FormularioLead } from "@/modules/crm/pipeline/componentes/formulario-lead";
import { QuadroPipeline } from "@/modules/crm/pipeline/componentes/quadro-pipeline";
import { ColunaEquipe } from "@/modules/crm/pipeline/componentes/equipe";
import {
  avisoOcultosDaEquipe,
  semFamiliasDaEquipe,
} from "@/modules/crm/pipeline/equipe";
import type { CartaoEquipe } from "@/modules/crm/pipeline/equipe";
import { GraficosSomenteLeitura } from "@/modules/crm/pipeline/componentes/graficos-somente-leitura";
import { FiltrosSomenteLeitura } from "@/modules/crm/pipeline/componentes/filtros-somente-leitura";
import { QuadroSomenteLeitura } from "@/modules/crm/pipeline/componentes/quadro-somente-leitura";
import type { ColunaConfig } from "@/modules/crm/pipeline/colunas";
import {
  lerColunasPipeline,
  listarAtendimentoTela,
  listarEquipeTela,
  listarPipelineTela,
  listarPosVendaTela,
} from "@/modules/crm/pipeline/dados";
import {
  ORDEM_P3,
  ORDEM_P4,
  ROTULO_ESTADO_ACOMPANHAMENTO,
  ROTULO_ESTAGIO_P4,
} from "@/modules/crm/pipeline/estagios";
import type {
  AbaPipeline,
  CartaoSomenteLeitura,
} from "@/modules/crm/pipeline/somente-leitura";
import { situacaoSessaoValida } from "@/modules/crm/pipeline/sessao-nao-realizada";
import type {
  CartaoPipelineTela,
  FiltroPipelineTela,
} from "@/modules/crm/pipeline/tipos";

export const metadata: Metadata = { title: "Vendas · Kraamzorg OS" };

type Pesquisa = Record<string, string | string[] | undefined>;

function texto(pesquisa: Pesquisa, chave: string): string | undefined {
  const valor = pesquisa[chave];
  const primeiro = Array.isArray(valor) ? valor[0] : valor;
  return primeiro?.trim() || undefined;
}

function numero(pesquisa: Pesquisa, chave: string): number | undefined {
  const bruto = texto(pesquisa, chave);
  if (!bruto) return undefined;
  const valor = Number(bruto);
  return Number.isFinite(valor) ? valor : undefined;
}

/**
 * Pipeline comercial (P15): lista agrupada por estágio no celular, kanban
 * no computador (protótipo `comercial-pipeline.html`). Pipeline 1 é
 * "Entrada e qualificação"; pipeline 2, "Venda e pré-atendimento" (PRD 7.1
 * e 7.2). A rota é registrada em `src/lib/navegacao` pela casca (P10); esta
 * página só troca o conteúdo, dentro de `src/app/(app)/pipeline`.
 */
export default async function PaginaPipeline({
  searchParams,
}: {
  searchParams: Promise<Pesquisa>;
}) {
  const sessao = await exigirSessao("/pipeline");
  const pesquisa = await searchParams;
  const bruto = texto(pesquisa, "pipeline");
  const aba: AbaPipeline =
    bruto === "2" ? 2 : bruto === "3" ? 3 : bruto === "4" ? 4 : 1;
  // Kanban, Lista ou Tabela (item 49): só nas abas 1 e 2; a escolha fica na URL.
  const visao = aba <= 2 ? visaoValida(texto(pesquisa, "visao")) : "kanban";
  const ordem = colunaValida(texto(pesquisa, "ordem"));
  const direcao = texto(pesquisa, "dir") === "desc" ? "desc" : "asc";
  // As abas 3 e 4 só leem; o filtro e os gráficos de 1 e 2 usam 1 ou 2.
  const pipeline: NumeroPipeline = aba === 2 ? 2 : 1;
  // Só a aba 4 tem gráfico com data (a resposta da pesquisa); quadros, lista e
  // os gráficos das abas 1 a 3 são o retrato de agora e não levam a barra.
  const periodo = aba === 4 ? resolverPeriodo(pesquisa, "30d") : undefined;
  const podeCadastrar =
    sessao.papeis.includes("comercial") || sessao.papeis.includes("diretoria");

  const podeMarcarEquipe = sessao.papeis.some((p) =>
    ["comercial", "coordenacao", "diretoria"].includes(p),
  );

  const situacaoSessao =
    pipeline === 1
      ? situacaoSessaoValida(texto(pesquisa, "situacaoSessao"))
      : undefined;

  // LGPD-03: o termo da busca vem do cookie, nunca da URL; o endereço traz
  // só a chave que diz que a busca guardada é a desta navegação.
  const chaveBusca = texto(pesquisa, PARAMETRO_CHAVE_BUSCA);
  const busca = buscaDoCookie(
    (await cookies()).get(COOKIE_BUSCA_PIPELINE)?.value,
    chaveBusca,
  );

  const filtro: FiltroPipelineTela = {
    pipeline,
    regiaoId: texto(pesquisa, "regiaoId"),
    classificacao: texto(pesquisa, "classificacao") as
      ClassificacaoLead | undefined,
    busca,
    minhas: texto(pesquisa, "minhas") === "1",
    semanasMin: numero(pesquisa, "semanasMin"),
    semanasMax: numero(pesquisa, "semanasMax"),
    situacaoSessao,
  };

  let cartoes: CartaoPipelineTela[] = [];
  // [D-40] Enfermeiras, prestadores, fornecedores e parceiros: coluna própria no quadro 1.
  let equipe: CartaoEquipe[] = [];
  // Quantos cartões saíram do quadro 1 por estarem na coluna da equipe.
  let ocultosDaEquipe = 0;
  // Colunas de exibição dos quadros 1 e 2 (PRD 7.2 [v4.8, R6c]); a leitura nunca falha.
  let colunasQuadro: ColunaConfig[] | undefined;
  let regioes: Awaited<
    ReturnType<
      Awaited<
        ReturnType<typeof obterRepositorios>
      >["configuracoes"]["listarRegioes"]
    >
  > = [];
  let leitura: CartaoSomenteLeitura[] = [];
  const nomesResponsaveis = new Map<string, string>();
  let posVendaRestrito = false;
  let falhou = false;
  try {
    const { configuracoes, usuarios } = await obterRepositorios();
    if (aba <= 2) {
      // [v4.8, ação 52] As três consultas saem juntas; antes a lista de
      // pessoas vinha primeiro, sozinha, e as outras duas esperavam por ela.
      // Nome do responsável só para a Lista e a Tabela; sem permissão de listar, a coluna fica em branco.
      const usuariosP =
        visao !== "kanban"
          ? usuarios.listarUsuarios().catch(() => [])
          : Promise.resolve([]);
      let listaUsuarios: Awaited<typeof usuariosP>;
      [cartoes, regioes, listaUsuarios, colunasQuadro, equipe] =
        await Promise.all([
          listarPipelineTela(filtro),
          configuracoes.listarRegioes(),
          usuariosP,
          lerColunasPipeline(pipeline),
          // A coluna da equipe só existe no quadro 1: no 2 nem se consulta.
          pipeline === 1 ? listarEquipeTela() : Promise.resolve([]),
        ]);
      // Quem está na coluna da equipe não aparece como lead (quadro, lista, tabela e gráficos).
      // Só no quadro 1. No kanban a coluna explica a ausência; na lista e na tabela, o aviso.
      if (pipeline === 1) {
        const antes = cartoes.length;
        cartoes = semFamiliasDaEquipe(cartoes, equipe);
        ocultosDaEquipe = antes - cartoes.length;
      }
      if (visao !== "kanban") {
        for (const u of listaUsuarios) nomesResponsaveis.set(u.id, u.nome);
        if (sessao.usuarioId && !nomesResponsaveis.has(sessao.usuarioId))
          nomesResponsaveis.set(sessao.usuarioId, "Você");
      }
    } else if (aba === 3) {
      const regiaoId = texto(pesquisa, "regiaoId");
      [leitura, regioes] = await Promise.all([
        listarAtendimentoTela({ regiaoId, busca: filtro.busca }),
        configuracoes.listarRegioes(),
      ]);
    } else {
      const r = await listarPosVendaTela(filtro.busca);
      leitura = r.cartoes;
      posVendaRestrito = r.restrito;
    }
  } catch {
    falhou = true;
  }
  const colunasLeitura =
    aba === 3
      ? ORDEM_P3.map((e) => ({
          estagio: e,
          rotulo: ROTULO_ESTADO_ACOMPANHAMENTO[e],
        }))
      : ORDEM_P4.map((e) => ({ estagio: e, rotulo: ROTULO_ESTAGIO_P4[e] }));

  return (
    <>
      <CabecalhoTela
        titulo="Vendas"
        subtitulo="Cada família que chegou, na etapa da venda em que está. Toque no cartão para abrir a ficha."
        lateral={
          <>
            <Botao
              asChild
              variante="fantasma"
              tamanho="compacto"
              iconeEsquerda={<Users aria-hidden="true" className="size-4" />}
            >
              <Link href="/pipeline/duplicatas">Cadastros repetidos</Link>
            </Botao>
            {periodo ? (
              <BarraPeriodo
                caminho="/pipeline"
                periodo={periodo}
                busca={pesquisa}
                hoje={hojeBrasilia()}
              />
            ) : null}
            {podeCadastrar && aba === 1 ? (
              <div data-tour="/pipeline:cadastrar">
                <FormularioLead />
              </div>
            ) : null}
          </>
        }
      />

      {/* Abas em pílula (DESIGN.md, 2.9): as duas etapas do funil. */}
      <AbasPilula
        rotulo="Etapas da venda"
        idTour="/pipeline:quadros"
        ativa={String(aba)}
        larga="celular"
        // No celular, 2 por linha: as quatro etapas ficam à vista, sem rolar.
        className="tablet:inline-flex mt-1 grid grid-cols-2"
        abas={[
          {
            valor: "1",
            rotulo: "1 · Entrada e qualificação",
            href: `/pipeline?pipeline=1${visao === "kanban" ? "" : `&visao=${visao}`}`,
          },
          {
            valor: "2",
            rotulo: "2 · Venda e pré-atendimento",
            href: `/pipeline?pipeline=2${visao === "kanban" ? "" : `&visao=${visao}`}`,
          },
          {
            valor: "3",
            rotulo: "3 · Atendimento",
            href: "/pipeline?pipeline=3",
          },
          {
            valor: "4",
            rotulo: "4 · Pós-venda",
            href: "/pipeline?pipeline=4",
          },
        ]}
      />

      {aba <= 2 ? (
        <AbasPilula
          rotulo="Como ver as famílias"
          ativa={visao}
          className="mt-2"
          abas={VISOES.map((v) => ({
            valor: v.valor,
            rotulo: v.rotulo,
            // Troca só a visão; etapa e filtros ficam, a ordem volta ao padrão.
            href: `/pipeline?${consultaDaTela(pesquisa, { visao: v.valor === "kanban" ? null : v.valor, ordem: null, dir: null })}`,
          }))}
        />
      ) : null}

      <div className="pt-2" data-tour="/pipeline:filtros">
        {aba <= 2 ? (
          <FiltrosPipeline
            pipeline={pipeline}
            regioes={regioes}
            valores={{
              busca: filtro.busca,
              chaveBusca,
              regiaoId: filtro.regiaoId,
              classificacao: filtro.classificacao,
              minhas: filtro.minhas,
              semanasMin: texto(pesquisa, "semanasMin"),
              semanasMax: texto(pesquisa, "semanasMax"),
              situacaoSessao,
              visao: visao === "kanban" ? undefined : visao,
            }}
          />
        ) : (
          <FiltrosSomenteLeitura
            pipeline={aba as 3 | 4}
            regioes={aba === 3 ? regioes : undefined}
            busca={filtro.busca}
            regiaoId={texto(pesquisa, "regiaoId")}
          />
        )}
      </div>

      <div className="pt-2">
        {falhou ? (
          <FaixaAlerta
            variante="erro"
            titulo="Não foi possível carregar as vendas agora"
          >
            Confira a conexão e recarregue a página. Se continuar, avise a
            equipe técnica.
          </FaixaAlerta>
        ) : aba >= 3 ? (
          posVendaRestrito ? (
            <FaixaAlerta variante="info" titulo="Pós-venda é da coordenação">
              Esta aba aparece para a coordenação e a diretoria. Peça a elas o
              andamento das pesquisas.
            </FaixaAlerta>
          ) : (
            <>
              <QuadroSomenteLeitura
                key={aba}
                colunas={colunasLeitura}
                cartoes={leitura}
                nomeAba={aba === 3 ? "atendimento" : "pós-venda"}
              />
              <GraficosSomenteLeitura
                colunas={colunasLeitura}
                cartoes={leitura}
                comClassificacao={aba === 4}
                periodo={periodo}
              />
            </>
          )
        ) : visao !== "kanban" ? (
          (() => {
            const linhas = ordenarLinhas(
              montarLinhas(
                pipeline,
                cartoes,
                nomesResponsaveis,
                localidade,
                colunasQuadro,
              ),
              visao === "lista" ? "etapa" : ordem,
              visao === "lista" ? "asc" : direcao,
            );
            const aviso = avisoOcultosDaEquipe(ocultosDaEquipe);
            return (
              <>
                {aviso ? <Nota className="mb-3">{aviso}</Nota> : null}
                {visao === "lista" ? (
                  <ListaPipeline linhas={linhas} />
                ) : (
                  <TabelaPipeline
                    linhas={linhas}
                    ordem={ordem}
                    direcao={direcao}
                    pesquisa={pesquisa}
                  />
                )}
              </>
            );
          })()
        ) : (
          <>
            <div data-tour="/pipeline:colunas">
              <QuadroPipeline
                pipeline={pipeline}
                cartoes={cartoes}
                papeis={sessao.papeis}
                colunas={colunasQuadro}
                colunaDepoisDaPrimeira={
                  pipeline === 1 &&
                  podeMarcarEquipe &&
                  (cartoes.length > 0 || equipe.length > 0) ? (
                    <ColunaEquipe cartoes={equipe} />
                  ) : undefined
                }
              />
            </div>
            <GraficosPipeline cartoes={cartoes} pipeline={pipeline} />
            {pipeline === 1 ? (
              <>
                <Nota className="mt-4">
                  <b className="font-semibold">Coluna Nutrição.</b> Aqui ficam
                  as famílias que ainda estão grávidas e não fecharam. A
                  mensagem de acompanhamento sai conforme a semana da gestação e
                  muda sozinha quando a data prevista do parto é corrigida.
                </Nota>
              </>
            ) : (
              <Nota className="mt-4">
                <b className="font-semibold">
                  Aguardando assinatura e pagamento.
                </b>{" "}
                A família fica nessa coluna enquanto faltar a assinatura, o
                pagamento ou os dois, e as etiquetas do cartão dizem o que
                falta. Da venda realizada em diante, o cartão mostra a idade
                gestacional no lugar da nota.
              </Nota>
            )}
          </>
        )}
      </div>
    </>
  );
}
