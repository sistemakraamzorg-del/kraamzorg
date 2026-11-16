"use server";

import { revalidatePath } from "next/cache";
import { exigirSessao } from "@/lib/auth/sessao";
import {
  traduzirErroPadrao,
  type EstadoFormulario,
} from "@/modules/configuracoes/acoes/comum";
import { gravarColunasPipeline } from "./dados";

/**
 * Grava as colunas de um quadro de vendas em `parametro` (R6, ação 10, e R6c;
 * PRD 7.2 e 6.8 [v4.8]). Só a diretoria: a tela confere o papel e o banco
 * confere de novo (`api.salvar_pipeline_colunas`, papel e MFA antes de olhar o
 * valor). O valor tem de ser uma partição do enum (cada etapa em uma coluna
 * só); a tela não conserta, recusa e diz o que está errado. "Voltar ao padrão"
 * é esta mesma action com a lista padrão.
 */
export async function salvarColunasPipelineAction(
  _anterior: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const sessao = await exigirSessao("/configuracoes");
  if (!sessao.papeis.includes("diretoria")) {
    return { erro: "A diretoria faz essa alteração." };
  }

  const pipeline = Number(formulario.get("pipeline"));
  if (pipeline !== 1 && pipeline !== 2) {
    return { erro: "Não deu para ler o formulário. Tente de novo." };
  }

  let recebido: unknown;
  try {
    recebido = JSON.parse(String(formulario.get("colunas") ?? ""));
  } catch {
    recebido = null;
  }
  if (!Array.isArray(recebido)) {
    return { erro: "Não deu para ler o formulário. Tente de novo." };
  }

  try {
    const problema = await gravarColunasPipeline(pipeline, recebido);
    if (problema) return { erro: problema };
  } catch (erro) {
    return { erro: traduzirErroPadrao(erro) };
  }

  revalidatePath("/configuracoes");
  revalidatePath("/pipeline");
  return {
    sucesso:
      pipeline === 1
        ? "Colunas salvas. O quadro de entrada já usa a ordem nova."
        : "Colunas salvas. O quadro de vendas já usa a ordem nova.",
  };
}
