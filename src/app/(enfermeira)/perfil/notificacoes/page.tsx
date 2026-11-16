import type { Metadata } from "next";
import { exigirSessao } from "@/lib/auth/sessao";
import { TelaNotificacoes } from "@/modules/mensageria/notificacoes/componentes/tela-notificacoes";

export const metadata: Metadata = { title: "Notificações · Kraamzorg OS" };

/**
 * [R6b] Notificações no portal da enfermeira, que não tem a aba Mais: a mesma
 * tela de `/mais/notificacoes`, pelo atalho do Perfil e pelo sino. Mora sob
 * `/perfil` porque a navegação do papel já abre esse caminho (e tudo abaixo
 * dele). A contadora não tem papel aqui (O-22).
 */
export default async function PaginaNotificacoesEnfermeira() {
  await exigirSessao("/perfil/notificacoes");
  return <TelaNotificacoes />;
}
