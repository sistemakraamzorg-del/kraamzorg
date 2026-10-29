import { headers } from "next/headers";
import { obterArmazenamento, SEGUNDOS_URL_ASSINADA } from "@/lib/armazenamento";
import { obterRepositorioLinkEvolucao } from "@/lib/dados/link-evolucao";

/**
 * Link curto do relatório de evolução ([15/10]) que a enfermeira manda ao
 * médico pelo WhatsApp dela. Sem sessão: o token de 18 bytes é a chave, e o
 * banco confere validade e limite de tentativas. Nada de nome na URL nem no
 * arquivo: o PDF sai do storage privado por URL assinada de 60 segundos.
 */
const CABECALHOS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
} as const;

const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

function aviso(texto: string, status: number): Response {
  return new Response(texto, {
    status,
    headers: { ...CABECALHOS, "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(
  _requisicao: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  const invalido = () =>
    aviso(
      "Este link não está mais disponível. Peça um novo link à enfermeira da Kraamzorg.",
      404,
    );
  if (!TOKEN.test(token)) return invalido();

  const cabecalhos = await headers();
  const origem =
    cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    cabecalhos.get("x-real-ip");
  try {
    const repositorio = await obterRepositorioLinkEvolucao();
    const r = await repositorio.abrir(token, origem ?? null);
    if (r.situacao === "limite") {
      return aviso(
        "Muitas tentativas agora. Espere alguns minutos e abra o link de novo.",
        429,
      );
    }
    if (r.situacao !== "valido") return invalido();
    const arquivo = await obterArmazenamento().abrir(
      r.pdfPath,
      SEGUNDOS_URL_ASSINADA,
    );
    if (!arquivo) return invalido();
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
        "Content-Disposition": 'inline; filename="relatorio.pdf"',
      },
    });
  } catch {
    return aviso(
      "O relatório não abriu agora. Tente de novo em alguns minutos.",
      503,
    );
  }
}
