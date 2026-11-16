import type { Metadata } from "next";
import { Card, CardBody, CardHead, Nota } from "@/components/mockup";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { exigirSessao } from "@/lib/auth/sessao";
import { PreferenciasAreas } from "@/modules/mensageria/notificacoes/componentes/preferencias-areas";
import { listarAreasNotificacao } from "@/modules/mensageria/notificacoes/preferencias";

export const metadata: Metadata = { title: "Notificações · Kraamzorg OS" };

/**
 * [v4.8] Notificações (PRD 6.7 e 13): cada pessoa escolhe de quais áreas quer
 * receber aviso. As clínicas aparecem na lista, sempre ligadas e sem botão.
 */
// ponytail: só as preferências. A lista dos avisos recentes fica para quando
// a central tiver sino na casca: vários títulos de `notificacao` ainda são
// códigos internos e precisam de rótulo antes de ir para a tela.
export default async function PaginaNotificacoes() {
  await exigirSessao();
  const areas = await listarAreasNotificacao().catch(() => null);

  return (
    <>
      <CabecalhoTela
        titulo="Notificações"
        subtitulo="Escolha de quais áreas você quer receber aviso."
      />
      <Nota className="mt-3.5">
        Desligar uma área só faz o sistema parar de avisar você. As telas e as
        suas permissões continuam iguais.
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
    </>
  );
}
