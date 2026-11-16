import "server-only";
import { z } from "zod";
import { ehFotoProfissional } from "@/lib/armazenamento";
import { responderArquivoPrivado } from "@/lib/armazenamento/resposta";
import { obterSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";

/**
 * Foto da profissional no cadastro da equipe (0090, R6d). O caminho vem de
 * api.apresentacao_profissional (coordenação e diretoria, AAL2), nunca da
 * requisição; a foto abre por URL assinada curta (ou os bytes, na
 * demonstração).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });
  const sessao = await obterSessao();
  if (!sessao || sessao.aal !== "aal2") return new Response(null, { status: 403 });
  try {
    const { equipe } = await obterRepositorios();
    const caminho = (await equipe.apresentacao(id))?.fotoPath ?? null;
    if (!caminho || !ehFotoProfissional(caminho))
      return new Response(null, { status: 404 });
    return await responderArquivoPrivado(
      caminho,
      `foto-${id}${caminho.slice(caminho.lastIndexOf("."))}`,
    );
  } catch {
    return new Response(null, { status: 404 });
  }
}
