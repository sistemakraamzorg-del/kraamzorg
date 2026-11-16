"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { descreverPapeis, ehPapel } from "@/lib/auth/papeis";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { formatarDataHora } from "@/lib/formatacao";
import { fraseErroEquipe } from "@/modules/operacao/equipe/textos";

export interface EstadoRevogacao {
  erro?: string;
  sucesso?: string;
}

/**
 * Encerra todas as sessões abertas de uma pessoa (PRD 13 e 21.2: "a
 * diretoria pode revogar sessões de um usuário"). Confere o papel aqui e o
 * banco confere de novo na função api.revogar_sessoes.
 */
export async function revogarSessoes(
  _anterior: EstadoRevogacao,
  formulario: FormData,
): Promise<EstadoRevogacao> {
  const sessao = await exigirSessao("/sessoes");
  if (!sessao.papeis.includes("diretoria")) {
    return { erro: "Só a diretoria encerra sessões de outras pessoas." };
  }
  const usuarioId = z.string().min(1).safeParse(formulario.get("usuarioId"));
  if (!usuarioId.success)
    return {
      erro: "Não deu para saber de quem são as sessões. Tente de novo.",
    };

  try {
    const { usuarios } = await obterRepositorios();
    await usuarios.revogarSessoes(usuarioId.data);
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "funcao_pendente") {
      return {
        erro: "Encerrar acessos ainda não está disponível no sistema. Nada foi alterado; avise a equipe técnica.",
      };
    }
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return {
        erro: "O banco recusou: confirme o código do aplicativo e tente de novo.",
      };
    }
    return {
      erro: "Não foi possível encerrar as sessões agora. Tente de novo em instantes.",
    };
  }

  revalidatePath("/sessoes");
  const hora = formatarDataHora(new Date())?.split(" ").at(-1) ?? "";
  return {
    sucesso: `Sessões encerradas${hora ? ` às ${hora}` : ""}. A pessoa precisa entrar de novo em todos os aparelhos.`,
  };
}

export interface EstadoPapeis {
  erro?: string;
  sucesso?: string;
}

/**
 * Troca os papéis de quem já entrou (Revisão 1, item 9). Uma pessoa pode ter
 * mais de um papel e os acessos se somam. O banco confere de novo em
 * api.definir_papeis (0057): só a diretoria, em AAL2, e ninguém tira de si o
 * papel de diretoria. Sem nenhum papel, a pessoa entra e não vê nada.
 */
export async function definirPapeis(
  _anterior: EstadoPapeis,
  formulario: FormData,
): Promise<EstadoPapeis> {
  const sessao = await exigirSessao("/sessoes");
  if (!sessao.papeis.includes("diretoria")) {
    return { erro: "Só a diretoria altera os papéis das pessoas." };
  }
  const usuarioId = z.string().min(1).safeParse(formulario.get("usuarioId"));
  if (!usuarioId.success)
    return { erro: "Não deu para saber de quem são os papéis. Tente de novo." };
  const papeis = formulario.getAll("papeis").filter(ehPapel);
  if (usuarioId.data === sessao.usuarioId && !papeis.includes("diretoria")) {
    return {
      erro: fraseErroEquipe(
        new Error("equipe:papel_proprio_diretoria"),
        "salvar os papéis",
      ),
    };
  }

  try {
    const { usuarios } = await obterRepositorios();
    await usuarios.definirPapeis(usuarioId.data, papeis);
  } catch (erro) {
    return { erro: fraseErroEquipe(erro, "salvar os papéis") };
  }

  revalidatePath("/sessoes");
  return {
    sucesso: papeis.length
      ? `Papéis salvos: ${descreverPapeis(papeis)}. Vale a partir do próximo acesso da pessoa.`
      : "Papéis retirados. A pessoa continua entrando, mas não vê nada até ganhar um papel.",
  };
}
