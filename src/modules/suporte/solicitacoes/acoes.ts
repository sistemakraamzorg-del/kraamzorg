"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio, codigoDominio } from "@/lib/dados/erros";
import {
  abrirSolicitacao,
  comentarSolicitacao,
  mudarEstadoSolicitacao,
} from "./repositorio";
import { mensagemDoErro, TEXTOS_SOLICITACOES } from "./textos";
import {
  ErroSolicitacao,
  ESTADOS_SOLICITACAO,
  PRIORIDADES_SOLICITACAO,
} from "./tipos";

/**
 * Ações da caixa de solicitações (PRD 12). Cada uma confere a sessão, valida
 * o formato do pedido e entrega ao repositório; quem decide o que a pessoa
 * pode fazer é o banco (e a demonstração, que repete a regra). A resposta
 * leva só a frase pronta para a tela, nunca o texto técnico do erro.
 */
export interface EstadoAcaoSolicitacao {
  erro?: string;
  /** Pedido entendido, mas sem o que gravar (ex: o estado já era esse). */
  aviso?: string;
  ok?: boolean;
}

const CAMINHO = "/mais/solicitacoes";

function frase(erro: unknown): string {
  if (erro instanceof ErroSolicitacao) return mensagemDoErro(erro.codigo);
  const codigo = codigoDominio(erro, "solicitacao");
  if (codigo) return mensagemDoErro(codigo);
  if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao")
    return TEXTOS_SOLICITACOES.erros.semAcesso;
  return TEXTOS_SOLICITACOES.erros.padrao;
}

const texto = z.string().trim();
const idSolicitacao = z.uuid();

const novaSolicitacao = z.object({
  titulo: texto,
  descricao: texto,
  prioridade: z.enum(PRIORIDADES_SOLICITACAO),
  telaOrigem: texto,
});

export async function abrirSolicitacaoAction(
  _anterior: EstadoAcaoSolicitacao,
  formulario: FormData,
): Promise<EstadoAcaoSolicitacao> {
  await exigirSessao(CAMINHO);
  const entrada = novaSolicitacao.safeParse({
    titulo: formulario.get("titulo") ?? "",
    descricao: formulario.get("descricao") ?? "",
    prioridade: formulario.get("prioridade"),
    telaOrigem: formulario.get("telaOrigem") ?? "",
  });
  if (!entrada.success) {
    return {
      erro: entrada.error.issues.some((i) => i.path[0] === "prioridade")
        ? TEXTOS_SOLICITACOES.erros.prioridade_invalida
        : TEXTOS_SOLICITACOES.erros.entrada,
    };
  }
  let id: string;
  try {
    ({ id } = await abrirSolicitacao({
      titulo: entrada.data.titulo,
      descricao: entrada.data.descricao,
      telaOrigem: entrada.data.telaOrigem || null,
      prioridade: entrada.data.prioridade,
    }));
  } catch (erro) {
    return { erro: frase(erro) };
  }
  revalidatePath(CAMINHO);
  redirect(`${CAMINHO}/${id}`);
}

const comentario = z.object({ id: idSolicitacao, texto });

export async function comentarSolicitacaoAction(
  _anterior: EstadoAcaoSolicitacao,
  formulario: FormData,
): Promise<EstadoAcaoSolicitacao> {
  await exigirSessao(CAMINHO);
  const entrada = comentario.safeParse({
    id: formulario.get("id"),
    texto: formulario.get("texto") ?? "",
  });
  if (!entrada.success) return { erro: TEXTOS_SOLICITACOES.erros.entrada };
  try {
    await comentarSolicitacao(entrada.data.id, entrada.data.texto);
  } catch (erro) {
    return { erro: frase(erro) };
  }
  revalidatePath(CAMINHO);
  revalidatePath(`${CAMINHO}/${entrada.data.id}`);
  return { ok: true };
}

const mudanca = z.object({
  id: idSolicitacao,
  estado: z.enum(ESTADOS_SOLICITACAO),
  texto,
});

export async function mudarEstadoSolicitacaoAction(
  _anterior: EstadoAcaoSolicitacao,
  formulario: FormData,
): Promise<EstadoAcaoSolicitacao> {
  await exigirSessao(CAMINHO);
  const entrada = mudanca.safeParse({
    id: formulario.get("id"),
    estado: formulario.get("estado"),
    texto: formulario.get("texto") ?? "",
  });
  if (!entrada.success) return { erro: TEXTOS_SOLICITACOES.erros.entrada };
  try {
    const { alterado } = await mudarEstadoSolicitacao(
      entrada.data.id,
      entrada.data.estado,
      entrada.data.texto || null,
    );
    if (!alterado) return { aviso: TEXTOS_SOLICITACOES.detalhe.estadoIgual };
  } catch (erro) {
    return { erro: frase(erro) };
  }
  revalidatePath(CAMINHO);
  revalidatePath(`${CAMINHO}/${entrada.data.id}`);
  return { ok: true };
}
