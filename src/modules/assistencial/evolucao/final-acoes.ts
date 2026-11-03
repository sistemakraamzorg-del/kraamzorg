"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterArmazenamento, caminhoEvolucao } from "@/lib/armazenamento";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { renderizarEvolucao, type ConteudoEvolucao } from "@/lib/pdf";
import { origemPublicaDoApp } from "@/lib/integracoes/fabrica";
import { resolverDocumento } from "./documento";
import type { EstadoAcaoEvolucao } from "./estado-acoes";
import { salvoDoTextoLivre } from "./final";
import { fraseErroEvolucao } from "./mensagens";

// Evolução final em texto livre (reunião de 15/10). Só funções assíncronas
// saem daqui ("use server").

const FRASE_TELA_VELHA = "Atualize a tela e tente de novo.";
const LIMITE_TEXTO = 20_000;

function revalidar(): void {
  revalidatePath("/evolucoes", "layout");
  revalidatePath("/minhas-evolucoes", "layout");
}

/**
 * Salva o texto. Com "entregar", manda em seguida para a aprovação da
 * coordenação: um toque só para a enfermeira terminar.
 */
export async function acaoSalvarEvolucaoFinal(
  _anterior: EstadoAcaoEvolucao,
  formulario: FormData,
): Promise<EstadoAcaoEvolucao> {
  await exigirSessao();
  const acompanhamentoId = z
    .uuid()
    .safeParse(formulario.get("acompanhamentoId"));
  const slug = z
    .string()
    .regex(/^(puerperal|bebe-[1-9])$/)
    .safeParse(formulario.get("documento"));
  if (!acompanhamentoId.success || !slug.success)
    return { erro: FRASE_TELA_VELHA };
  const texto = String(formulario.get("texto") ?? "");
  // Relatório clínico não pode chegar cortado ao médico: recusa em vez de truncar.
  if (texto.length > LIMITE_TEXTO) {
    return {
      erro: "O texto passou do tamanho que o relatório aceita. Encurte e salve de novo.",
    };
  }
  const versaoBruta = Number(formulario.get("versao"));
  const versaoBase =
    Number.isInteger(versaoBruta) && versaoBruta > 0 ? versaoBruta : null;
  const entregar = formulario.get("entregar") === "1";

  try {
    const { evolucoes } = await obterRepositorios();
    const base = await evolucoes.base(acompanhamentoId.data);
    const ref = resolverDocumento(slug.data, base.bebes);
    if (!ref) return { erro: FRASE_TELA_VELHA };
    const { conteudo, erros } = salvoDoTextoLivre(
      base,
      ref.tipo,
      ref.bebeId,
      texto,
    );
    const salvo = await evolucoes.salvar({
      acompanhamentoId: acompanhamentoId.data,
      tipo: ref.tipo,
      bebeId: ref.bebeId,
      conteudo,
      erros,
      versaoBase,
    });
    if (erros.length > 0) {
      revalidar();
      return {
        erro: "Salvo, mas ainda falta corrigir:",
        pontos: erros,
        versao: salvo.versao,
      };
    }
    if (entregar) {
      await evolucoes.enviarParaRevisao(salvo.id, salvo.versao);
      revalidar();
      return {
        sucesso:
          "Salvo e entregue para a aprovação da coordenação. Quando ela aprovar, o botão Compartilhar relatório aparece aqui.",
      };
    }
    revalidar();
    return { sucesso: "Salvo.", versao: salvo.versao };
  } catch (erro) {
    return { erro: fraseErroEvolucao(erro, "salvar a evolução") };
  }
}

/** A coordenação aprova; o relatório fica pronto para a enfermeira compartilhar. */
export async function acaoAprovarEvolucaoFinal(
  relatorioId: string,
  versao: number,
): Promise<EstadoAcaoEvolucao> {
  await exigirSessao();
  const id = z.uuid().safeParse(relatorioId);
  if (!id.success) return { erro: FRASE_TELA_VELHA };
  try {
    const { evolucoes } = await obterRepositorios();
    await evolucoes.aprovar(id.data, versao);
  } catch (erro) {
    return { erro: fraseErroEvolucao(erro, "aprovar o documento") };
  }
  revalidar();
  return {
    sucesso:
      "Aprovado. A enfermeira já pode compartilhar o relatório com o médico.",
  };
}

async function enderecoDoApp(): Promise<string> {
  const cabecalhos = await headers();
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host");
  const protocolo =
    cabecalhos.get("x-forwarded-proto") ??
    (host?.startsWith("127.0.0.1") || host?.startsWith("localhost")
      ? "http"
      : "https");
  return origemPublicaDoApp(`${protocolo}://${host ?? "localhost"}`);
}

export type ResultadoCompartilhar =
  { erro: string } | { texto: string; link: string };

/**
 * Gera o PDF (na primeira vez, arquivado em evolucoes/<id>.pdf), pede ao
 * banco um link curto e devolve o texto de encaminhamento já com o link.
 * Quem envia é a enfermeira, pelo WhatsApp dela: o sistema não envia.
 */
export async function acaoCompartilharEvolucao(
  relatorioId: string,
): Promise<ResultadoCompartilhar> {
  const sessao = await exigirSessao();
  // Mesma regra do banco (api.compartilhar_evolucao), conferida antes de o
  // PDF ir para o storage: diretoria só lê, e rascunho não vira PDF.
  if (!sessao.papeis.some((p) => p === "enfermeira" || p === "coordenacao")) {
    return {
      erro: "Só a enfermeira do acompanhamento ou a coordenação compartilham o relatório.",
    };
  }
  const id = z.uuid().safeParse(relatorioId);
  if (!id.success) return { erro: FRASE_TELA_VELHA };
  try {
    const { evolucoes } = await obterRepositorios();
    const detalhe = await evolucoes.obter(id.data);
    if (!["aprovado", "erro_envio", "enviado"].includes(detalhe.status)) {
      return {
        erro: "O relatório só pode ser compartilhado depois de aprovado pela coordenação.",
      };
    }
    const caminho = caminhoEvolucao(id.data);
    // O banco diz que existe PDF, mas o arquivo pode nunca ter sido gravado
    // (relatório de exemplo, falha antiga): confere no storage antes de pular.
    const armazenamento = obterArmazenamento();
    const arquivado =
      detalhe.temPdf && (await armazenamento.ler(caminho)) !== null;
    if (!arquivado) {
      const conteudo = detalhe.conteudo.conteudo as ConteudoEvolucao | null;
      if (!conteudo) {
        return {
          erro: "O relatório ainda tem pontos a corrigir e não pode virar PDF.",
        };
      }
      const pdf = await renderizarEvolucao(id.data, conteudo);
      if (!pdf.ok) return { erro: "O PDF não pôde ser gerado com este texto." };
      await armazenamento.salvar(
        caminho,
        new Uint8Array(pdf.buffer),
        "application/pdf",
        true,
      );
    }
    const r = await evolucoes.compartilhar(id.data, caminho);
    const link = `${await enderecoDoApp()}/r/${r.token}`;
    revalidar();
    if (!r.texto) {
      return {
        erro: `O texto de encaminhamento não está cadastrado. O link do relatório é ${link}`,
      };
    }
    return { texto: r.texto.replace(/@@LINK@@/g, link), link };
  } catch (erro) {
    return { erro: fraseErroEvolucao(erro, "gerar o link do relatório") };
  }
}
