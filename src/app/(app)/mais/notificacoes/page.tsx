import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, CardHead, Nota } from "@/components/mockup";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { exigirSessao } from "@/lib/auth/sessao";
import { formatarDataHora } from "@/lib/formatacao";
import { listarNotificacoes } from "@/modules/mensageria/notificacoes/central";
import { PreferenciasAreas } from "@/modules/mensageria/notificacoes/componentes/preferencias-areas";
import { listarAreasNotificacao } from "@/modules/mensageria/notificacoes/preferencias";

export const metadata: Metadata = { title: "Notificações · Kraamzorg OS" };

/**
 * [v4.8] Notificações (PRD 6.7 e 13): cada pessoa escolhe de quais áreas quer
 * receber aviso. As clínicas aparecem na lista, sempre ligadas e sem botão.
 */
// ponytail: lista simples dos 50 avisos mais recentes, sem marcar como lido e
// sem o corpo do aviso (pode trazer detalhe de saúde). Vários títulos de
// `notificacao` ainda são códigos internos (`visita_reagendada`): esses
// aparecem com um rótulo neutro até ganharem texto próprio na origem.
const TITULO_NEUTRO = "Aviso do sistema";
const ehCodigoInterno = (titulo: string) => /^[a-z0-9_]+$/.test(titulo);

export default async function PaginaNotificacoes() {
  await exigirSessao();
  const [areas, avisos] = await Promise.all([
    listarAreasNotificacao().catch(() => null),
    listarNotificacoes().catch(() => null),
  ]);

  return (
    <>
      <CabecalhoTela
        titulo="Notificações"
        subtitulo="Escolha de quais áreas você quer receber aviso."
      />
      <Nota className="mt-3.5">
        Desligar uma área tira os avisos dela da sua lista, aqui embaixo. As
        telas e as suas permissões continuam iguais.
      </Nota>
      <Card className="mt-3.5 max-w-[560px]">
        <CardHead titulo="Áreas" />
        <CardBody>
          {areas === null ? (
            <p className="text-apoio text-texto-2">
              Não foi possível carregar as áreas agora. Atualize a tela em
              instantes.
            </p>
          ) : areas.length === 0 ? (
            <p className="text-apoio text-texto-2">
              Nenhuma área cadastrada ainda. Todos os avisos chegam.
            </p>
          ) : (
            <PreferenciasAreas areas={areas} />
          )}
        </CardBody>
      </Card>
      <Card className="mt-3.5 max-w-[560px]">
        <CardHead titulo="Avisos recentes" />
        <CardBody>
          {avisos === null ? (
            <p className="text-apoio text-texto-2">
              Não foi possível carregar os avisos agora. Atualize a tela em
              instantes.
            </p>
          ) : avisos.length === 0 ? (
            <p className="text-apoio text-texto-2">
              Nenhum aviso por aqui. Quando houver, ele aparece nesta lista.
            </p>
          ) : (
            <ul className="flex flex-col">
              {avisos.map((aviso) => (
                <li
                  key={aviso.id}
                  className="border-linha flex items-center justify-between gap-3 border-b py-3 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="text-corpo text-texto wrap-anywhere">
                      {ehCodigoInterno(aviso.titulo)
                        ? TITULO_NEUTRO
                        : aviso.titulo}
                    </p>
                    <p className="text-apoio text-texto-2">
                      {formatarDataHora(aviso.criadaEm)}
                    </p>
                  </div>
                  {aviso.link?.startsWith("/") &&
                  !aviso.link.startsWith("//") ? (
                    <Link
                      href={aviso.link}
                      className="text-apoio text-marinho min-h-toque inline-flex shrink-0 items-center font-medium underline"
                    >
                      Abrir
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </>
  );
}
