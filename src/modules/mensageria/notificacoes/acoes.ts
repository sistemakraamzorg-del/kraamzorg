"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { marcarNotificacoesLidas } from "./central";
import { definirAreaNotificacao, ErroAreaNotificacao } from "./preferencias";

export interface EstadoAreaNotificacao {
  erro?: string;
}

const esquema = z.object({
  area: z.string().trim().min(1).max(60),
  ativa: z.enum(["true", "false"]),
});

/**
 * [v4.8] Liga ou desliga uma área de notificação para quem está logado
 * (PRD 6.7). A pessoa só mexe na própria preferência: o banco usa o
 * `auth.uid()`, nada vem do formulário além da área. Área clínica é recusada
 * pelo banco, mesmo que alguém monte o pedido à mão.
 */
export async function alternarAreaNotificacaoAction(
  _anterior: EstadoAreaNotificacao,
  formulario: FormData,
): Promise<EstadoAreaNotificacao> {
  await exigirSessao();
  const entrada = esquema.safeParse({
    area: formulario.get("area"),
    ativa: formulario.get("ativa"),
  });
  if (!entrada.success) {
    return { erro: "Não deu para entender o pedido. Atualize a tela." };
  }
  try {
    await definirAreaNotificacao(
      entrada.data.area,
      entrada.data.ativa === "true",
    );
  } catch (erro) {
    if (erro instanceof ErroAreaNotificacao) return { erro: erro.message };
    return {
      erro: "Não deu para salvar agora. Tente de novo em instantes.",
    };
  }
  // [R6b] Desligar ou ligar uma área muda a lista e o contador do sino, que
  // moram no layout das cascas, e a tela mora em /mais ou em /perfil.
  revalidatePath("/", "layout");
  return {};
}

const esquemaLidas = z
  .array(z.string().trim().min(1).max(64))
  .min(1)
  .max(500)
  .optional();

/**
 * [R6b] Marca como lidos, só para quem está logado, os avisos pedidos (sem
 * lista, todos os da central). O banco ignora o que não é da pessoa.
 */
export async function marcarNotificacoesLidasAction(
  ids?: string[],
): Promise<EstadoAreaNotificacao> {
  await exigirSessao();
  const entrada = esquemaLidas.safeParse(ids);
  if (!entrada.success) {
    return { erro: "Não deu para entender o pedido. Atualize a tela." };
  }
  try {
    await marcarNotificacoesLidas(entrada.data);
  } catch {
    return {
      erro: "Não deu para marcar como lido agora. Tente de novo em instantes.",
    };
  }
  revalidatePath("/", "layout");
  return {};
}
