import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { Card, CardHead } from "@/components/mockup";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { CampoSelecao } from "@/components/ui/campo-selecao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { TabelaLista } from "@/components/ui/tabela-lista";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { PaginaLog } from "@/lib/dados/tipos";
import { formatarDataHora } from "@/lib/formatacao";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import {
  buscaDaPagina,
  filtroLogDaBusca,
  legivel,
  ROTULO_ACAO,
  type BuscaLog,
} from "@/modules/auditoria/filtro";

export const metadata: Metadata = {
  title: "Registro de auditoria · Kraamzorg OS",
};

/**
 * Log de auditoria (Auditoria 2 S-06): quem abriu ou mudou cada dado, e
 * quando. Só a diretoria, em AAL2 (api.log_auditoria_consulta, 0066). A
 * tela mostra quando, quem, a ação, o dado e o nome dos campos, nunca os
 * valores; cada consulta também fica no log.
 */
export default async function PaginaAuditoria({
  searchParams,
}: {
  searchParams: Promise<BuscaLog>;
}) {
  const usuario = await exigirSessao("/auditoria");
  const tela = filtroLogDaBusca(await searchParams, hojeBrasilia());

  let pagina: PaginaLog | null = null;
  let situacao: "ok" | "mfa" | "sem_permissao" | "erro" = "ok";
  if (usuario.aal !== "aal2") {
    situacao = "mfa";
  } else {
    try {
      pagina = await (
        await obterRepositorios()
      ).usuarios.consultarLog(tela.filtro);
    } catch (erro) {
      situacao =
        erro instanceof ErroRepositorio && erro.codigo === "sem_permissao"
          ? "sem_permissao"
          : "erro";
      if (situacao === "erro") {
        console.error(
          "[tela-erro] /auditoria",
          erro instanceof Error ? erro.message : erro,
        );
      }
    }
  }

  const totalPaginas = pagina
    ? Math.max(1, Math.ceil(pagina.total / pagina.porPagina))
    : 1;

  return (
    <>
      <CabecalhoTela
        titulo="Registro de auditoria"
        subtitulo="Quem abriu ou mudou cada dado, e quando. Os valores pessoais e de saúde nunca aparecem aqui, só o nome dos campos."
      />
      <div className="flex flex-col gap-3.5 pt-3.5">
        {situacao === "mfa" ? (
          <div className="rounded-3 bg-superficie shadow-1 flex max-w-[560px] flex-col gap-3 p-5">
            <p className="text-corpo text-texto flex items-start gap-3">
              <LockKeyhole
                className="text-texto-2 mt-1 size-4 shrink-0"
                aria-hidden="true"
                strokeWidth={1.75}
              />
              O registro mostra quem leu dados de saúde e de contrato, por isso
              pede o código do aplicativo de verificação antes de abrir.
            </p>
            <Botao
              asChild
              variante="secundario"
              tamanho="compacto"
              className="self-start"
            >
              <Link
                href={`${usuario.aalPossivel === "aal2" ? "/mfa/desafio" : "/mfa/cadastro"}?proximo=${encodeURIComponent("/auditoria")}`}
              >
                Confirmar com o código
              </Link>
            </Botao>
          </div>
        ) : situacao === "sem_permissao" ? (
          <FaixaAlerta
            variante="info"
            titulo="O registro de auditoria é só da diretoria"
          >
            A consulta do registro de auditoria é da diretoria, com o código do
            aplicativo.
          </FaixaAlerta>
        ) : situacao === "erro" || !pagina ? (
          <FaixaAlerta variante="erro" titulo="O registro não abriu agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : (
          <>
            <form
              method="get"
              className="rounded-3 bg-superficie shadow-1 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end"
            >
              <CampoTexto
                rotulo="De"
                name="de"
                type="date"
                defaultValue={tela.de}
              />
              <CampoTexto
                rotulo="Até"
                name="ate"
                type="date"
                defaultValue={tela.ate}
              />
              <CampoSelecao
                rotulo="Pessoa"
                name="pessoa"
                vazio="Todas"
                defaultValue={tela.filtro.usuarioId ?? ""}
                opcoes={pagina.opcoes.pessoas.map((p) => ({
                  valor: p.id,
                  rotulo: p.nome,
                }))}
              />
              <CampoSelecao
                rotulo="Ação"
                name="acao"
                vazio="Todas"
                defaultValue={tela.filtro.acao ?? ""}
                opcoes={pagina.opcoes.acoes.map((a) => ({
                  valor: a,
                  rotulo: ROTULO_ACAO[a] ?? a,
                }))}
              />
              <CampoSelecao
                rotulo="Dado"
                name="entidade"
                vazio="Todos"
                defaultValue={tela.filtro.entidade ?? ""}
                opcoes={pagina.opcoes.entidades.map((e) => ({
                  valor: e,
                  rotulo: legivel(e),
                }))}
              />
              <Botao type="submit" variante="primario" tamanho="compacto">
                Filtrar
              </Botao>
            </form>

            {pagina.itens.length === 0 ? (
              <EstadoVazio
                nivelTitulo="h2"
                titulo="Nenhum registro neste filtro"
                texto="Amplie o período ou tire um filtro. Cada vez que alguém abre ou muda um dado, um registro novo aparece aqui."
              />
            ) : (
              <Card className="min-w-0 overflow-hidden max-[719px]:border-0 max-[719px]:bg-transparent max-[719px]:shadow-none">
                <CardHead
                  titulo="Registros"
                  direita={`${pagina.total} ${pagina.total === 1 ? "registro" : "registros"}`}
                  className="max-[719px]:hidden"
                />
                <TabelaLista
                  rotulo="Registros de auditoria"
                  colunas={[
                    { chave: "quando", rotulo: "Quando", principal: true },
                    { chave: "acao", rotulo: "Ação", canto: true },
                    { chave: "quem", rotulo: "Quem" },
                    { chave: "entidade", rotulo: "Dado" },
                    { chave: "campos", rotulo: "Campos" },
                  ]}
                  linhas={pagina.itens.map((l) => ({
                    id: String(l.id),
                    valores: {
                      quando: (
                        <span className="font-mono">
                          {formatarDataHora(l.quando)}
                        </span>
                      ),
                      acao: ROTULO_ACAO[l.acao] ?? l.acao,
                      quem:
                        l.quem ??
                        (l.origem ? `Sistema (${l.origem})` : "Sistema"),
                      entidade: (
                        <span className="flex flex-col">
                          <span>{legivel(l.entidade)}</span>
                          {l.entidadeId ? (
                            <span className="text-apoio text-texto-2 font-mono [overflow-wrap:anywhere]">
                              {l.entidadeId}
                            </span>
                          ) : null}
                        </span>
                      ),
                      campos: l.campos.length ? (
                        <span className="[overflow-wrap:anywhere]">
                          {l.campos.map(legivel).join(", ")}
                        </span>
                      ) : (
                        "Sem campos"
                      ),
                    },
                  }))}
                />
              </Card>
            )}

            {totalPaginas > 1 ? (
              <nav
                aria-label="Páginas do registro de auditoria"
                className="flex flex-wrap items-center gap-3"
              >
                {pagina.pagina > 1 ? (
                  <Botao asChild variante="secundario" tamanho="compacto">
                    <Link href={buscaDaPagina(tela, pagina.pagina - 1)}>
                      Página anterior
                    </Link>
                  </Botao>
                ) : null}
                <span className="text-apoio text-texto-2">
                  Página {pagina.pagina} de {totalPaginas}
                </span>
                {pagina.pagina < totalPaginas ? (
                  <Botao asChild variante="secundario" tamanho="compacto">
                    <Link href={buscaDaPagina(tela, pagina.pagina + 1)}>
                      Próxima página
                    </Link>
                  </Botao>
                ) : null}
              </nav>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
