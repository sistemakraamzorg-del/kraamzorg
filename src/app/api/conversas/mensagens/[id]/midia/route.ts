import { NextResponse } from "next/server";
import { z } from "zod";
import { decidirAcesso } from "@/lib/auth/acesso";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { envioWhatsApp } from "@/modules/isadora/uazapi";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * `GET /api/conversas/mensagens/[id]/midia` (R11, PRD D-41): abre, sob
 * demanda, a foto, o áudio ou o documento de uma mensagem da conversa.
 * Baixa da UAZAPI na hora (`/message/download`) e devolve os bytes, sem
 * guardar nada e sem cache; o link público da UAZAPI nunca chega ao navegador.
 *
 * Quem pode: quem abre `/conversas`, e depois o banco decide. [R13] O id da
 * mensagem no provedor só chega por `api.abrir_midia_mensagem` (0121), que
 * numa chamada só confere o papel, a verificação em duas etapas
 * (`parametro.conversa_midia.abrir_exige_mfa`), o limite por usuário e grava
 * a abertura em `log_auditoria`. A rota não lê `mensagem` direto, então não
 * tem como baixar sem passar por essas etapas. Qualquer falha ao conferir
 * recusa (fail closed). A chamada usa o cliente da sessão, nunca
 * `service_role`. O id na URL é o da mensagem no sistema, sem nome de ninguém.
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

const ERRO_CONFERENCIA =
  "Não foi possível conferir seu acesso agora. Tente de novo em instantes.";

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
  const acesso = decidirAcesso("/conversas", sessao);
  if (acesso.tipo !== "seguir") {
    // Tem o fator cadastrado e a sessão está em AAL1 (cadastrou em outra aba
    // ou aparelho): a frase diz o que fazer, em vez da de papel.
    return falha(
      acesso.para.startsWith("/mfa/desafio")
        ? "Entre de novo com o código do aplicativo autenticador e abra o arquivo outra vez."
        : "Seu acesso não permite abrir este arquivo.",
      403,
    );
  }
  // A demonstração não tem provedor de onde baixar.
  if (modoDados() === "demonstracao") return falha("Arquivo indisponível.", 404);

  let porta: {
    ok?: boolean;
    motivo?: string;
    tipo?: string;
    wa_message_id?: string;
  } | null;
  try {
    porta = (await rpcPendente(
      await criarClienteServidor(),
      "abrir_midia_mensagem",
      { mensagem_id: id },
    )) as typeof porta;
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return falha("Seu acesso não permite abrir este arquivo.", 403);
    }
    return falha(ERRO_CONFERENCIA, 503);
  }
  if (porta?.motivo === "exige_mfa") {
    // Quem já tem o fator cadastrado e está em AAL1 nem chega aqui: a regra
    // de `/conversas` acima responde com a frase do código. Sobra quem ainda
    // não ativou.
    return NextResponse.json(
      {
        erro: "Para abrir fotos, áudios e documentos da família, é preciso entrar com a verificação em duas etapas. Ative a verificação pelo link abaixo e abra de novo.",
        mfa: "/mfa/cadastro",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (porta?.motivo === "limite") {
    return falha(
      "Muitos arquivos abertos em pouco tempo. Espere um pouco e tente de novo.",
      429,
    );
  }
  if (porta?.motivo === "indisponivel") {
    return falha("Arquivo indisponível.", 404);
  }
  if (porta?.ok !== true || !porta.wa_message_id || !porta.tipo) {
    return falha(ERRO_CONFERENCIA, 503);
  }
  const mensagem = { tipo: porta.tipo, wa_message_id: porta.wa_message_id };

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
