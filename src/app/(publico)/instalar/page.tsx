import type { Metadata, Viewport } from "next";
import { TelaInstalar } from "@/modules/operacao/instalacao/tela-instalar";

// Sem dado nenhum e sem nome de família. A página liga o manifesto e o ícone
// da tela inicial: é dela que o navegador reconhece o app como instalável.
// O atalho do painel da equipe chega com ?app=equipe: o app instalado dali abre
// no painel (/inicio), não no portal da enfermeira (/hoje). Só esse valor é lido.
type Props = { searchParams: Promise<{ app?: string | string[] }> };

export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const equipe = (await searchParams).app === "equipe";
  return {
    title: "Instalar o aplicativo · Kraamzorg",
    robots: { index: false, follow: false },
    manifest: equipe ? "/manifest-equipe.webmanifest" : "/manifest.webmanifest",
    icons: { apple: "/icones/apple-touch-icon.png" },
    appleWebApp: {
      capable: true,
      title: "Kraamzorg",
      statusBarStyle: "default",
    },
  };
}

export const viewport: Viewport = { viewportFit: "cover" };

/**
 * Instalação guiada do aplicativo da enfermeira (P11 item 2). Pública: quem
 * recebe o link do guia ainda não entrou.
 */
export default async function PaginaInstalar({ searchParams }: Props) {
  return <TelaInstalar equipe={(await searchParams).app === "equipe"} />;
}
