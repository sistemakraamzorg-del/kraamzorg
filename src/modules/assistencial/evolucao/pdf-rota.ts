import "server-only";
import { obterArmazenamento, SEGUNDOS_URL_ASSINADA } from "@/lib/armazenamento";
import { obterSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { StatusEvolucao } from "@/lib/dados/tipos-evolucao";
import { renderizarEvolucao, type ConteudoEvolucao } from "@/lib/pdf";
import { z } from "zod";
import { resolverDocumento } from "./documento";

/**
 * Abre o PDF de uma evolução (P41). O PDF só existe para a versão aprovada
 * (PRD 9.5, reunião de 10/11): documento em rascunho ou em revisão é recusado
 * aqui, com ou sem `?previa=1`. O documento já compartilhado sai do storage
 * privado por URL assinada de 60 segundos (na demonstração, os bytes saem
 * daqui); aprovado e ainda não compartilhado, o conteúdo aprovado é impresso
 * na hora, sem guardar nada. A permissão vem do banco (`api.evolucao`,
 * `api.pdf_evolucao`): a enfermeira só abre o dos acompanhamentos dela. Nunca
 * em cache; o nome do arquivo é o id do documento.
 */
export const STATUS_COM_PDF: readonly StatusEvolucao[] = [
  "aprovado",
  "enviado",
  "erro_envio",
];
const CABECALHOS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
} as const;

function resposta(texto: string, status: number): Response {
  return new Response(texto, { status, headers: CABECALHOS });
}

export async function abrirPdfEvolucao(
  acompanhamentoId: string,
  documento: string,
  previa: boolean,
): Promise<Response> {
  if (
    !z.uuid().safeParse(acompanhamentoId).success ||
    !/^(puerperal|bebe-[1-9])$/.test(documento)
  ) {
    return resposta("Não encontrado.", 404);
  }
  const sessao = await obterSessao();
  if (!sessao) return resposta("Entre para abrir o documento.", 401);
  if (sessao.aal !== "aal2") {
    return resposta(
      "Confirme o código do aplicativo para abrir o documento.",
      403,
    );
  }

  try {
    const { evolucoes } = await obterRepositorios();
    const base = await evolucoes.base(acompanhamentoId);
    const ref = resolverDocumento(documento, base.bebes);
    const existente = ref
      ? base.relatorios.find(
          (r) => r.tipo === ref.tipo && r.bebeId === ref.bebeId,
        )
      : undefined;
    if (!existente)
      return resposta("Este documento ainda não foi montado.", 404);
    const detalhe = await evolucoes.obter(existente.id);
    if (!STATUS_COM_PDF.includes(detalhe.status)) {
      return resposta(
        "O PDF sai depois que a coordenação aprova a evolução.",
        409,
      );
    }

    if (!previa && detalhe.temPdf) {
      const caminho = await evolucoes.caminhoPdf(existente.id);
      const arquivo = await obterArmazenamento().abrir(
        caminho,
        SEGUNDOS_URL_ASSINADA,
      );
      // Sem o arquivo no storage, cai para gerar o PDF de novo abaixo.
      if (arquivo?.tipo === "url") {
        return new Response(null, {
          status: 302,
          headers: { ...CABECALHOS, Location: arquivo.url },
        });
      }
      if (arquivo) {
        return new Response(new Uint8Array(arquivo.bytes), {
          status: 200,
          headers: {
            ...CABECALHOS,
            "Content-Type": arquivo.contentType,
            "Content-Disposition": `inline; filename="${existente.id}.pdf"`,
          },
        });
      }
    }

    const conteudo = detalhe.conteudo.conteudo as ConteudoEvolucao | null;
    if (!conteudo) {
      return resposta(
        "O documento ainda tem pontos a corrigir e não pode virar PDF.",
        409,
      );
    }
    const gerado = await renderizarEvolucao(existente.id, conteudo);
    if (!gerado.ok) {
      return resposta("O PDF não pôde ser gerado com este conteúdo.", 409);
    }
    return new Response(new Uint8Array(gerado.buffer), {
      status: 200,
      headers: {
        ...CABECALHOS,
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${gerado.nomeArquivo}"`,
      },
    });
  } catch {
    return resposta("Sem permissão para abrir este documento.", 403);
  }
}
