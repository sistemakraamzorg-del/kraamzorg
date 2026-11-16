"use server";

import { revalidatePath } from "next/cache";
import { exigirSessao } from "@/lib/auth/sessao";
import type { Json } from "@/lib/db/types";
import { obterRepositorioModulo } from "@/modules/configuracoes/dados";
import {
  traduzirErroPadrao,
  type EstadoFormulario,
} from "@/modules/configuracoes/acoes/comum";
import { CHAVE_PIPELINE_COLUNAS, normalizarColunasP2 } from "./colunas";

/**
 * Grava a ordem e a visibilidade das colunas do quadro de vendas em
 * `parametro.pipeline_colunas` (R6, ação 10; PRD 7.2 e 6.8 [v4.8]). Só a
 * diretoria: a tela confere o papel e o banco confere de novo pela RLS de
 * `parametro`. O valor passa por `normalizarColunasP2` antes de gravar, então
 * o que chega do navegador nunca cria estágio, nunca deixa estágio sem
 * coluna e nunca muda a máquina de estado. "Voltar ao padrão" é esta mesma
 * action com a lista padrão.
 */
export async function salvarColunasPipelineAction(
  _anterior: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const sessao = await exigirSessao("/configuracoes");
  if (!sessao.papeis.includes("diretoria")) {
    return { erro: "A diretoria faz essa alteração." };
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
    const repositorio = await obterRepositorioModulo();
    await repositorio.atualizarParametro(
      CHAVE_PIPELINE_COLUNAS,
      normalizarColunasP2(recebido) as unknown as Json,
    );
  } catch (erro) {
    return { erro: traduzirErroPadrao(erro) };
  }

  revalidatePath("/configuracoes");
  revalidatePath("/pipeline");
  return { sucesso: "Colunas salvas. O quadro de vendas já usa a ordem nova." };
}
