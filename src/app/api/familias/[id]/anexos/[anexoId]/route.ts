import "server-only";
import { z } from "zod";
import { obterArmazenamento } from "@/lib/armazenamento";
import { TEXTO_SEM_SESSAO } from "@/lib/armazenamento/resposta";
import { obterSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { exigir } from "@/lib/dados/supabase/comum";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";

export const runtime = "nodejs";

/**
 * Abre o PDF anexado à família (0171). Só diretoria, em AAL2: quem decide é
 * o banco (`api.obter_familia_anexo`, que confere que o anexo é desta família
 * e grava a abertura no log). Os bytes saem pelo servidor, sem URL assinada
 * e sem cache. O nome do arquivo é o id do anexo.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; anexoId: string }> },
): Promise<Response> {
  const { id, anexoId } = await context.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(anexoId).success) {
    return new Response("Não encontrado.", { status: 404 });
  }
  const sessao = await obterSessao();
  if (!sessao) return new Response(TEXTO_SEM_SESSAO, { status: 401 });
  if (sessao.aal !== "aal2") {
    return new Response(
      "Confirme o código do aplicativo para abrir o arquivo.",
      {
        status: 403,
      },
    );
  }
  if (modoDados() === "demonstracao") {
    return new Response("O arquivo não foi encontrado.", { status: 404 });
  }
  let caminho: string;
  try {
    const cliente = await criarClienteServidor();
    caminho = exigir(
      await cliente
        .schema("api")
        .rpc("obter_familia_anexo", { familia_id: id, anexo_id: anexoId }),
      "api.obter_familia_anexo",
    );
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "recusado") {
      return new Response("O arquivo não foi encontrado.", { status: 404 });
    }
    return new Response("Sem permissão para abrir este arquivo.", {
      status: 403,
    });
  }
  const bytes = await obterArmazenamento().ler(caminho);
  if (!bytes)
    return new Response("O arquivo não foi encontrado.", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="anexo-${anexoId}.pdf"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
