import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CascaApp } from "@/components/shell/casca-app";
import { exigirSessao } from "@/lib/auth/sessao";

/**
 * A equipe do painel também instala o app. Manifesto próprio (mesmos nome,
 * cores e ícones do portal da enfermeira) para abrir no Início do painel,
 * e não no Hoje da enfermeira.
 */
export const metadata: Metadata = {
  manifest: "/manifest-equipe.webmanifest",
  icons: { apple: "/icones/apple-touch-icon.png" },
};

/**
 * Painel de diretoria, comercial, coordenação, financeiro e marketing. O
 * proxy já barrou quem não entrou ou não fez o MFA; aqui a sessão é lida
 * de novo (segunda barreira: pode ter sido revogada no meio do caminho) e
 * a casca monta a navegação do papel.
 */
export default async function LayoutApp({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  return <CascaApp sessao={sessao}>{children}</CascaApp>;
}
