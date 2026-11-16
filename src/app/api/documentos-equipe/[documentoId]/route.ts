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
 * Abre o arquivo de um documento da profissional (0063). Coordenação e
 * diretoria abrem qualquer um; a enfermeira só os dela. Quem decide é o banco
 * (`api.documento_profissional_caminho`, AAL2, grava a abertura no log); o
 * arquivo está no storage privado e a URL assinada dura 60 segundos.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ documentoId: string }> },
): Promise<Response> {
  const { documentoId } = await context.params;
  if (!z.uuid().safeParse(documentoId).success) {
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
    const { equipe } = await obterRepositorios();
    caminho = await equipe.caminhoDocumento(documentoId);
  } catch {
    return new Response("Sem permissão para abrir este arquivo.", { status: 403 });
  }
  return responderArquivoPrivado(caminho, `documento-${documentoId}`);
}
