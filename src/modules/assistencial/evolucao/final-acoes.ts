"use server";

import { revalidatePath } from "next/cache";
import {restrito} from "./modo130";
import {criarClienteServidor} from "@/lib/db/cliente-servidor";
import { z } from "zod";
import { obterArmazenamento, caminhoEvolucao } from "@/lib/armazenamento";
import { exigirSessao } from "@/lib/auth/sessao";
import { codigoDominio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { renderizarEvolucao, type ConteudoEvolucao } from "@/lib/pdf";
import { despacharAvisoEvolucao, enderecoDoApp } from "./avisos";
import { resolverDocumento } from "./documento";
import type { EstadoAcaoEvolucao } from "./estado-acoes";
import { salvoDoTextoLivre } from "./final";
import { fraseErroEvolucao } from "./mensagens";
import { transcreverAudio } from "./transcricao-audio";

// Evolução final em texto livre (reunião de 15/10). Só funções assíncronas
// saem daqui ("use server").

const FRASE_TELA_VELHA = "Atualize a tela e tente de novo.";
const LIMITE_TEXTO = 20_000;

/**
 * A tela só diz que avisou quando um canal de fora do app saiu de verdade
 * (`despacharAvisoEvolucao`). Sem isso (aparelho sem aviso ligado, telefone
 * da coordenação vazio, ambiente sem VAPID, demonstração), diz onde o
 * documento aparece e que vale avisar por fora se houver pressa, sem afirmar
 * um aviso que não aconteceu.
 */
const FRASES_AVISO = {
  entregaAvisada: "A coordenação foi avisada.",
  entregaSemAviso:
    "O documento já está na lista da coordenação. Se tiver pressa, avise a coordenação.",
  aprovacaoAvisada:
    "A enfermeira foi avisada de que já pode enviar o relatório ao médico.",
  aprovacaoSemAviso:
    "O documento já aparece como aprovado na lista da enfermeira e na tela inicial dela. Se tiver pressa, avise a enfermeira.",
} as const;

function revalidar(): void {
  revalidatePath("/evolucoes", "layout");
  revalidatePath("/minhas-evolucoes", "layout");
  // A transcrição também aparece na aba de áudios da ficha do cliente (0080).
  revalidatePath("/familias", "layout");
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
      const avisou = await despacharAvisoEvolucao(
        await evolucoes.enviarParaRevisao(salvo.id, salvo.versao),
      );
      revalidar();
      return {
        sucesso: restrito()?"Salvo e entregue para revisão.":`Salvo e entregue. ${avisou ? FRASES_AVISO.entregaAvisada : FRASES_AVISO.entregaSemAviso} Quando ela aprovar, o botão Compartilhar relatório aparece aqui.`,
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
  if(restrito()){
   try{
    const db=(await criarClienteServidor()).schema("api") as unknown as {rpc:(n:string,a:Record<string,unknown>)=>Promise<{data:unknown,error:unknown}>};
    const {data,error}=await db.rpc("kz_aprovar130",{p_relatorio_id:id.data,p_versao_base:z.number().int().parse(versao)});
    if(error||!z.object({id:z.literal(id.data),status:z.literal("aprovado")}).safeParse(data).success)return {erro:"Confira a versão, a designação e o segundo fator."};
    revalidar();
    return {sucesso:"Aprovação registrada. Envio desativado."};
   }catch{return {erro:"Recarregue para conferir a aprovação."}}
  }
  let avisou: boolean;
  try {
    const { evolucoes } = await obterRepositorios();
    avisou = await despacharAvisoEvolucao(
      await evolucoes.aprovar(id.data, versao),
    );
  } catch (erro) {
    return { erro: fraseErroEvolucao(erro, "aprovar o documento") };
  }
  revalidar();
  return {
    sucesso: `Aprovado. ${avisou ? FRASES_AVISO.aprovacaoAvisada : FRASES_AVISO.aprovacaoSemAviso}`,
  };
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
 if(restrito())return {erro:"Compartilhamento sem destino desativado."};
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

const FRASES_TRANSCRICAO = {
  desligada:
    "A transcrição está desligada. Ela só é ligada depois da aprovação formal da Kraamzorg.",
  sem_provedor:
    "O serviço de transcrição ainda não foi configurado neste ambiente. O áudio continua guardado.",
  sem_arquivo:
    "O arquivo deste áudio não foi encontrado. Nada foi enviado; avise a equipe técnica.",
  falhou:
    "A transcrição não saiu agora. O áudio continua guardado; tente de novo em instantes.",
} as const;

/** Recusas do banco na transcrição (0074, "audio:<código>"). */
const FRASES_RECUSA_AUDIO: Record<string, string> = {
  transcricao_desligada: FRASES_TRANSCRICAO.desligada,
  ja_transcrito:
    "Este áudio já foi transcrito. Atualize a tela para ver o texto.",
  fora_da_transcricao:
    "A transcrição deste áudio foi encerrada por outro pedido. Atualize a tela e, se o texto não aparecer, peça de novo.",
  inexistente:
    "Este áudio não está mais disponível. Atualize a tela e tente de novo.",
};

/**
 * Transcreve um áudio do atendimento (0074). Só a coordenação, e só com
 * `parametro.transcricao_audio_ativa` ligado: quem recusa é o banco, antes
 * de o arquivo sair do storage (L-04).
 */
export async function acaoTranscreverAudio(
  audioId: string,
): Promise<EstadoAcaoEvolucao> {
  const sessao = await exigirSessao();
  if (!sessao.papeis.includes("coordenacao")) {
    return { erro: "Só a coordenação pede a transcrição de um áudio." };
  }
  const id = z.uuid().safeParse(audioId);
  if (!id.success) return { erro: FRASE_TELA_VELHA };
  try {
    const r = await transcreverAudio(id.data);
    revalidar();
    return r.ok
      ? { sucesso: "Transcrição pronta. Confira o texto ouvindo o áudio." }
      : { erro: FRASES_TRANSCRICAO[r.motivo] };
  } catch (erro) {
    const codigo = codigoDominio(erro, "audio");
    return {
      erro:
        (codigo && FRASES_RECUSA_AUDIO[codigo]) ??
        fraseErroEvolucao(erro, "transcrever o áudio"),
    };
  }
}
