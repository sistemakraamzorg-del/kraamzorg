"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import type { EstadoAcaoPipeline } from "./estado-acoes";
import type { MotivoPerda, NumeroPipeline } from "@/lib/dados/tipos";
import {
  criarLeadManual,
  marcarEquipe,
  marcarPerdido,
  transicionarEstagio,
  voltarParaLeads,
} from "./dados";
import { CATEGORIAS_EQUIPE } from "./equipe";
import {
  MOTIVOS_PERDA,
  ORIGEM_OUTRO_MAXIMO,
  ORIGENS_LEAD,
  origemOutroParaGravar,
  PAPEIS_PESSOA,
} from "./estagios";

function mensagemErro(erro: unknown, contexto: string): string {
  if (erro instanceof ErroRepositorio) {
    if (erro.codigo === "sem_permissao") {
      return "Seu acesso não permite fazer isso. Se deveria permitir, entre de novo com o código do aplicativo de verificação e tente outra vez.";
    }
    if (erro.codigo === "recusado") {
      return `Esse passo não existe a partir do estágio atual. Atualize a tela e tente de novo.`;
    }
    if (erro.codigo === "nao_encontrado") {
      return "Essa família não está mais em Vendas. Atualize a tela.";
    }
    if (erro.codigo === "funcao_pendente") {
      return "Esta ação ainda não está disponível no sistema. Nada foi alterado; avise a equipe técnica.";
    }
  }
  return `Não foi possível ${contexto} agora. Tente de novo em instantes.`;
}

/** Recusas de `api.marcar_equipe` e `api.voltar_para_leads` (0114), em frase para a tela. */
function mensagemEquipe(
  erro: unknown,
  contexto: string,
  /** O sentido da troca muda a frase: ir para a coluna ou voltar dela. */
  sentido: "marcar" | "voltar" = "marcar",
): string {
  const detalhe = erro instanceof Error ? erro.message : "";
  if (detalhe.includes("equipe:conversa_de_cliente"))
    return sentido === "voltar"
      ? "Esta família já contratou e o contato não volta para a lista de leads por aqui. Fale com a coordenação."
      : "Esta conversa é de uma família que já contratou. Ela continua no atendimento e não pode ir para Equipe e parceiros.";
  if (detalhe.includes("equipe:sem_conversa"))
    return "Esta família ainda não tem conversa no WhatsApp para marcar. Se não é uma família, mova o cartão para a etapa certa.";
  if (detalhe.includes("equipe:numero_de_profissional"))
    return "Este número é de uma profissional cadastrada. Para tirar da coluna, corrija o telefone no cadastro dela em Equipe.";
  return mensagemErro(erro, contexto);
}

function revalidarEquipe(conversaId?: string) {
  revalidatePath("/pipeline");
  revalidatePath("/conversas");
  if (conversaId) revalidatePath(`/conversas/${conversaId}`);
}

/** "É da equipe ou parceiro" (D-40): no cartão (família) ou na conversa. */
export async function acaoMarcarEquipe(
  _anterior: EstadoAcaoPipeline,
  formulario: FormData,
): Promise<EstadoAcaoPipeline> {
  await exigirSessao("/pipeline");
  const dados = z
    .object({
      categoria: z.enum(CATEGORIAS_EQUIPE),
      conversaId: z.uuid().optional(),
      familiaId: z.uuid().optional(),
    })
    .refine((d) => Boolean(d.conversaId) !== Boolean(d.familiaId))
    .safeParse({
      categoria: formulario.get("categoria"),
      conversaId: formulario.get("conversaId") || undefined,
      familiaId: formulario.get("familiaId") || undefined,
    });
  if (!dados.success) return { erro: "Escolha quem é este contato." };
  try {
    await marcarEquipe(dados.data);
  } catch (erro) {
    return { erro: mensagemEquipe(erro, "marcar o contato") };
  }
  revalidarEquipe(dados.data.conversaId);
  return { sucesso: "Contato movido para Equipe e parceiros." };
}

/** "Voltar para leads" (D-40). */
export async function acaoVoltarParaLeads(
  _anterior: EstadoAcaoPipeline,
  formulario: FormData,
): Promise<EstadoAcaoPipeline> {
  await exigirSessao("/pipeline");
  const conversaId = z.uuid().safeParse(formulario.get("conversaId"));
  if (!conversaId.success)
    return {
      erro: "Não deu para saber qual conversa devolver. Tente de novo.",
    };
  try {
    await voltarParaLeads(conversaId.data);
  } catch (erro) {
    return { erro: mensagemEquipe(erro, "devolver o contato", "voltar") };
  }
  revalidarEquipe(conversaId.data);
  return { sucesso: "Contato devolvido para os leads." };
}

const pipelineSchema = z.union([z.literal("1"), z.literal("2")]);

/** Muda o estágio de uma oportunidade (P15 item 2). Só oferece, do lado da
 * tela, as transições de `destinosPermitidos`; quem barra de verdade é o
 * banco (PRD 7, invariante 1). */
export async function acaoTransicionar(
  _anterior: EstadoAcaoPipeline,
  formulario: FormData,
): Promise<EstadoAcaoPipeline> {
  await exigirSessao("/pipeline");
  const dados = z
    .object({
      oportunidadeId: z.uuid(),
      pipeline: pipelineSchema,
      para: z.string().min(1),
      motivo: z.string().trim().max(500).optional(),
    })
    .safeParse({
      oportunidadeId: formulario.get("oportunidadeId"),
      pipeline: formulario.get("pipeline"),
      para: formulario.get("para"),
      motivo: formulario.get("motivo") || undefined,
    });
  if (!dados.success) {
    return {
      erro: "Não deu para saber qual oportunidade mover. Tente de novo.",
    };
  }

  try {
    await transicionarEstagio({
      oportunidadeId: dados.data.oportunidadeId,
      pipeline: Number(dados.data.pipeline) as NumeroPipeline,
      para: dados.data.para,
      motivo: dados.data.motivo,
    });
  } catch (erro) {
    return { erro: mensagemErro(erro, "mover a oportunidade") };
  }

  revalidatePath("/pipeline");
  return { sucesso: "Estágio atualizado." };
}

/** Marca a oportunidade como perdida, com motivo e detalhe (P15 item 2). */
export async function acaoMarcarPerdido(
  _anterior: EstadoAcaoPipeline,
  formulario: FormData,
): Promise<EstadoAcaoPipeline> {
  await exigirSessao("/pipeline");
  const dados = z
    .object({
      oportunidadeId: z.uuid(),
      pipeline: pipelineSchema,
      motivo: z.enum(MOTIVOS_PERDA),
      detalhe: z.string().max(500).optional(),
    })
    .safeParse({
      oportunidadeId: formulario.get("oportunidadeId"),
      pipeline: formulario.get("pipeline"),
      motivo: formulario.get("motivo"),
      detalhe: formulario.get("detalhe") || undefined,
    });
  if (!dados.success) {
    return { erro: "Escolha um motivo. Ele alimenta o relatório de perdas." };
  }

  try {
    await marcarPerdido({
      oportunidadeId: dados.data.oportunidadeId,
      pipeline: Number(dados.data.pipeline) as NumeroPipeline,
      motivo: dados.data.motivo as MotivoPerda,
      detalhe: dados.data.detalhe,
    });
  } catch (erro) {
    return { erro: mensagemErro(erro, "marcar como perdida") };
  }

  revalidatePath("/pipeline");
  return {
    sucesso:
      "A família saiu de Vendas e para de receber as mensagens de acompanhamento.",
  };
}

/** Cadastro manual de lead pelo comercial (P15 item 4). */
export async function acaoCriarLead(
  _anterior: EstadoAcaoPipeline,
  formulario: FormData,
): Promise<EstadoAcaoPipeline> {
  await exigirSessao("/pipeline");
  const dados = z
    .object({
      nomeFamilia: z.string().trim().min(2, "Escreva o nome da família."),
      bairro: z.string().trim().optional(),
      cidadeInformada: z.string().trim().optional(),
      dpp: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .or(z.literal("")),
      origem: z.enum(ORIGENS_LEAD),
      origemOutro: z
        .string()
        .trim()
        .max(
          ORIGEM_OUTRO_MAXIMO,
          `Escreva a origem em até ${ORIGEM_OUTRO_MAXIMO} letras.`,
        )
        .optional(),
      nomeContato: z.string().trim().min(2, "Escreva o nome do contato."),
      papelContato: z.enum(PAPEIS_PESSOA),
      telefoneE164: z.string().trim().min(8, "Escreva o telefone de contato."),
      conversaId: z.string().trim().min(1).optional(),
    })
    .safeParse({
      nomeFamilia: formulario.get("nomeFamilia"),
      bairro: formulario.get("bairro") || undefined,
      cidadeInformada: formulario.get("cidadeInformada") || undefined,
      dpp: formulario.get("dpp") || undefined,
      origem: formulario.get("origem"),
      origemOutro: formulario.get("origemOutro") || undefined,
      nomeContato: formulario.get("nomeContato"),
      papelContato: formulario.get("papelContato"),
      telefoneE164: formulario.get("telefoneE164"),
      conversaId: formulario.get("conversaId") || undefined,
    });
  if (!dados.success) {
    const primeiro = dados.error.issues[0]?.message;
    return {
      erro: primeiro || "Confira os campos obrigatórios e tente de novo.",
    };
  }

  try {
    await criarLeadManual({
      nomeFamilia: dados.data.nomeFamilia,
      bairro: dados.data.bairro,
      cidadeInformada: dados.data.cidadeInformada,
      dpp: dados.data.dpp || undefined,
      origem: dados.data.origem,
      origemOutro: origemOutroParaGravar(
        dados.data.origem,
        dados.data.origemOutro,
      ),
      nomeContato: dados.data.nomeContato,
      papelContato: dados.data.papelContato,
      telefoneE164: dados.data.telefoneE164,
      conversaId: dados.data.conversaId,
    });
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "recusado") {
      return {
        erro: "Esse telefone não parece um número válido. Confira o DDD e tente de novo.",
      };
    }
    return { erro: mensagemErro(erro, "cadastrar a família") };
  }

  revalidatePath("/pipeline");
  if (dados.data.conversaId) revalidatePath("/conversas", "layout");
  return { sucesso: "Família cadastrada em Novo, na etapa de entrada." };
}
