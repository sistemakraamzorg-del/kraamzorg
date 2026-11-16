import "server-only";
import { z } from "zod";
import {
  responderArquivoPrivado,
  TEXTO_SEM_SESSAO,
} from "@/lib/armazenamento/resposta";
import { obterSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";

export const runtime = "nodejs";

/**
 * Abre o anexo de uma candidata do banco de talentos (0063). Só coordenação
 * e diretoria, em AAL2: quem decide é o banco (`api.talento_anexo_caminho`,
 * que grava a abertura no log). URL assinada de 60 segundos.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ anexoId: string }> },
): Promise<Response> {
  const { anexoId } = await context.params;
  if (!z.uuid().safeParse(anexoId).success) {
    return new Response("Não encontrado.", { status: 404 });
  }
  const sessao = await obterSessao();
  if (!sessao) return new Response(TEXTO_SEM_SESSAO, { status: 401 });
  if (sessao.aal !== "aal2") {
    return new Response("Confirme o código do aplicativo para abrir o arquivo.", {
      status: 403,
    });
  }
  let caminho: string;
  try {
    const { relacao } = await obterRepositorios();
    caminho = await relacao.talentos.caminhoAnexo(anexoId);
  } catch {
    return new Response("Sem permissão para abrir este arquivo.", { status: 403 });
  }
  return responderArquivoPrivado(caminho, `anexo-${anexoId}`);
}
