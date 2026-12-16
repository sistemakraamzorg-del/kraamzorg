"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio, traduzirErroBanco } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import type { EstadoAcaoAgente } from "../estado-acoes";

/**
 * "Responder à Isadora" na tela Perguntas da Isadora (PRD 11.14). Grava por
 * `api.responder_consulta_equipe`, que confere o papel, o tamanho e se a
 * resposta pode ir vazia (só na consulta de horário), conclui a tarefa e
 * registra o log. A Isadora leva a resposta à família na rodada seguinte
 * dos proativos (`src/modules/isadora/proativos/agenda.ts`).
 */
export async function acaoResponderPergunta(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/perguntas-isadora");
  const id = z.uuid().safeParse(formulario.get("consultaId"));
  if (!id.success) return { erro: "Falta saber qual pergunta é essa." };
  if (modoDados() === "demonstracao") {
    return { erro: "Na demonstração não há perguntas para responder." };
  }
  const resposta = String(formulario.get("resposta") ?? "").trim();

  const cliente = await criarClienteServidor();
  const { error } = await cliente
    .schema("api")
    .rpc("responder_consulta_equipe", { consulta_id: id.data, resposta });
  if (error) {
    const erro = traduzirErroBanco(error, "responder à Isadora");
    return { erro: mensagem(erro) };
  }

  revalidatePath("/perguntas-isadora");
  revalidatePath("/tarefas");
  revalidatePath("/inicio");
  // A pergunta respondida sai da lista junto com o cartão; o aviso de que
  // deu certo aparece no topo da tela.
  redirect("/perguntas-isadora?respondida=1");
}

function mensagem(erro: ErroRepositorio): string {
  switch (erro.codigo) {
    case "sem_permissao":
      return "Seu acesso não permite responder. Se deveria permitir, entre de novo com o código do aplicativo de verificação e tente outra vez.";
    case "recusado":
      return "A resposta não foi gravada. Escreva a resposta em um texto curto e confira se a pergunta continua aberta.";
    case "nao_encontrado":
      return "Essa pergunta não está mais disponível. Atualize a tela.";
    case "funcao_pendente":
      return "Esta ação ainda não está disponível no sistema. Nada foi alterado; avise a equipe técnica.";
    default:
      return "Não foi possível responder agora. Tente de novo em instantes.";
  }
}
