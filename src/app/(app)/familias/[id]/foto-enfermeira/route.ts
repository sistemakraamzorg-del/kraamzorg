import "server-only";
import { z } from "zod";
import { ehFotoProfissional, obterArmazenamento } from "@/lib/armazenamento";
import { obterSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";

const CABECALHOS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
} as const;

const TIPO: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * Foto da enfermeira titular para o card de apresentação (0090, R6d). O
 * caminho vem de api.card_enfermeira (coordenação e diretoria, AAL2, só com a
 * foto autorizada), nunca da requisição. Devolve os bytes daqui, na mesma
 * origem da página: com a URL assinada de outro domínio o navegador não deixa
 * transformar o card em imagem.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return new Response(null, { status: 404 });
  }
  const sessao = await obterSessao();
  if (!sessao || sessao.aal !== "aal2") {
    return new Response(null, { status: 403 });
  }
  try {
    const { operacao } = await obterRepositorios();
    const caminho = (await operacao.titularDoCard(id))?.fotoPath ?? null;
    if (!caminho || !ehFotoProfissional(caminho)) {
      return new Response(null, { status: 404 });
    }
    const bytes = await obterArmazenamento().ler(caminho);
    if (!bytes) return new Response(null, { status: 404 });
    const extensao = caminho.slice(caminho.lastIndexOf(".") + 1);
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...CABECALHOS,
        "Content-Type": TIPO[extensao] ?? "application/octet-stream",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
