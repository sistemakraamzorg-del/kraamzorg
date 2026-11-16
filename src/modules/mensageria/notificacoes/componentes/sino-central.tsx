import { lerCentral } from "../central";
import { SinoNotificacoes } from "./sino-notificacoes";

/**
 * O sino com os dados da central de quem está logado. A casca o renderiza
 * dentro de um `Suspense`, para a consulta não segurar a tela. Se a central
 * não responder (sem sinal, MFA pendente, banco sem a migration), o sino
 * some em vez de derrubar a casca: a tela Notificações continua no menu.
 */
export async function SinoCentral({ hrefTela }: { hrefTela: string }) {
  const central = await lerCentral().catch(() => null);
  if (!central) return null;
  return (
    <SinoNotificacoes
      naoLidas={central.naoLidas}
      avisos={central.avisos}
      hrefTela={hrefTela}
    />
  );
}
