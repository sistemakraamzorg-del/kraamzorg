import "server-only";
import { headers } from "next/headers";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { modoDados } from "@/lib/dados/modo";
import type { AvisoEvolucao } from "@/lib/dados/tipos-evolucao";
import { origemPublicaDoApp } from "@/lib/integracoes/fabrica";
import { despacharNotificacao } from "@/modules/mensageria/notificacoes/despachar";
import { obterPreferenciasRepositorio } from "@/modules/mensageria/notificacoes/preferencias";

/** Endereço público do app, para montar link absoluto em aviso e em relatório. */
export async function enderecoDoApp(): Promise<string> {
  const cabecalhos = await headers();
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host");
  const protocolo =
    cabecalhos.get("x-forwarded-proto") ??
    (host?.startsWith("127.0.0.1") || host?.startsWith("localhost")
      ? "http"
      : "https");
  return origemPublicaDoApp(`${protocolo}://${host ?? "localhost"}`);
}

/**
 * Avisos da evolução (PRD 9.5 e 23.3, migration 0074). O banco já gravou a
 * notificação (canal "app") e devolveu o texto de `mensagem_modelo`; aqui
 * saem os canais que só o servidor do app alcança: o WhatsApp interno da
 * coordenadora (`coordenacao_clinica_telefone`; vazio, o canal não sai) e o
 * aviso no aparelho da enfermeira. Aviso interno não passa pelo freio.
 *
 * O aviso é cortesia: qualquer falha aqui fica calada, porque a entrega e a
 * aprovação já valeram no banco. Na demonstração nada sai.
 *
 * ponytail: despacho direto daqui porque nenhum gatilho do banco chama
 * /api/interno/notificar ainda. Quando existir um despacho geral de
 * `notificacao`, este sai, senão o aviso chega em dobro.
 */
export async function despacharAvisoEvolucao(
  aviso: AvisoEvolucao | null,
): Promise<void> {
  if (!aviso || modoDados() === "demonstracao") return;
  try {
    const canais = aviso.canais.filter((c) => c !== "app");
    if (canais.length === 0) return;
    const usuarioId = aviso.usuarioId ?? undefined;
    let whatsappInterno: { telefoneOuJid: string }[] = [];
    if (!usuarioId && canais.includes("whatsapp_interno")) {
      const { assistencial } = await obterRepositorios();
      const telefone = (await assistencial.telefoneCoordenacao()).trim();
      if (telefone) whatsappInterno = [{ telefoneOuJid: telefone }];
    }
    await despacharNotificacao({
      titulo: aviso.titulo,
      corpo: aviso.link ? `${await enderecoDoApp()}${aviso.link}` : null,
      canais,
      whatsappInterno,
      usuarioId,
      preferencias: usuarioId
        ? await obterPreferenciasRepositorio().obter(usuarioId)
        : undefined,
    });
  } catch {
    // Sem aviso externo desta vez; a notificação segue gravada no app.
  }
}
