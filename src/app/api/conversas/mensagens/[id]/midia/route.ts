import { NextResponse } from "next/server";
import { z } from "zod";
import { decidirAcesso } from "@/lib/auth/acesso";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { modoDados } from "@/lib/dados/modo";
import { TIPOS_COM_ARQUIVO } from "@/modules/agente/conversa-detalhe/midia";
import { envioWhatsApp } from "@/modules/isadora/uazapi";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * `GET /api/conversas/mensagens/[id]/midia` (R11, PRD D-41): abre, sob
 * demanda, a foto, o áudio ou o documento de uma mensagem da conversa.
 * Baixa da UAZAPI na hora (`/message/download`) e devolve os bytes, sem
 * guardar nada e sem cache; o link público da UAZAPI nunca chega ao navegador.
 *
 * Quem pode: quem abre `/conversas` e lê a mensagem pela RLS de `mensagem`
 * (a leitura usa o cliente da sessão, nunca `service_role`). O id na URL é o
 * da mensagem no sistema, sem nome de ninguém.
 *
 * Só sai `inline` o que o navegador mostra sem executar (lista abaixo). O
 * resto, inclusive HTML e SVG que a família possa mandar, sai como arquivo
 * para baixar, com tipo genérico.
 */
const EXTENSOES_INLINE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/webm": "webm",
  "video/mp4": "mp4",
  "application/pdf": "pdf",
};

// Teto técnico: a Vercel não devolve resposta de função acima de cerca de 4,5 MB.
const RESPOSTA_MAX_BYTES = 4_300_000;

function falha(erro: string, status: number) {
  return NextResponse.json(
    { erro },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(
  _request: Request,
  contexto: { params: Promise<{ id: string }> },
) {
  const { id } = await contexto.params;
  if (!z.uuid().safeParse(id).success) return falha("Mensagem inválida.", 400);

  const sessao = await obterSessao();
  if (!sessao) return falha("Sua sessão terminou. Entre de novo.", 401);
  if (decidirAcesso("/conversas", sessao).tipo !== "seguir") {
    return falha("Seu acesso não permite abrir este arquivo.", 403);
  }
  // A demonstração não tem provedor de onde baixar.
  if (modoDados() === "demonstracao") return falha("Arquivo indisponível.", 404);

  const cliente = await criarClienteServidor();
  const { data: mensagem } = await cliente
    .from("mensagem")
    .select("tipo, wa_message_id")
    .eq("id", id)
    .maybeSingle();
  if (
    !mensagem?.wa_message_id ||
    !TIPOS_COM_ARQUIVO.includes(mensagem.tipo)
  ) {
    return falha("Arquivo indisponível.", 404);
  }

  // MP3 no áudio: o OGG do WhatsApp não toca no Safari do iPhone.
  const midia = await envioWhatsApp().baixarMidia(mensagem.wa_message_id, {
    mp3: mensagem.tipo === "audio",
  });
  if (!midia) {
    return falha(
      "O WhatsApp não devolveu o arquivo agora. Tente de novo ou abra no WhatsApp.",
      502,
    );
  }

  // Confere pelo tamanho do base64 antes de decodificar (cerca de 4/3 dos bytes).
  const grandeDemais = midia.base64.length > Math.ceil(RESPOSTA_MAX_BYTES / 3) * 4 + 4;
  const bytes = grandeDemais ? null : Buffer.from(midia.base64, "base64");
  if (!bytes || bytes.byteLength > RESPOSTA_MAX_BYTES) {
    return falha(
      "O arquivo é grande demais para abrir por aqui. Abra no WhatsApp.",
      413,
    );
  }

  const extensao = EXTENSOES_INLINE[midia.mimetype];
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": extensao ? midia.mimetype : "application/octet-stream",
      "Content-Disposition": extensao
        ? `inline; filename="kraamzorg-arquivo.${extensao}"`
        : 'attachment; filename="kraamzorg-arquivo"',
      "Cache-Control": "no-store",
    },
  });
}
