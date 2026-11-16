import { Card, CardBody, CardHead, Nota } from "@/components/mockup";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { lerCentral } from "../central";
import { listarAreasNotificacao } from "../preferencias";
import { PreferenciasAreas } from "./preferencias-areas";
import { BotaoMarcarTodas, ListaAvisos } from "./lista-avisos";

/**
 * [v4.8, R6b] Tela Notificações (PRD 6.7 e 13), a mesma na casca da equipe
 * (`/mais/notificacoes`) e na da enfermeira (`/perfil/notificacoes`): cada
 * pessoa escolhe de quais áreas quer receber aviso e vê a lista inteira da
 * central, com o que ainda não leu. As clínicas aparecem na lista, sempre
 * ligadas e sem botão. O sino do topo mostra os mais recentes.
 */
export async function TelaNotificacoes() {
  const [areas, central] = await Promise.all([
    listarAreasNotificacao().catch(() => null),
    lerCentral().catch(() => null),
  ]);

  return (
    <>
      <CabecalhoTela
        titulo="Notificações"
        subtitulo="Os seus avisos e as áreas de que você quer receber aviso."
      />
      <Nota className="mt-3.5">
        Desligar uma área tira os avisos dela da sua lista e para o aviso no
        celular. As telas e as suas permissões continuam iguais.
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
          {central === null ? (
            <p className="text-apoio text-texto-2">
              Não foi possível carregar os avisos agora. Atualize a tela em
              instantes.
            </p>
          ) : central.avisos.length === 0 ? (
            <p className="text-apoio text-texto-2">
              Nenhum aviso por aqui. Quando houver, ele aparece nesta lista.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <BotaoMarcarTodas naoLidas={central.naoLidas} />
              <ListaAvisos avisos={central.avisos} />
            </div>
          )}
        </CardBody>
      </Card>
    </>
  );
}
