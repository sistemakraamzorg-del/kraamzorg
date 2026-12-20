import "server-only";
import { NextResponse } from "next/server";
import { lerPdfEnviado } from "@/lib/armazenamento";
import { obterSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { exigir } from "@/lib/dados/supabase/comum";
import type { ClienteServidor } from "@/lib/db/cliente-servidor";

/**
 * PDFs anexados à família (0171) e o contrato assinado da venda legada
 * (0172): leitura da lista e as frases das recusas do banco
 * ("<função>: <código>", 22023). Só diretoria, em AAL2.
 */
export interface AnexoFamilia {
  id: string;
  categoria: "ficha_entrevista";
  bytes: number;
  sha256: string;
  criadoEm: string;
}

/** O que a ficha mostra no cartão de documentos. */
export type AnexosFamiliaTela =
  | { situacao: "ok"; itens: AnexoFamilia[] }
  | { situacao: "sem_permissao" }
  | { situacao: "erro" };

export async function listarAnexosFamilia(
  cliente: ClienteServidor,
  familiaId: string,
): Promise<AnexoFamilia[]> {
  const lista = exigir(
    await cliente
      .schema("api")
      .rpc("listar_familia_anexos", { familia_id: familiaId }),
    "api.listar_familia_anexos",
  ) as {
    id: string;
    categoria: "ficha_entrevista";
    bytes: number;
    sha256: string;
    criado_em: string;
  }[];
  return lista.map((a) => ({
    id: a.id,
    categoria: a.categoria,
    bytes: a.bytes,
    sha256: a.sha256,
    criadoEm: a.criado_em,
  }));
}

const FRASES: Record<string, string> = {
  familia_inexistente:
    "Essa família não está mais disponível. Atualize a tela.",
  anexo_duplicado:
    "Este PDF já está anexado a esta família. Nada foi guardado de novo.",
  anexo_inexistente: "Este arquivo não é desta família ou não existe mais.",
  tamanho_invalido: "O arquivo é grande demais. Use um PDF de até 4 MB.",
  sha256_invalido:
    "O PDF não pôde ser conferido. Nada foi guardado; tente de novo.",
  objeto_ausente:
    "O arquivo não foi guardado. Nada mudou; tente de novo em instantes.",
  contrato_inexistente:
    "Esse contrato não está mais disponível. Atualize a tela.",
  familia_divergente: "Este contrato não é desta família. Nada foi guardado.",
  contrato_nao_legado:
    "Este contrato foi assinado pelo sistema: o PDF assinado vem da Autentique. Nada foi guardado.",
  contrato_nao_assinado:
    "O contrato ainda não está assinado. Nada foi guardado.",
  contrato_com_autentique:
    "Este contrato tem documento na Autentique: o PDF assinado vem de lá. Nada foi guardado.",
  pdf_divergente:
    "Este contrato já tem outro PDF guardado. Nada foi trocado; peça a revisão à equipe técnica.",
};

// A mensagem chega como "api.<função>: <função>: <código>"; o código é o fim.
const RE_CODIGO =
  /(?:registrar_familia_anexo|listar_familia_anexos|obter_familia_anexo|anexar_pdf_contrato_legado): ([a-z_]+)$/;

/** Resposta JSON de erro para as rotas de anexo, com a frase da recusa. */
export function respostaErroAnexo(erro: unknown): NextResponse {
  if (erro instanceof ErroRepositorio) {
    if (erro.codigo === "sem_permissao") {
      return NextResponse.json(
        {
          erro: "Só a diretoria, com o código do aplicativo, anexa estes PDFs.",
        },
        { status: 403 },
      );
    }
    const codigo = RE_CODIGO.exec(erro.message)?.[1];
    if (codigo && FRASES[codigo]) {
      return NextResponse.json({ erro: FRASES[codigo] }, { status: 409 });
    }
  }
  return NextResponse.json(
    {
      erro: "O arquivo não foi guardado. Nada mudou; tente de novo em instantes.",
    },
    { status: 500 },
  );
}

function hostDe(origem: string): string | null {
  try {
    return new URL(origem).host;
  } catch {
    return null;
  }
}

/** Só o próprio app envia (mesma conta de /api/conversas/[id]/midia). */
export function origemPermitida(request: Request): boolean {
  const origem = request.headers.get("origin");
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return !(origem && host && hostDe(origem) !== host);
}

/**
 * Antes de ler o corpo: origem do app, sessão, AAL2 e diretoria. O banco
 * confere tudo de novo em cada função. null quando pode seguir.
 */
export async function recusarSemDiretoria(
  request: Request,
): Promise<NextResponse | null> {
  if (!origemPermitida(request)) {
    return NextResponse.json(
      { erro: "Origem não permitida." },
      { status: 403 },
    );
  }
  const sessao = await obterSessao();
  if (!sessao) {
    return NextResponse.json(
      { erro: "Sua sessão terminou. Entre de novo e tente outra vez." },
      { status: 401 },
    );
  }
  if (sessao.aal !== "aal2") {
    return NextResponse.json(
      { erro: "Confirme o código do aplicativo para anexar o PDF." },
      { status: 403 },
    );
  }
  if (!sessao.papeis.includes("diretoria")) {
    return NextResponse.json(
      { erro: "Só a diretoria anexa estes PDFs." },
      { status: 403 },
    );
  }
  if (modoDados() === "demonstracao") {
    return NextResponse.json(
      { erro: "Na demonstração os PDFs não são guardados." },
      { status: 400 },
    );
  }
  return null;
}

/** O arquivo do formulário, já conferido como PDF de até 4 MB. */
export async function lerPdfDoFormulario(
  formulario: FormData,
): Promise<
  | { ok: true; bytes: Uint8Array; sha256: string }
  | { ok: false; resposta: NextResponse }
> {
  const arquivo = formulario.get("arquivo");
  if (!(arquivo instanceof File)) {
    return {
      ok: false,
      resposta: NextResponse.json({ erro: "Escolha o PDF." }, { status: 400 }),
    };
  }
  const pdf = await lerPdfEnviado(arquivo);
  if (!pdf.ok) {
    return {
      ok: false,
      resposta: NextResponse.json({ erro: pdf.erro }, { status: 400 }),
    };
  }
  return pdf;
}
