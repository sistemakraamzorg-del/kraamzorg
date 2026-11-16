import type { Metadata } from "next";
import { exigirSessao } from "@/lib/auth/sessao";
import { TelaNotificacoes } from "@/modules/mensageria/notificacoes/componentes/tela-notificacoes";

export const metadata: Metadata = { title: "Notificações · Kraamzorg OS" };

/** [v4.8, R6b] Notificações da equipe (PRD 6.7): áreas de aviso e a lista da central. */
export default async function PaginaNotificacoes() {
  await exigirSessao();
  return <TelaNotificacoes />;
}
