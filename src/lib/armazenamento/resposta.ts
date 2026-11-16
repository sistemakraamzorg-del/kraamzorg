import "server-only";
import { obterArmazenamento, SEGUNDOS_URL_ASSINADA } from "./index";

const CABECALHOS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
} as const;

export const TEXTO_SEM_SESSAO = "Entre para abrir o arquivo.";

/**
 * Resposta de uma rota que abre um arquivo privado: redireciona para a URL
 * assinada de 60 segundos (Supabase) ou devolve os bytes (demonstração).
 * `nomeSeguro` é montado com ids, nunca com o nome da pessoa.
 */
export async function responderArquivoPrivado(
  caminho: string,
  nomeSeguro: string,
): Promise<Response> {
  const arquivo = await obterArmazenamento().abrir(
    caminho,
    SEGUNDOS_URL_ASSINADA,
  );
  if (!arquivo) return new Response("O arquivo não foi encontrado.", { status: 404 });
  if (arquivo.tipo === "url") {
    return new Response(null, {
      status: 302,
      headers: { ...CABECALHOS, Location: arquivo.url },
    });
  }
  return new Response(new Uint8Array(arquivo.bytes), {
    status: 200,
    headers: {
      ...CABECALHOS,
      "Content-Type": arquivo.contentType,
      "Content-Disposition": `inline; filename="${nomeSeguro}"`,
    },
  });
}
